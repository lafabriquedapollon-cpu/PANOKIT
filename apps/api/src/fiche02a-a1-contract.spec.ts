import assert from "node:assert/strict";
import { test } from "node:test";

/** TEST_ONLY: acceptance vectors and assertion oracle, not an auth implementation.
 * No live adapter, HTTP route, database, permission issuer or network access.
 * Passing fixture checks is not a passing Dashboard runtime acceptance test.
 */
type CaseId = `A${string}`;
type Status = 200 | 401 | 403 | 503;
type Vector = Readonly<{ id: CaseId; variant: string; scenario: string; status: Status }>;
const vectors: readonly Vector[] = Object.freeze([
  { id: "A01", variant: "missing-token", scenario: "no credentials", status: 401 },
  { id: "A02", variant: "bad-signature", scenario: "unverified signature", status: 401 },
  { id: "A02", variant: "wrong-issuer", scenario: "foreign issuer", status: 401 },
  { id: "A03", variant: "expired", scenario: "expired JWT", status: 401 },
  { id: "A04", variant: "revoked-session", scenario: "valid JWT, revoked or absent session", status: 401 },
  { id: "A05", variant: "disabled-user", scenario: "disabled account", status: 403 },
  { id: "A06", variant: "wrong-subject", scenario: "session belongs to another subject", status: 401 },
  { id: "A07", variant: "no-assignment", scenario: "valid session, no assignment", status: 403 },
  { id: "A08", variant: "foreign-dossier", scenario: "assigned test-a, requested test-b", status: 403 },
  { id: "A09", variant: "client-claims", scenario: "client claims admin, no trusted grant", status: 403 },
  { id: "A10", variant: "authority-error", scenario: "authority unavailable", status: 503 },
  { id: "A10", variant: "authority-timeout", scenario: "authority timeout", status: 503 },
  { id: "A11", variant: "allowed-read", scenario: "valid session and assigned test-a read", status: 200 },
]);

// Synthetic observation format only: not a proposed public HTTP response schema.
// Future independently approved adapter must capture actual observations, never
// derive them from vector.status. No adapter is supplied in this candidate.
type Observation = Readonly<{
  status: number;
  visibleDossierIds: readonly string[];
  privatePdfCount: number;
  privateContactCount: number;
  commercialFieldCount: number;
  orderable: boolean;
  writes: number;
  leakedSecretCount: number;
  existenceDisclosed: boolean;
}>;
function assertObservation(v: Vector, observed: unknown): void {
  assert.deepEqual(observed, {
    status: v.status,
    visibleDossierIds: v.status === 200 ? ["test-a"] : [],
    privatePdfCount: 0,
    privateContactCount: 0,
    commercialFieldCount: 0,
    orderable: false,
    writes: 0,
    leakedSecretCount: 0,
    existenceDisclosed: false,
  });
}

// Fixed example observations, independent of vector.status. They are not
// obtained from an application and must never be counted as runtime evidence.
const refusal = { visibleDossierIds: [], privatePdfCount: 0, privateContactCount: 0,
  commercialFieldCount: 0, orderable: false, writes: 0, leakedSecretCount: 0,
  existenceDisclosed: false } as const;
const exampleObservations: Readonly<Record<string, Observation>> = {
  "missing-token": { ...refusal, status: 401 },
  "bad-signature": { ...refusal, status: 401 },
  "wrong-issuer": { ...refusal, status: 401 },
  "expired": { ...refusal, status: 401 },
  "revoked-session": { ...refusal, status: 401 },
  "disabled-user": { ...refusal, status: 403 },
  "wrong-subject": { ...refusal, status: 401 },
  "no-assignment": { ...refusal, status: 403 },
  "foreign-dossier": { ...refusal, status: 403 },
  "client-claims": { ...refusal, status: 403 },
  "authority-error": { ...refusal, status: 503 },
  "authority-timeout": { ...refusal, status: 503 },
  "allowed-read": { ...refusal, status: 200, visibleDossierIds: ["test-a"] },
};
for (let i = 1; i <= 11; i++) {
  const id = `A${String(i).padStart(2, "0")}`;
  test(`FICHE-02A ${id} TEST_ONLY vector/oracle self-check`, () => {
    const cases = vectors.filter(v => v.id === id);
    assert.ok(cases.length > 0);
    for (const v of cases) {
      const sample = exampleObservations[v.variant];
      assert.ok(sample);
      assertObservation(v, sample);
      // Negative control: an incorrect result must be detected for each variant.
      assert.throws(() => assertObservation(v, { ...sample, status: v.status === 200 ? 403 : 200 }));
    }
  });
}
test("FICHE-02A A12 TEST_ONLY confidentiality oracle rejects injected violations", () => {
  assert.equal(vectors.length, 13);
  assert.equal(new Set(vectors.map(v => v.variant)).size, 13);
  assert.deepEqual(Object.keys(exampleObservations).sort(), vectors.map(v => v.variant).sort());
  for (const v of vectors) {
    const sample = exampleObservations[v.variant];
    assertObservation(v, sample);
    const violations: ReadonlyArray<Partial<Observation>> = [
      { visibleDossierIds: ["test-b"] }, { privatePdfCount: 1 }, { privateContactCount: 1 },
      { commercialFieldCount: 1 }, { orderable: true }, { writes: 1 },
      { leakedSecretCount: 1 }, { existenceDisclosed: true },
    ];
    for (const violation of violations) {
      assert.throws(() => assertObservation(v, { ...sample, ...violation }));
    }
    assert.throws(() => assertObservation(v, { ...sample, extra: "TEST_ONLY unexpected field" }));
    assert.throws(() => assertObservation(v, null));
  }
});
