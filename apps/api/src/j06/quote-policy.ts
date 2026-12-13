import { createHash } from 'node:crypto';
import { PILOT_MODEL, industrialDigest, parseIndustrialRevision, readApprovedPilotFormat } from '../j03/industrial-admission';
import { validateDeliveryConfiguration, type DeliveryInput } from './delivery-policy';
import { listPickupOptions } from './pickup-policy';
import { resolveFulfillmentPolicy, type FulfillmentConfig, type FulfillmentResult } from './fulfillment-policy';
import { calculateTax, type TaxConfiguration, type TaxLine, type TaxSnapshot } from './tax-policy';
import { selectQuoteOptions } from './quote-pricing';

/** MET-11: internal quotation composition. No route, payment authority or live approval.
 * A trusted server adapter must supply one consistent, authenticated snapshot and resolve
 * the destination for this caller. A digest is a consistency check, not authentication.
 */
type Obj = Record<string, unknown>;
type Selection = Readonly<{mode:'pickup';depotId:string} | {mode:'delivery';destinationRef:string}>;
type Request = Readonly<{modelId:typeof PILOT_MODEL;formatId:string;industrialRevision:number;policyRevision:number;taxRevision:number;options:readonly string[];fulfillment:Selection}>;
type Rate = Readonly<{categoryId:string;netMinor:number}>;
type OptionRate = Rate & Readonly<{id:string}>;
export type QuotePolicy = Readonly<{scope:'qualification';modelId:typeof PILOT_MODEL;formatId:string;industrialRevision:number;industrialDigest:string;industrialV2Digest?:string;revision:number;currency:'MAD';base:Rate;options:readonly OptionRate[];fulfillment:FulfillmentConfig;fulfillmentCategories:Readonly<{pickup:string;delivery:string}>;tax:TaxConfiguration}>;
export type UnifiedQuotePort = {readSnapshot(selection:Readonly<{modelId:typeof PILOT_MODEL;formatId:string;fulfillment:Selection}>):Promise<unknown>};
type Available = Extract<FulfillmentResult,{status:'available'}>;
type Quote = Readonly<{scope:'qualification';orderable:false;currency:'MAD';modelId:typeof PILOT_MODEL;formatId:string;industrialRevision:number;industrialDigest:string;policyRevision:number;policyDigest:string;options:readonly string[];fulfillment:Available;destinationRef:string|null;destinationPrecision:'city'|'address'|null;routingDigest:string|null;tax:TaxSnapshot;fingerprint:string}>;
type Reason = 'invalid_request'|'industrial_unavailable'|'policy_unavailable'|'stale_selection'|'option_unavailable'|'delivery_unavailable'|'pickup_unavailable'|'tax_unavailable'|'calculation_unavailable'|'quote_changed'|'address_required';
export type UnifiedQuoteResult = Readonly<{status:'quoted';quote:Quote} | {status:'unavailable';reason:Reason}>;
const unavailable=(reason:Reason):UnifiedQuoteResult=>Object.freeze({status:'unavailable',reason});
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(v);
const ref=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,128}$/.test(v);
const money=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&!Object.is(v,-0);
const pos=(v:unknown):v is number=>money(v)&&v>0;
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const obj=(v:unknown):v is Obj=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const exact=(v:unknown,keys:readonly string[]):v is Obj=>obj(v)&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
/** Copy plain data only; no getters, sparse arrays, cycles, custom prototypes or implicit JSON coercion. */
function canonical(v:unknown,depth=0,budget={nodes:0}):unknown {
  if(depth>32||++budget.nodes>100000)throw Error('invalid data');
  if(v===null||typeof v==='boolean'||(typeof v==='string'&&v.length<=8192)||money(v))return v;
  if(Array.isArray(v)){
    if(v.length>4096||Reflect.ownKeys(v).length!==v.length+1)throw Error('invalid array');
    return Array.from({length:v.length},(_,i)=>{
      const d=Object.getOwnPropertyDescriptor(v,String(i));
      if(!d||!Object.hasOwn(d,'value')||!d.enumerable)throw Error('invalid array item');
      return canonical(d.value,depth+1,budget);
    });
  }
  if(!obj(v))throw Error('invalid object');
  const keys=Reflect.ownKeys(v);
  if(keys.length>4096||keys.some(k=>typeof k!=='string'))throw Error('invalid keys');
  const result:Obj=Object.create(null) as Obj;
  for(const k of Object.keys(v).sort()){
    const d=Object.getOwnPropertyDescriptor(v,k);
    if(!d||!Object.hasOwn(d,'value')||!d.enumerable)throw Error('invalid property');
    result[k]=canonical(d.value,depth+1,budget);
  }
  if(Object.keys(result).length!==keys.length)throw Error('hidden property');
  return result;
}
/** Detached plain-data copy shared by the transaction authority and quote engine. */
export function copyCanonicalQuoteData(value:unknown):unknown {return canonical(value);}
export function quotePolicyDigest(value:unknown):string {
  return createHash('sha256').update(JSON.stringify(canonical(value)),'utf8').digest('hex');
}
function parseRequest(raw:unknown):Request|null {
  const v=canonical(raw);
  if(!exact(v,['modelId','formatId','industrialRevision','policyRevision','taxRevision','options','fulfillment'])||v.modelId!==PILOT_MODEL||!id(v.formatId)||!pos(v.industrialRevision)||!pos(v.policyRevision)||!pos(v.taxRevision)||!Array.isArray(v.options)||v.options.length>32||!v.options.every(id)||new Set(v.options).size!==v.options.length)return null;
  const f=v.fulfillment;
  let fulfillment:Selection;
  if(exact(f,['mode','depotId'])&&f.mode==='pickup'&&id(f.depotId))fulfillment=Object.freeze({mode:'pickup',depotId:f.depotId});
  else if(exact(f,['mode','destinationRef'])&&f.mode==='delivery'&&ref(f.destinationRef))fulfillment=Object.freeze({mode:'delivery',destinationRef:f.destinationRef});
  else return null;
  return Object.freeze({modelId:PILOT_MODEL,formatId:v.formatId,industrialRevision:v.industrialRevision,policyRevision:v.policyRevision,taxRevision:v.taxRevision,options:Object.freeze([...v.options].sort()),fulfillment});
}
function parsePolicy(v:unknown,r:Request,indDigest:string):QuotePolicy|null {
  const keys=['scope','modelId','formatId','industrialRevision','industrialDigest','revision','currency','base','options','fulfillment','fulfillmentCategories','tax'];
  if(obj(v)&&Object.hasOwn(v,'industrialV2Digest')){keys.push('industrialV2Digest');if(!hash(v.industrialV2Digest))return null;}
  if(!exact(v,keys)||v.scope!=='qualification'||v.modelId!==r.modelId||v.formatId!==r.formatId||v.industrialRevision!==r.industrialRevision||v.industrialDigest!==indDigest||!pos(v.revision)||v.currency!=='MAD')return null;
  if(!exact(v.base,['categoryId','netMinor'])||!id(v.base.categoryId)||!pos(v.base.netMinor)||!Array.isArray(v.options)||v.options.length>128)return null;
  const seen=new Set<string>();
  for(const o of v.options){if(!exact(o,['id','categoryId','netMinor'])||!id(o.id)||!id(o.categoryId)||!money(o.netMinor)||seen.has(o.id))return null;seen.add(o.id);}
  if(!exact(v.fulfillmentCategories,['delivery','pickup'])||!id(v.fulfillmentCategories.delivery)||!id(v.fulfillmentCategories.pickup)||!exact(v.fulfillment,['depots','deliveryRules','pickupConfigs'])||!obj(v.tax))return null;
  const p=v as unknown as QuotePolicy;
  if(!validateDeliveryConfiguration(p.fulfillment.depots,p.fulfillment.deliveryRules)||!Array.isArray(p.fulfillment.pickupConfigs))return null;
  const pickup=listPickupOptions(p.fulfillment.depots,p.fulfillment.pickupConfigs,r.modelId);
  if(pickup.status==='unavailable'&&pickup.reason==='invalid_configuration')return null;
  return p;
}
function routing(v:unknown,destinationRef:string):Readonly<{input:Omit<DeliveryInput,'productId'>;precision:'city'|'address';digest:string}>|null {
  if(!exact(v,['destinationRef','precision','zoneId','distancesMeters','revision','override'])||v.destinationRef!==destinationRef||(v.precision!=='city'&&v.precision!=='address')||!id(v.zoneId)||!pos(v.revision)||!obj(v.distancesMeters)||Object.entries(v.distancesMeters).some(([k,n])=>!id(k)||!(n===null||money(n))))return null;
  const input:Omit<DeliveryInput,'productId'>={zoneId:v.zoneId,distancesMeters:v.distancesMeters as Record<string,number|null>};
  if(v.override===null)return {input,precision:v.precision,digest:quotePolicyDigest(v)};
  if(!exact(v.override,['depotId','authorized'])||!id(v.override.depotId)||v.override.authorized!==true)return null;
  return {input:{...input,overrideDepotId:v.override.depotId},precision:v.precision,digest:quotePolicyDigest(v)};
}
export async function calculateUnifiedQuote(raw:unknown,port:UnifiedQuotePort):Promise<UnifiedQuoteResult> {
  let r:Request|null;
  try{r=parseRequest(raw);}catch{return unavailable('invalid_request');}
  if(!r)return unavailable('invalid_request');
  try{
    const s=canonical(await port.readSnapshot(Object.freeze({modelId:r.modelId,formatId:r.formatId,fulfillment:r.fulfillment})));
    if(!exact(s,['industrial','industrialApproval','policy','policyApproval','routing']))return unavailable('policy_unavailable');
    const industrial=parseIndustrialRevision(s.industrial);
    if(!industrial||industrial.formatId!==r.formatId||!await readApprovedPilotFormat({readSnapshot:async()=>({revision:industrial,approval:s.industrialApproval})}))return unavailable('industrial_unavailable');
    if(industrial.revision!==r.industrialRevision)return unavailable('stale_selection');
    const indDigest=industrialDigest(industrial),p=parsePolicy(s.policy,r,indDigest);
    if(!p)return unavailable('policy_unavailable');
    const policyDigest=quotePolicyDigest(p),a=s.policyApproval;
    if(!exact(a,['scope','status','revision','digest'])||a.scope!=='qualification'||a.status!=='approved'||a.revision!==p.revision||a.digest!==policyDigest)return unavailable('policy_unavailable');
    if(p.revision!==r.policyRevision||p.tax.revision!==r.taxRevision)return unavailable('stale_selection');
    const options=selectQuoteOptions(r.options,p.options);
    if(!options)return unavailable('option_unavailable');
    const route=r.fulfillment.mode==='delivery'?routing(s.routing,r.fulfillment.destinationRef):null;
    if(r.fulfillment.mode==='delivery'&&!route)return unavailable('delivery_unavailable');
    if(r.fulfillment.mode==='pickup'&&s.routing!==null)return unavailable('pickup_unavailable');
    const fulfillment=resolveFulfillmentPolicy(p.fulfillment,r.modelId,route?.input??null,r.fulfillment.mode==='delivery'?{mode:'delivery'}:r.fulfillment);
    if(fulfillment.status==='unavailable')return unavailable(r.fulfillment.mode==='delivery'?'delivery_unavailable':'pickup_unavailable');
    const fee=fulfillment.mode==='delivery'?fulfillment.delivery.netMinor:fulfillment.pickup.netMinor;
    const lines:TaxLine[]=[{lineId:'kit',...p.base},...options.map((o,i)=>({lineId:`option-${i}`,categoryId:o.categoryId,netMinor:o.netMinor})),{lineId:'fulfillment',categoryId:p.fulfillmentCategories[fulfillment.mode],netMinor:fee}];
    const tax=calculateTax(p.tax,r.taxRevision,lines);
    if(tax.status==='unavailable')return unavailable('tax_unavailable');
    const quote=Object.freeze({scope:'qualification' as const,orderable:false as const,currency:'MAD' as const,modelId:r.modelId,formatId:r.formatId,industrialRevision:r.industrialRevision,industrialDigest:indDigest,policyRevision:p.revision,policyDigest,options:r.options,fulfillment,destinationRef:r.fulfillment.mode==='delivery'?r.fulfillment.destinationRef:null,destinationPrecision:route?.precision??null,routingDigest:route?.digest??null,tax:tax.snapshot});
    return Object.freeze({status:'quoted',quote:Object.freeze({...quote,fingerprint:quotePolicyDigest(quote)})});
  }catch{return unavailable('calculation_unavailable');}
}
/** Re-read and recalculate; city previews cannot be accepted. Never authorizes purchase. */
export async function revalidateUnifiedQuote(raw:unknown,expectedFingerprint:unknown,port:UnifiedQuotePort):Promise<UnifiedQuoteResult> {
  if(!hash(expectedFingerprint))return unavailable('invalid_request');
  const result=await calculateUnifiedQuote(raw,port);
  if(result.status==='unavailable')return result;
  if(result.quote.destinationPrecision==='city')return unavailable('address_required');
  return result.quote.fingerprint===expectedFingerprint?result:unavailable('quote_changed');
}
