import { validateDeliveryConfiguration, type DeliveryDepot } from './delivery-policy';

/** MET-05. Server-side approved configuration only; strings are plain display text.
 * Opening hours are informational, not a reservation or proof of stock/readiness.
 */
export type PickupConfiguration = Readonly<{
  depotId: string;
  enabled: boolean;
  label: string;
  address: string;
  hours: string;
  conditions: string;
  charge: Readonly<{ kind: 'included' } | { kind: 'fixed'; netMinor: number }>;
}>;
export type PickupOption = Readonly<{
  depotId: string; label: string; address: string; hours: string; conditions: string; netMinor: number;
}>;
type PickupUnavailable = Readonly<{ status: 'unavailable'; reason: 'invalid_configuration' | 'invalid_selection' | 'no_eligible_pickup' }>;
export type PickupOptions = Readonly<{ status: 'available'; options: readonly PickupOption[] }> | PickupUnavailable;
export type PickupResult = Readonly<{ status: 'available'; option: PickupOption }> | PickupUnavailable;
const id = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(v);
const plain = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max && !/[<>]/.test(v);
const money = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && !Object.is(v, -0);
const unavailable = (reason: PickupUnavailable['reason']): PickupUnavailable => Object.freeze({ status: 'unavailable', reason });
function validCharge(v: PickupConfiguration['charge']): boolean {
  return v.kind === 'included' ? Object.keys(v).length === 1 : v.kind === 'fixed' && Object.keys(v).length === 2 && Object.hasOwn(v, 'netMinor') && money(v.netMinor);
}
export function listPickupOptions(depots: readonly DeliveryDepot[], configs: readonly PickupConfiguration[], productId: string): PickupOptions {
  if (!id(productId)) return unavailable('invalid_selection');
  if (!validateDeliveryConfiguration(depots, []) || !Array.isArray(configs)) return unavailable('invalid_configuration');
  try {
    const seen = new Set<string>();
    const options: PickupOption[] = [];
    for (const c of configs) {
      const depot = depots.find(d => d.id === c.depotId);
      if (!depot || seen.has(c.depotId) || typeof c.enabled !== 'boolean' || !plain(c.label, 160) || !plain(c.address, 500) || !plain(c.hours, 1000) || !plain(c.conditions, 2000) || !validCharge(c.charge)) return unavailable('invalid_configuration');
      seen.add(c.depotId);
      if (!c.enabled || !depot.active || !depot.products.includes(productId)) continue;
      options.push(Object.freeze({ depotId: depot.id, label: c.label, address: c.address, hours: c.hours, conditions: c.conditions, netMinor: c.charge.kind === 'included' ? 0 : c.charge.netMinor }));
    }
    if (!options.length) return unavailable('no_eligible_pickup');
    options.sort((a, b) => a.depotId < b.depotId ? -1 : a.depotId > b.depotId ? 1 : 0);
    return Object.freeze({ status: 'available', options: Object.freeze(options) });
  } catch { return unavailable('invalid_configuration'); }
}
/** No auto-selection or substitution: the customer must explicitly choose an eligible depot. */
export function resolvePickupPolicy(depots: readonly DeliveryDepot[], configs: readonly PickupConfiguration[], productId: string, depotId: string): PickupResult {
  if (!id(depotId)) return unavailable('invalid_selection');
  const result = listPickupOptions(depots, configs, productId);
  if (result.status === 'unavailable') return result;
  const option = result.options.find(o => o.depotId === depotId);
  return option ? Object.freeze({ status: 'available', option }) : unavailable('no_eligible_pickup');
}
