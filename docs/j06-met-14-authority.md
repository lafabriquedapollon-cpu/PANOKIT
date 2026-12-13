# J06-MET-14 — quote authority composition

GOAL: reuse the industrial V2 verifier and MET-13 transaction adapter without inventing guest authority, routing or tariff approval. Development candidate only.

## Source compatibility and blockers

- J03 `industrial-contract-v2.ts` exposes `readVerifiedV2` and `matchesFutureTariffBinding`; both are reused. Legacy approval alone is insufficient. The V2 candidate has a distinct digest, review and evidence binding. No fabricated approval or conversion of an unapproved industrial document.
- J04 `live-session-readonly.ts` explicitly provides recognition, not current session authorization; pricing admin access and SEC01 are internal collaborator contracts, not guest sessions. Product V1 requires checkout without account. J07 historical guest lease is LAB-bound and does not authenticate a new qualification guest. Do not repurpose these privileges or hard-code a session.
- MET-11/12/13 contain no approved current policy publisher or authoritative destination ownership/routing provider for the new qualification scope. No live grants, credentials, route, session issuance or real commercial figures have been created.

## Candidate

`createQualificationPgAuthority` composes `QualificationAuthoritySources` into the existing MET-13 port. The independent providers must authenticate/fence the guest session on the same dedicated serializable connection and supply current approvals and owned routing. It verifies the same session hash on lock and final recheck, refuses a snapshot before lock or on another connection/owner, and checks the source data using existing canonical plain-data copying and the two J03 approval digests. It only projects the original approved legacy document and approval, never generates one. Pricing must carry the exact V2 digest and its independently approved policy digest must cover that field. Delivery requires a matching owned destination; pickup uses no routing provider. No public route or checkout approval.

The core MET-11 policy parser now accepts an optional `industrialV2Digest` (64 lowercase hex). Existing legacy qualification fixtures still work unchanged and remain non-orderable; only the new authority composition **requires** this binding and actual V2 verification. The existing policy digest includes the optional field, so the existing persisted quote fingerprint changes when the V2 binding changes, without changing the persisted quote schema. A digest is not a signature or evidence of authority. The source providers are not implemented by this change; the adapter must not be activated before their independently reviewed transaction/locking/access contracts exist. Do not use a user-supplied hash as a verified session. No duration or retention policy assumed.

## Qualification

Local strict TypeScript + declaration and 22 new cases, 85 existing MET-11/12/13 cases. SQL protocol double, not actual auth. The existing PG17 helper adds four synthetic DB-backed integration cases (dual approvals, V2 drift, missing binding, revoked guest), reusing its existing role, RLS policy, tables and connection; no additional grant or workflow. Syntax check only locally; PG tests are pending until authorized commit and CI. No FUE-I/G or production persistence claimed.

NEXT after commit/CI: decide and implement actual guest capability issuance/session fencing and authoritative pricing/industrial/routing readers from approved sources. Real schema/migration/rights remain separate human gates, real rates/conditions remain accounting/industrial gates. Do not add another generic adapter layer before these contracts are available.
