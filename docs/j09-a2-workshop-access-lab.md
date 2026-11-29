# J09 A2 — workshop identity and transport LAB

GOAL: bind a synthetic server-provisioned operator session to exactly one A1 reader, with no request-controlled scope. SUCCESS: real loopback HTTP + PG17, invalid/expired/revoked/reassigned sessions and injected scope denied, revocation during read discards results; no production permission.

The session registry is process-local and intentionally synthetic. Random 256-bit bearer capabilities are stored only as SHA-256 digests; assignment changes revoke existing sessions. The fixture provisions identities out of band; there is no login, public route, Supabase Auth, MFA claim, or real operator. A fresh authorization check follows each awaited database read; this is not a guarantee of atomic revocation at network delivery or across processes. Browser integration and real identity are not certified. The broker is explicitly started by tests on IPv4 loopback only; no AppModule registration. A1 reader role and minimal projection remain unchanged. No deployment or fabrication.

PROOF: six unit tests and five real PG17/HTTP scenarios J09_A2_RESULT; J08/A1 regression in stacked PR. Exact V4 source is still missing; no graphic integration until recovered or separately approved.
