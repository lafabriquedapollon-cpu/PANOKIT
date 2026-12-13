/** MET-06: pure server-side calculation. No tax-law defaults or payment authorization.
 * Categories, taxable net amounts, revision and rounding come from a trusted server adapter.
 * Supported rounding strategies are technical candidates, not accounting approval.
 */
export type TaxRounding = 'line-half-up' | 'category-half-up';
export type TaxRate = Readonly<{ categoryId: string; vatBps: number }>;
export type TaxConfiguration = Readonly<{ revision: number; currency: 'MAD'; rounding: TaxRounding; rates: readonly TaxRate[] }>;
export type TaxLine = Readonly<{ lineId: string; categoryId: string; netMinor: number }>;
export type TaxCategoryTotal = Readonly<{ categoryId: string; vatBps: number; netMinor: number; vatMinor: number; totalMinor: number }>;
export type TaxSnapshot = Readonly<{ revision: number; currency: 'MAD'; rounding: TaxRounding; lines: readonly TaxLine[]; categories: readonly TaxCategoryTotal[]; netMinor: number; vatMinor: number; totalMinor: number }>;
export type TaxResult = Readonly<{ status: 'calculated'; snapshot: TaxSnapshot }> | Readonly<{ status: 'unavailable'; reason: 'invalid_configuration' | 'stale_revision' | 'invalid_lines' | 'missing_category' | 'money_overflow' }>;
const id = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(v);
const minor = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && !Object.is(v, -0);
const positive = (v: unknown): v is number => minor(v) && v > 0;
const exact = (v: unknown, keys: readonly string[]): v is Record<string, unknown> => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const proto: unknown = Object.getPrototypeOf(v);
  return (proto === Object.prototype || proto === null) && Reflect.ownKeys(v).length === keys.length && keys.every(k => {
    const d = Object.getOwnPropertyDescriptor(v, k);
    return d !== undefined && Object.hasOwn(d, 'value') && d.enumerable === true;
  });
};
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const unavailable = (reason: Extract<TaxResult, {status:'unavailable'}>['reason']): TaxResult => Object.freeze({status:'unavailable', reason});
const safe = (n: bigint): number => {
  if (n < 0n || n > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('money_overflow');
  return Number(n);
};
const halfUp = (net: bigint, bps: number): bigint => (net * BigInt(bps) + 5000n) / 10000n;
/** No fallback rate or rounding. An explicit zero rate is supported. */
export function calculateTax(config: unknown, expectedRevision: unknown, rawLines: unknown): TaxResult {
  let phase: 'invalid_configuration' | 'invalid_lines' | 'money_overflow' = 'invalid_configuration';
  try {
    if (!exact(config, ['revision','currency','rounding','rates']) || !positive(config.revision) || config.currency !== 'MAD' || (config.rounding !== 'line-half-up' && config.rounding !== 'category-half-up') || !Array.isArray(config.rates) || config.rates.length === 0 || config.rates.length > 256) return unavailable('invalid_configuration');
    const rates = new Map<string, number>();
    for (const rate of config.rates as unknown[]) {
      if (!exact(rate,['categoryId','vatBps']) || !id(rate.categoryId) || !minor(rate.vatBps) || rate.vatBps > 10000 || rates.has(rate.categoryId)) return unavailable('invalid_configuration');
      rates.set(rate.categoryId,rate.vatBps);
    }
    if (!positive(expectedRevision) || expectedRevision !== config.revision) return unavailable('stale_revision');
    phase = 'invalid_lines';
    if (!Array.isArray(rawLines) || rawLines.length === 0 || rawLines.length > 512) return unavailable('invalid_lines');
    const seen = new Set<string>();
    const lines: TaxLine[] = [];
    const grouped = new Map<string, {net: bigint; vat: bigint; bps: number}>();
    for (const line of rawLines as unknown[]) {
      if (!exact(line,['lineId','categoryId','netMinor']) || !id(line.lineId) || !id(line.categoryId) || !minor(line.netMinor) || seen.has(line.lineId)) return unavailable('invalid_lines');
      const bps = rates.get(line.categoryId);
      if (bps === undefined) return unavailable('missing_category');
      seen.add(line.lineId);
      lines.push(Object.freeze({lineId:line.lineId,categoryId:line.categoryId,netMinor:line.netMinor}));
      const bucket = grouped.get(line.categoryId) ?? {net:0n,vat:0n,bps};
      bucket.net += BigInt(line.netMinor);
      if (config.rounding === 'line-half-up') bucket.vat += halfUp(BigInt(line.netMinor),bps);
      grouped.set(line.categoryId,bucket);
    }
    phase = 'money_overflow';
    let net = 0n, vat = 0n;
    const categories: TaxCategoryTotal[] = [];
    for (const [categoryId,bucket] of [...grouped].sort(([a],[b])=>compare(a,b))) {
      const categoryVat = config.rounding === 'category-half-up' ? halfUp(bucket.net,bucket.bps) : bucket.vat;
      categories.push(Object.freeze({categoryId,vatBps:bucket.bps,netMinor:safe(bucket.net),vatMinor:safe(categoryVat),totalMinor:safe(bucket.net+categoryVat)}));
      net += bucket.net;
      vat += categoryVat;
    }
    lines.sort((a,b)=>compare(a.lineId,b.lineId));
    const snapshot: TaxSnapshot = Object.freeze({revision:config.revision,currency:config.currency,rounding:config.rounding,lines:Object.freeze(lines),categories:Object.freeze(categories),netMinor:safe(net),vatMinor:safe(vat),totalMinor:safe(net+vat)});
    return Object.freeze({status:'calculated',snapshot});
  } catch { return unavailable(phase); }
}
