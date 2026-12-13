import { resolveDeliveryPolicy, type DeliveryDepot, type DeliveryInput, type DeliveryResult, type DeliveryRule } from './delivery-policy';
import { listPickupOptions, resolvePickupPolicy, type PickupConfiguration, type PickupOptions, type PickupResult } from './pickup-policy';

/** Internal policy composition, not a payment authorization or public HTTP contract.
 * Only a server adapter may supply the product, published config, routing and authorized override.
 * The customer may choose a pickup depot or delivery mode, never prices or distances.
 */
export type FulfillmentConfig = Readonly<{ depots: readonly DeliveryDepot[]; deliveryRules: readonly DeliveryRule[]; pickupConfigs: readonly PickupConfiguration[] }>;
export type FulfillmentSelection = Readonly<{ mode: 'pickup'; depotId: string } | { mode: 'delivery' }>;
export type FulfillmentResult = Readonly<{ status: 'available'; mode: 'pickup'; pickup: Extract<PickupResult, {status:'available'}>['option'] } | { status: 'available'; mode: 'delivery'; delivery: Extract<DeliveryResult, {status:'available'}> } | { status: 'unavailable'; reason: 'invalid_selection' | 'pickup_unavailable' | 'delivery_unavailable' }>;
export type FulfillmentOptions = Readonly<{ status: 'available' | 'unavailable'; pickup: PickupOptions; delivery: DeliveryResult }>;
/** A missing destination does not prevent pickup; a missing tariff does not mean free shipping. */
export function listFulfillmentOptions(config: FulfillmentConfig, productId: string, deliveryInput: Omit<DeliveryInput, 'productId'> | null): FulfillmentOptions {
  const pickup = listPickupOptions(config.depots, config.pickupConfigs, productId);
  const delivery: DeliveryResult = deliveryInput === null ? Object.freeze({status:'unavailable', reason:'invalid_destination'}) : resolveDeliveryPolicy(config.depots, config.deliveryRules, {...deliveryInput, productId});
  return Object.freeze({ status: pickup.status === 'available' || delivery.status === 'available' ? 'available' : 'unavailable', pickup, delivery });
}
/** Require explicit selection. Never substitute another mode or silently change depot. */
export function resolveFulfillmentPolicy(config: FulfillmentConfig, productId: string, deliveryInput: Omit<DeliveryInput, 'productId'> | null, selection: unknown): FulfillmentResult {
  if (typeof selection !== 'object' || selection === null || Array.isArray(selection)) return Object.freeze({status:'unavailable', reason:'invalid_selection'});
  const s = selection as Record<string, unknown>;
  if (Object.hasOwn(s,'mode') && s.mode === 'pickup' && Object.keys(s).length === 2 && Object.hasOwn(s,'depotId') && typeof s.depotId === 'string') {
    const result = resolvePickupPolicy(config.depots, config.pickupConfigs, productId, s.depotId);
    return result.status === 'available' ? Object.freeze({status:'available', mode:'pickup', pickup:result.option}) : Object.freeze({status:'unavailable', reason:'pickup_unavailable'});
  }
  if (Object.hasOwn(s,'mode') && s.mode === 'delivery' && Object.keys(s).length === 1) {
    const result = deliveryInput === null ? null : resolveDeliveryPolicy(config.depots, config.deliveryRules, {...deliveryInput, productId});
    return result?.status === 'available' ? Object.freeze({status:'available', mode:'delivery', delivery:result}) : Object.freeze({status:'unavailable', reason:'delivery_unavailable'});
  }
  return Object.freeze({status:'unavailable', reason:'invalid_selection'});
}
