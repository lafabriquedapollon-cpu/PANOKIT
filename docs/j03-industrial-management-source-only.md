# J03 E3 D1-C — SOURCE_ONLY reference model

This candidate integrates the isolated V2 industrial contract, management model, read and command policies and offline structural ledger verifier. Tests are synthetic only. No route, identity issuer, real permissions, database, storage, pricing activation or deployment is introduced.

The V1 admission parser is unchanged. Only import paths and test locations are adapted from the D1-C candidate (SHA-256 `e9e139035c98afea47515dbf2c0c9af72b53e929a6ef68a364751cedfe5c7492`). The 141 inherited tests are discoverable by the existing API test command. Full repository CI is a separate gate.

## Boundary

Only the composed command model is a candidate boundary, and it is not a real authentication boundary. The raw management/read methods must not be exposed. Commands use server-supplied authority ports and exact format/action capabilities; full replacement requires technical, commercial and evidence capabilities. Section reads require summary authority in the composition. The model does not issue rights. Receipts are minimal and historical; replays require fresh authority and exact request bytes. The in-memory receipt map is bounded, not durable or atomic with the mutation across failures. `orderable` remains false.

The ledger verifier is offline structural replay with synthetic historical authority, not authentication of evidence or checkpoints, restoration, or a persistence adapter. Independent authenticated inventory/checkpoints, an atomic PostgreSQL transaction with head/revision/event/receipt, session/revocation, physical transport and PG01–PG18 qualification remain open. A real HTTP boundary requires explicit approval, bounded raw parsing, CSRF/origin policy, no-cache, and fresh server-side identity. No production data may be approved using this model.
