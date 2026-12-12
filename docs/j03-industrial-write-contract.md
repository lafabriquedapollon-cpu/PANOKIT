# J03 industrial write contract — SOURCE ONLY

The existing industrial command policy is the single-process reference, not a database adapter. The shared wire parser and request fingerprint in `industrial-write-contract.ts` preserve its existing envelope, bounds, command IDs and exact-byte replay identity. No new grant, role, credential, migration, endpoint or adapter is provided.

## Required behavior for an authorized transactional implementation

- Bind the verified server-side session to the actor, format and requested operation. Resolve current assignments and exact operation capabilities from the approved authoritative source. Never trust identity, roles or permissions supplied by the request. Authentication alone is not authorization. Missing, revoked or inconsistent authority must fail closed, including historical receipt replay.
- Retain the existing command policy and domain validation (including the full-replacement capability requirements, independent approval and evidence verification). No new role-to-capability mapping is established here.
- Use one atomic transaction or an equivalent proven concurrency boundary for current-authority checks, compare-and-swap on expected sequence, revision/event append and the durable command receipt. Concurrent writers must not both advance the same sequence. No partial success, lost update or mutation on failure.
- Bind idempotency to the authorized actor, format, command ID and existing exact-byte fingerprint. Exact authorized replay returns the historical receipt without appending another revision/event; same scoped key with different bytes is a conflict. A historical receipt is not current state.
- Preserve immutable version history and event ordering. Keep the approved document and evidence bound to the exact revision/digests. No self-approval, missing evidence approval, or implicit fallback to an earlier approved revision.
- Return the existing minimal CommandResult envelope. No private data, access grants, or publication capability in receipts. All summary projections remain orderable=false. A fresh authorized read is needed to confirm current state; uncertainty is not success.
- Do not implement a new route, database grant, migration or service identity until the actual source of authority, transaction boundary and applicable security gates are separately resolved. This contract is not a security approval or evidence of durable persistence.

## Evidence required before runtime qualification

Verify rollback on failure, concurrent CAS, durable replay across restart, revoked and cross-format access denial, independent approval and evidence binding, consistent fresh reads and unchanged commercial lock. Use explicitly synthetic data in authorized environments. The existing in-memory model and CI cannot prove a deployed database implementation.
