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

## SCHEMA-01 candidate (not active)

The approved private schema candidate is `apps/api/security/j03/industrial-schema-candidate.sql`, not a migration. `industrial-pg-draft.ts` implements only the existing full-replacement edit command behind a dedicated SQL transaction connection, with mandatory injected session verification/fencing and current explicit assignment check. No session provider, pool, route, runtime grants, partial-section edit, read transport, review/approval transition or evidence verifier is installed. No direct browser access; RLS is enabled and forced with no policies. Historical receipt replay is authorized again. The existing PostgreSQL CI harness exercises synthetic storage with an administrative fixture connection only; it cannot prove human session validity, runtime least privilege or real DEV persistence. Before activation, qualify least-privilege grants and append-only enforcement, revocation/session locking, section-preserving edits, review/approval, fresh reads and all remaining gates. No new commercial authority.

## Technical section editing candidate

An explicit `edit_technical` envelope is parsed separately from the original full-replacement command. It requires an assigned contributor and `replace_technical` only, never accepts commercial fields or evidence references (even empty containers), merges supplied technical fields with the current canonical draft under the same dossier lock, preserves omitted fields and protected sections, and retains prior contributors. Explicit BOM arrays replace only BOM. It supports initial/draft/rejected states; approved/submitted/withdrawn states refuse this scoped command. Historical replay is still checked against current authority. No transport or runtime permissions are installed. Existing evidence references are preserved as draft data, not proof for the new revision. The existing PG CI harness adds synthetic verification of scoped edits, denial and preservation; runtime authorization remains unqualified.

## VALIDATION-01 candidate (not active)

The same transaction port accepts the existing submit envelope with an explicitly assigned contributor holding the submit capability, not inferred from edit permissions. It validates the exact stored draft fingerprint and canonical V2 document, records the submitted event and both digests, advances sequence without creating a revision, and writes the historical receipt atomically. No submission with incomplete data; no edit while submitted; replay still requires current authorization. Receipts remain orderable=false.

Pure review checks require the exact format, revision and both digests, a controller distinct from all contributors and the submitter, and a positive review from a controller distinct from the approver. A correction requires a reason and does not constitute a positive review. These checks neither authorize the actor nor verify evidence. They are not a persisted review or approval workflow: review receipt/idempotency, authoritative current-review selection, evidence verification and review/approval persistence remain to be integrated under the existing transaction and authorization gates. No new route, runtime grant, migration, activation or commercial projection.
