import "reflect-metadata";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { NestFactory } from "@nestjs/core";
import { AuthorizedDocument, DocumentReadModule, DocumentReadPorts, DocumentReadService } from "./j12/document-read.service";

const data = Buffer.from("%PDF-1.7\nsynthetic-only\n%%EOF");
const base: AuthorizedDocument = {
  documentId: "doc-1", subjectId: "guest-1", sessionId: "session-1", orderId: "order-1",
  role: "guest", kind: "bat", factoryId: null, objectKey: "synthetic/immutable.pdf",
  generation: 1, authorityRevision: "1", documentRevision: "1", grantRevision: "1",
  expiresAt: 100, size: data.length, sha256: createHash("sha256").update(data).digest("hex"),
};
const stream = (bytes = data) => new ReadableStream<Uint8Array>({
  start(c) { c.enqueue(bytes); c.close(); },
});
function fixture(overrides: Partial<DocumentReadPorts> = {}) {
  const calls: string[] = [];
  const ports: DocumentReadPorts = {
    authorize: async (token, id) => { calls.push("authorize"); return token === "synthetic" && id === base.documentId ? { ...base } : null; },
    open: async () => { calls.push("open"); return stream(); },
    audit: async event => { calls.push(event); },
    now: () => 10,
    ...overrides,
  };
  return { ports, calls, service: new DocumentReadService(ports) };
}
const read = (s: DocumentReadService, token = "synthetic", id = "doc-1", signal = new AbortController().signal) => s.read(token, id, signal);
test("J12 service composes real Nest provider and bounded reader", async () => {
  const f = fixture();
  const context = await NestFactory.createApplicationContext(DocumentReadModule.register(f.ports), { logger: false });
  try {
    const result = await read(context.get(DocumentReadService));
    assert.equal(result.status, "allowed");
    if (result.status === "allowed") assert.deepEqual(result.bytes, data);
    assert.deepEqual(f.calls, ["authorize", "open", "integrity_verified", "authorize"]);
  } finally { await context.close(); }
});
test("J12 rejects invalid caller and denied authority before storage", async () => {
  const f = fixture();
  assert.deepEqual(await read(f.service, "bad"), { status: "denied" });
  assert.deepEqual(await read(f.service, "synthetic", "foreign"), { status: "denied" });
  assert.deepEqual(await read(f.service, "synthetic", "../doc"), { status: "denied" });
  assert.deepEqual(f.calls, ["authorize", "authorize"]);
});
test("J12 rejects misprovisioned category even with a positive authority snapshot", async () => {
  const f = fixture({ authorize: async () => ({ ...base, role: "workshop", factoryId: "factory-1" }) });
  assert.deepEqual(await read(f.service), { status: "denied" });
  assert.deepEqual(f.calls, []);
});
test("J12 accepts workshop production preview through authorized port", async () => {
  const f = fixture({ authorize: async () => ({ ...base, role: "workshop", kind: "production_preview", factoryId: "factory-1" }) });
  assert.equal((await read(f.service)).status, "allowed");
});
test("J12 checks expiry and malformed trusted metadata before opening", async () => {
  for (const invalid of [{ expiresAt: 10 }, { size: 2000001 }, { grantRevision: "0" }, { documentId: "foreign" }, { generation: 0 }]) {
    const f = fixture({ authorize: async () => ({ ...base, ...invalid }) });
    assert.deepEqual(await read(f.service), { status: "denied" });
    assert.deepEqual(f.calls, []);
  }
});
test("J12 refuses altered bytes before audit and revalidation", async () => {
  const f = fixture({ open: async () => stream(Buffer.alloc(data.length)) });
  assert.deepEqual(await read(f.service), { status: "denied" });
  assert.deepEqual(f.calls, ["authorize"]);
});
test("J12 denies revoked or regranted authority during read", async () => {
  for (const last of [null, { ...base, grantRevision: "2" }, { ...base, authorityRevision: "2" }, { ...base, documentRevision: "2" }, { ...base, sessionId: "session-2" }]) {
    let calls = 0;
    const f = fixture({ authorize: async () => ++calls === 1 ? { ...base } : last });
    assert.deepEqual(await read(f.service), { status: "denied" });
    assert.equal(calls, 2);
  }
});
test("J12 snapshot copy detects mutation of reused authority object", async () => {
  const reused = { ...base };
  const f = fixture({ authorize: async () => reused, open: async () => { reused.grantRevision = "2"; return stream(); } });
  assert.deepEqual(await read(f.service), { status: "denied" });
});
test("J12 rechecks expiry after audit", async () => {
  let now = 10;
  const f = fixture({ now: () => now, audit: async () => { now = 100; } });
  assert.deepEqual(await read(f.service), { status: "denied" });
});
test("J12 audit failure prevents release", async () => {
  const f = fixture({ audit: async () => { throw Error("synthetic internal failure"); } });
  assert.deepEqual(await read(f.service), { status: "denied" });
  assert.deepEqual(f.calls, ["authorize", "open"]);
});
test("J12 authority and storage exceptions are neutral", async () => {
  for (const overrides of [{ authorize: async () => { throw Error("synthetic authority error"); } }, { open: async () => { throw Error("synthetic storage error"); } }]) {
    assert.deepEqual(await read(fixture(overrides).service), { status: "denied" });
  }
  let n = 0;
  const f = fixture({ authorize: async () => { if (++n === 2) throw Error("synthetic revalidation error"); return { ...base }; } });
  assert.deepEqual(await read(f.service), { status: "denied" });
});
test("J12 abort while opening cancels source and never audits", async () => {
  const ac = new AbortController();
  let cancelled = false;
  const f = fixture({ open: async () => {
    ac.abort();
    return new ReadableStream<Uint8Array>({ cancel() { cancelled = true; } });
  } });
  assert.deepEqual(await read(f.service, "synthetic", "doc-1", ac.signal), { status: "denied" });
  assert.equal(cancelled, true);
  assert.deepEqual(f.calls, ["authorize"]);
});
test("J12 rejects missing explicit port composition", () => {
  assert.throws(() => DocumentReadModule.register({ ...fixture().ports, audit: undefined as unknown as DocumentReadPorts["audit"] }));
});
