import { createHash } from "node:crypto";

export const MAX_DOCUMENT_BYTES = 2_000_000;
export interface DocumentIntegrity {
  readonly size: number;
  readonly sha256: string;
}

/** Internal integrity primitive, not an authorization or Storage adapter. */
export async function readVerifiedDocument(
  source: ReadableStream<Uint8Array>,
  expected: DocumentIntegrity,
  signal: AbortSignal,
): Promise<Buffer> {
  const reader = source.getReader();
  let completed = false;
  let cancellationRequested = false;
  const cancel = () => {
    if (cancellationRequested) return;
    cancellationRequested = true;
    void reader.cancel().catch(() => undefined);
  };
  try {
    if (!Number.isSafeInteger(expected.size) || expected.size < 1 ||
        expected.size > MAX_DOCUMENT_BYTES || !/^[a-f0-9]{64}$/.test(expected.sha256)) {
      throw new Error("Document integrity rejected");
    }
    // Snapshot trusted metadata before awaiting any IO.
    const { size, sha256 } = expected;
    const output = Buffer.alloc(size);
    const hash = createHash("sha256");
    let offset = 0;
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) throw new Error("Document read aborted");
    while (true) {
      const result = await reader.read();
      if (signal.aborted) throw new Error("Document read aborted");
      if (result.done) break;
      const chunk = result.value;
      if (!(chunk instanceof Uint8Array) || chunk.byteLength === 0 ||
          chunk.byteLength > size - offset) throw new Error("Document integrity rejected");
      // Copy first: the hash covers the exact bytes that can be returned.
      output.set(chunk, offset);
      hash.update(output.subarray(offset, offset + chunk.byteLength));
      offset += chunk.byteLength;
    }
    if (offset !== size || hash.digest("hex") !== sha256) throw new Error("Document integrity rejected");
    completed = true;
    return output;
  } finally {
    signal.removeEventListener("abort", cancel);
    if (!completed) {
      // Cancellation is requested, not proof that upstream work stopped.
      // Do not let a stuck cancellation delay a failed read indefinitely.
      cancel();
    }
    reader.releaseLock();
  }
}
