/** Server-side delivery selection for approved J06 MET-02/03/04.
 * Pure domain logic: consumes trusted, versioned configuration and a server-resolved
 * zone/distance. No browser input, commercial defaults, database or route activation.
 */
export type DistanceBand = Readonly<{ minMeters: number; maxMeters: number; netMinor: number }>;
export type DeliveryRule = Readonly<{
  depotId: string; productId: string | null; zoneId: string | null;
  charge: Readonly<{ kind: 'included' } | { kind: 'fixed'; netMinor: number } | { kind: 'distance'; bands: readonly DistanceBand[] }>;
}>;
export type DeliveryDepot = Readonly<{ id: string; active: boolean; priority: number; products: readonly string[]; zones: readonly string[] }>;
export type DeliveryInput = Readonly<{ productId: string; zoneId: string; distancesMeters: Readonly<Record<string, number | null>>; overrideDepotId?: string }>;
export type DeliveryResult = Readonly<{ status: 'available'; depotId: string; netMinor: number; ruleRank: number } | { status: 'unavailable'; reason: 'invalid_configuration' | 'invalid_destination' | 'no_eligible_rate' | 'override_unavailable' }>;
const identifier = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(v);
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && !Object.is(v, -0);
const validIds = (values: readonly string[]) => Array.isArray(values) && values.every(identifier) && new Set(values).size === values.length;
const rank = (r: DeliveryRule) => (r.productId === null ? 0 : 2) + (r.zoneId === null ? 0 : 1);
const compareId = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const unavailable = (reason: Extract<DeliveryResult, {status:'unavailable'}>['reason']): DeliveryResult => Object.freeze({status:'unavailable', reason});
function validCharge(charge: DeliveryRule['charge']): boolean {
  if (charge.kind === 'included') return true;
  if (charge.kind === 'fixed') return integer(charge.netMinor);
  if (charge.kind !== 'distance' || !Array.isArray(charge.bands) || charge.bands.length === 0) return false;
  return charge.bands.every((b: DistanceBand, i: number) => integer(b.minMeters) && integer(b.maxMeters) && integer(b.netMinor) && b.maxMeters > b.minMeters && (i === 0 || b.minMeters === charge.bands[i-1]?.maxMeters));
}
/** Reject same-rank overlaps for a depot. Different depots compete on eligible price. */
export function validateDeliveryConfiguration(depots: readonly DeliveryDepot[], rules: readonly DeliveryRule[]): boolean {
  try {
    if (!Array.isArray(depots) || !Array.isArray(rules) || !validIds(depots.map(d => d.id))) return false;
    if (!depots.every(d => typeof d.active === 'boolean' && integer(d.priority) && validIds(d.products) && validIds(d.zones))) return false;
    const keys = new Set<string>();
    for (const r of rules) {
      if (!depots.some(d => d.id === r.depotId) || !(r.productId === null || identifier(r.productId)) || !(r.zoneId === null || identifier(r.zoneId)) || !validCharge(r.charge)) return false;
      const key = JSON.stringify([r.depotId, r.productId, r.zoneId]);
      if (keys.has(key)) return false;
      keys.add(key);
    }
    return true;
  } catch { return false; }
}
export function resolveDeliveryPolicy(depots: readonly DeliveryDepot[], rules: readonly DeliveryRule[], input: DeliveryInput): DeliveryResult {
  if (!validateDeliveryConfiguration(depots, rules)) return unavailable('invalid_configuration');
  try {
    if (!identifier(input.productId) || !identifier(input.zoneId) || (input.overrideDepotId !== undefined && !identifier(input.overrideDepotId))) return unavailable('invalid_destination');
    const candidates: { depotId: string; netMinor: number; ruleRank: number; priority: number }[] = [];
    for (const depot of depots) {
      if (!depot.active || !depot.products.includes(input.productId) || !depot.zones.includes(input.zoneId)) continue;
      const rule = rules.filter(r => r.depotId === depot.id && (r.productId === null || r.productId === input.productId) && (r.zoneId === null || r.zoneId === input.zoneId)).sort((a,b) => rank(b)-rank(a))[0];
      if (!rule) continue;
      let netMinor: number | undefined;
      if (rule.charge.kind === 'included') netMinor = 0;
      else if (rule.charge.kind === 'fixed') netMinor = rule.charge.netMinor;
      else {
        const distance = Object.hasOwn(input.distancesMeters, depot.id) ? input.distancesMeters[depot.id] : null;
        // Distance is supplied in integer meters by an authorized routing adapter; never rounded to km.
        if (integer(distance)) netMinor = rule.charge.bands.find(b => distance >= b.minMeters && distance < b.maxMeters)?.netMinor;
      }
      // Missing highest-priority rate must not fall back to a lower rank or free delivery.
      if (netMinor === undefined) continue;
      candidates.push({depotId:depot.id, netMinor, ruleRank:rank(rule), priority:depot.priority});
    }
    candidates.sort((a,b) => a.netMinor-b.netMinor || b.priority-a.priority || compareId(a.depotId,b.depotId));
    const selected = input.overrideDepotId === undefined ? candidates[0] : candidates.find(c => c.depotId === input.overrideDepotId);
    if (!selected) return unavailable(input.overrideDepotId === undefined ? 'no_eligible_rate' : 'override_unavailable');
    return Object.freeze({status:'available', depotId:selected.depotId, netMinor:selected.netMinor, ruleRank:selected.ruleRank});
  } catch { return unavailable('invalid_destination'); }
}
