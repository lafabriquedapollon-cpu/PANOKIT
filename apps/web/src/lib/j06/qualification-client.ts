/** J06 qualification client. No automatic calls, storage, cookies, prices or order authority. */
const prefix = '/j06/qualification';
const hex = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const unavailable = () => ({status: 'unavailable' as const});
const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const exact = (v: unknown, keys: readonly string[]): v is Record<string, unknown> => object(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
export type QualificationSelection = Readonly<{modelId: 'caisson-rectangulaire'; formatId: string; industrialRevision: number; policyRevision: number; taxRevision: number; options: readonly string[]; fulfillment: Readonly<{mode: 'pickup'; depotId: string} | {mode: 'delivery'; destinationRef: string}>}>;
// Only the server's selection fields cross the wire; no identity, price, token or customer data.
function selection(v: unknown): v is QualificationSelection {
  if (!exact(v, ['modelId', 'formatId', 'industrialRevision', 'policyRevision', 'taxRevision', 'options', 'fulfillment']) || v.modelId !== 'caisson-rectangulaire' || typeof v.formatId !== 'string' || ![v.industrialRevision, v.policyRevision, v.taxRevision].every(n => typeof n === 'number' && Number.isSafeInteger(n) && n > 0) || !Array.isArray(v.options) || v.options.length > 32 || !v.options.every(x => typeof x === 'string')) return false;
  const f = v.fulfillment;
  return (exact(f, ['mode', 'depotId']) && f.mode === 'pickup' && typeof f.depotId === 'string') || (exact(f, ['mode', 'destinationRef']) && f.mode === 'delivery' && typeof f.destinationRef === 'string');
}
type Path = '/session' | '/quote' | '/revalidate' | '/session/revoke';
type Outcome = Readonly<{status: 'issued' | 'revoked' | 'unavailable'}>;
export type QualificationReceipt = Readonly<{status: 'stored' | 'revalidated'; fingerprint: string; orderable: false}> | Readonly<{status: 'unavailable'}>;

/** Only the existing API paths; no caller-provided URL or persisted bearer.
 * The receipt is deliberately non-commercial: no tax/price values are exposed to UI.
 * The origin/routing contract must be qualified before using this in PriceReview. */
export function createGuestQualificationClient() {
  let bearer: string | null = null;
  let disposed = false;
  let active: AbortController | null = null;
  async function send(path: Path, body: unknown, auth: string | null, expected: number, signal: AbortSignal): Promise<unknown> {
    if (typeof window === 'undefined' || !window.isSecureContext || window.location.protocol !== 'https:' || signal.aborted) throw Error('QUALIFICATION_UNAVAILABLE');
    const origin = window.location.origin;
    const url = new URL(prefix + path, origin).href;
    const json = JSON.stringify(body);
    if (typeof json !== 'string' || new TextEncoder().encode(json).length > 8192) throw Error('QUALIFICATION_UNAVAILABLE');
    const response = await fetch(url, {method: 'POST', headers: {'content-type': 'application/json', ...(auth === null ? {} : {authorization: 'Bearer ' + auth})}, body: json, credentials: 'omit', mode: 'same-origin', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer', signal});
    if (response.status !== expected || response.redirected || response.url !== url || response.headers.get('content-type') !== 'application/json; charset=utf-8' || !response.headers.get('cache-control')?.split(',').some(v => v.trim().toLowerCase() === 'no-store') || response.headers.get('x-content-type-options') !== 'nosniff') {
      await response.body?.cancel().catch(() => {});
      throw Error('QUALIFICATION_UNAVAILABLE');
    }
    const reader = response.body?.getReader();
    if (!reader) throw Error('QUALIFICATION_UNAVAILABLE');
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const r = await reader.read();
        if (signal.aborted) throw Error('QUALIFICATION_UNAVAILABLE');
        if (r.done) break;
        size += r.value.length;
        if (size > 262144) throw Error('QUALIFICATION_UNAVAILABLE');
        chunks.push(r.value);
      }
      const bytes = new Uint8Array(size); let at = 0;
      for (const c of chunks) { bytes.set(c, at); at += c.length; }
      return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes)) as unknown;
    } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  }
  async function run<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T | ReturnType<typeof unavailable>> {
    if (disposed || active) return unavailable();
    const controller = new AbortController(); active = controller;
    try { const value = await fn(controller.signal); return disposed || controller.signal.aborted ? unavailable() : value; }
    catch { return unavailable(); }
    finally { active = null; }
  }
  async function receipt(path: '/quote' | '/revalidate', body: unknown): Promise<QualificationReceipt> {
    return run(async signal => {
      if (!bearer) return unavailable();
      const v = await send(path, body, bearer, 200, signal);
      const status = path === '/quote' ? 'stored' : 'revalidated';
      if (!exact(v, ['status', 'quote']) || v.status !== status || !object(v.quote) || v.quote.scope !== 'qualification' || v.quote.orderable !== false || v.quote.currency !== 'MAD' || !hex(v.quote.fingerprint)) return unavailable();
      if (path === '/revalidate' && (!object(body) || v.quote.fingerprint !== body.fingerprint)) return unavailable();
      return {status, fingerprint: v.quote.fingerprint, orderable: false as const};
    });
  }
  return Object.freeze({
    async issue(): Promise<Outcome> {
      return run(async signal => {
        if (bearer) return unavailable();
        const v = await send('/session', {}, null, 201, signal);
        if (disposed || signal.aborted || !exact(v, ['status', 'token']) || v.status !== 'issued' || !hex(v.token)) return unavailable();
        bearer = v.token;
        return {status: 'issued' as const};
      });
    },
    async quote(input: QualificationSelection): Promise<QualificationReceipt> {
      try { return selection(input) ? receipt('/quote', input) : unavailable(); } catch { return unavailable(); }
    },
    async revalidate(fingerprint: unknown): Promise<QualificationReceipt> {
      return hex(fingerprint) ? receipt('/revalidate', {fingerprint}) : unavailable();
    },
    async revoke(): Promise<Outcome> {
      return run(async signal => {
        if (!bearer) return unavailable();
        const v = await send('/session/revoke', {}, bearer, 200, signal);
        if (!exact(v, ['status']) || v.status !== 'revoked') return unavailable();
        bearer = null;
        return {status: 'revoked' as const};
      });
    },
    // Local disposal is NOT proof of server revocation. No implicit retry or network call.
    dispose() { disposed = true; bearer = null; active?.abort(); }
  });
}
