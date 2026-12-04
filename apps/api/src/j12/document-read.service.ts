import { DynamicModule, Module } from "@nestjs/common";
import { MAX_DOCUMENT_BYTES, readVerifiedDocument } from "./document-integrity";

/** Server-owned, already authorized, atomic snapshot. Adapters must independently
 * enforce database authorization and use monotonic, non-reused revisions.
 * This contract neither implements nor replaces RLS. */
export interface AuthorizedDocument {
  readonly documentId: string;
  readonly subjectId: string;
  readonly sessionId: string;
  readonly orderId: string;
  readonly role: "guest" | "workshop";
  readonly kind: "logo" | "bat" | "production_preview";
  readonly factoryId: string | null;
  readonly objectKey: string;
  readonly generation: number;
  readonly authorityRevision: string;
  readonly documentRevision: string;
  readonly grantRevision: string;
  readonly expiresAt: number;
  readonly size: number;
  readonly sha256: string;
}

export interface DocumentReadPorts {
  /** Return null on denial. Resolve identity and all scope, grant, category,
   * state and retention constraints in the authorized data layer on every call. */
  authorize(token: string, documentId: string, signal: AbortSignal): Promise<AuthorizedDocument | null>;
  /** Private immutable generation only; never a caller-provided path or URL. */
  open(snapshot: Readonly<AuthorizedDocument>, signal: AbortSignal): Promise<ReadableStream<Uint8Array>>;
  /** Record an integrity-verified attempt, NOT delivery; fail closed on error. */
  audit(event: "integrity_verified"): Promise<void>;
  now(): number;
}

type Result = Readonly<{ status: "denied" }> |
  Readonly<{ status: "allowed"; mime: "application/pdf"; bytes: Buffer }>;
const denied: Result = Object.freeze({ status: "denied" });
const identifier = (v: unknown): v is string =>
  typeof v === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(v);
const revision = (v: unknown): v is string =>
  typeof v === "string" && /^[1-9][0-9]{0,39}$/.test(v);

function snapshot(value: AuthorizedDocument | null, id: string, now: number): Readonly<AuthorizedDocument> | null {
  if (!value) return null;
  // Copy only known scalar fields. No shared mutable adapter object survives an await.
  const s = {
    documentId: value.documentId, subjectId: value.subjectId, sessionId: value.sessionId,
    orderId: value.orderId, role: value.role, kind: value.kind, factoryId: value.factoryId,
    objectKey: value.objectKey, generation: value.generation,
    authorityRevision: value.authorityRevision, documentRevision: value.documentRevision,
    grantRevision: value.grantRevision, expiresAt: value.expiresAt,
    size: value.size, sha256: value.sha256,
  };
  if (s.documentId !== id || !identifier(s.subjectId) || !identifier(s.sessionId) ||
      !identifier(s.orderId) ||
      !((s.role === "guest" && (s.kind === "logo" || s.kind === "bat")) ||
        (s.role === "workshop" && s.kind === "production_preview" && identifier(s.factoryId))) ||
      !(s.factoryId === null || identifier(s.factoryId)) ||
      typeof s.objectKey !== "string" || !s.objectKey || s.objectKey.length > 512 ||
      !Number.isSafeInteger(s.generation) || s.generation < 1 ||
      !revision(s.authorityRevision) || !revision(s.documentRevision) || !revision(s.grantRevision) ||
      !Number.isSafeInteger(now) || now < 0 || !Number.isSafeInteger(s.expiresAt) || s.expiresAt <= now ||
      !Number.isSafeInteger(s.size) || s.size < 1 || s.size > MAX_DOCUMENT_BYTES ||
      typeof s.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(s.sha256)) return null;
  return Object.freeze(s);
}

/** Internal application service. No route, no default provider, no database credentials. */
export class DocumentReadService {
  constructor(private readonly ports: DocumentReadPorts) {}

  async read(token: string, id: string, signal: AbortSignal): Promise<Result> {
    try {
      if (typeof token !== "string" || !token || token.length > 8192 ||
          !identifier(id) || signal.aborted) return denied;
      const first = snapshot(await this.ports.authorize(token, id, signal), id, this.ports.now());
      if (!first || signal.aborted) return denied;
      const source = await this.ports.open(first, signal);
      const bytes = await readVerifiedDocument(source, { size: first.size, sha256: first.sha256 }, signal);
      if (signal.aborted) return denied;
      await this.ports.audit("integrity_verified");
      if (signal.aborted) return denied;
      const last = snapshot(await this.ports.authorize(token, id, signal), id, this.ports.now());
      if (!last || signal.aborted || JSON.stringify(last) !== JSON.stringify(first)) return denied;
      return Object.freeze({ status: "allowed", mime: "application/pdf", bytes });
    } catch {
      return denied;
    }
  }
}

/** Explicit composition only. Not imported by AppModule until security gates pass. */
@Module({})
export class DocumentReadModule {
  static register(ports: DocumentReadPorts): DynamicModule {
    if (!ports || [ports.authorize, ports.open, ports.audit, ports.now].some(v => typeof v !== "function")) {
      throw new Error("Document read ports required");
    }
    return {
      module: DocumentReadModule,
      providers: [{ provide: DocumentReadService, useFactory: () => new DocumentReadService(ports) }],
      exports: [DocumentReadService],
    };
  }
}
