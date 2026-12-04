import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { MAX_DOCUMENT_BYTES, readVerifiedDocument } from "./j12/document-integrity";

const bytes = Buffer.from("%PDF-1.7\nsynthetic-only\n%%EOF");
const expected = { size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
const source = (...parts: Uint8Array[]) => new ReadableStream<Uint8Array>({
  start(controller) { for (const part of parts) controller.enqueue(part); controller.close(); },
});
const signal = () => new AbortController().signal;

test("accept exact multi-chunk size and digest", async () => {
  assert.deepEqual(await readVerifiedDocument(source(bytes.subarray(0, 5), bytes.subarray(5)), expected, signal()), bytes);
});
test("reject truncated response", async () => {
  await assert.rejects(readVerifiedDocument(source(bytes.subarray(1)), expected, signal()));
});
test("reject extra bytes after exact size", async () => {
  await assert.rejects(readVerifiedDocument(source(bytes, Buffer.from("x")), expected, signal()));
});
test("reject digest mismatch at exact size", async () => {
  await assert.rejects(readVerifiedDocument(source(Buffer.alloc(bytes.length)), expected, signal()));
});
test("reject oversized expected metadata", async () => {
  await assert.rejects(readVerifiedDocument(source(bytes), { ...expected, size: MAX_DOCUMENT_BYTES + 1 }, signal()));
});
test("reject empty chunk", async () => {
  await assert.rejects(readVerifiedDocument(source(new Uint8Array(0), bytes), expected, signal()));
});
test("reject stream failure", async () => {
  const broken = new ReadableStream<Uint8Array>({ start(c) { c.error(new Error("synthetic failure")); } });
  await assert.rejects(readVerifiedDocument(broken, expected, signal()));
});
test("abort stalled read and request cancellation", async () => {
  let cancelled = false;
  const stalled = new ReadableStream<Uint8Array>({ cancel() { cancelled = true; } });
  const controller = new AbortController();
  const pending = readVerifiedDocument(stalled, expected, controller.signal);
  controller.abort();
  await assert.rejects(pending);
  assert.equal(cancelled, true);
  assert.equal(stalled.locked, false);
});
test("reject already aborted signal", async () => {
  const controller = new AbortController(); controller.abort();
  await assert.rejects(readVerifiedDocument(source(bytes), expected, controller.signal));
});
test("abort is not blocked by an upstream cancellation that never resolves", async () => {
  const stalled = new ReadableStream<Uint8Array>({ cancel() { return new Promise<void>(() => {}); } });
  const controller = new AbortController();
  const pending = readVerifiedDocument(stalled, expected, controller.signal);
  controller.abort();
  await assert.rejects(pending);
  assert.equal(stalled.locked, false);
});
