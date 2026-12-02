/** J11-D1A: pure LAB normalization, routing and static messages. No I/O.
 * All inputs are inert JSON data. Authority facts are supplied by a trusted server
 * adapter (not implemented here); this module does NOT authenticate a caller.
 * A routing plan is not a delivery, consent proof or manufacturing permission.
 */
import {createHash} from "node:crypto";

const policy = {
  "order.registered.v1": {source:"j10.commercial_audit",aggregate:"order",code:"ORDER_REGISTERED",roles:["client","admin"]},
  "workshop.case.opened.v1": {source:"j08.events",aggregate:"case",code:"opened",roles:["workshop"]},
  "bat.correction.required.v1": {source:"j08.events",aggregate:"case",code:"correction",roles:["workshop","admin"]},
  "bat.infeasible.v1": {source:"j08.events",aggregate:"case",code:"infeasible",roles:["workshop","admin"]},
  "bat.action.required.v1": {source:"j08.link_events",aggregate:"case",code:"issued",roles:["client"]},
  "bat.approved.v1": {source:"j08.bat_decisions",aggregate:"case",code:"approved",roles:["client","workshop"]},
  "bat.refused.v1": {source:"j08.bat_decisions",aggregate:"case",code:"refused",roles:["client","workshop","admin"]},
  "bat.expired.v1": {source:"j08.bat_expirations",aggregate:"case",code:"expired",roles:["client","admin"]},
  "bat.superseded.v1": {source:"j08.events",aggregate:"case",code:"superseded",roles:["workshop","admin"]},
  "payment.simulated.v1": {source:"j10.commercial_audit",aggregate:"order",code:"SIMULATED_PAYMENT_RECORDED",roles:["admin"]},
} as const;
export type EventType = keyof typeof policy;
export type Role = "client"|"workshop"|"admin";
export type Locale = "fr"|"ar";
export type Channel = "INTERNAL"|"WHATSAPP_FAKE"|"SMS_FAKE";
export const EVENT_TYPES: readonly EventType[] = Object.freeze(Object.keys(policy) as EventType[]);
export const ATTENTION_TYPE = "notification.attention.required.v1" as const;
export const POLICY_VERSION = 1 as const;
export const TEMPLATE_VERSION = 1 as const;
const MAX_BYTES = 4096;
const DAY = 86_400_000;
const uuid = (v:unknown): v is string => typeof v==="string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const hex = (v:unknown): v is string => typeof v==="string" && /^[0-9a-f]{64}$/.test(v);
const sequence = (v:unknown): v is string => typeof v==="string" && /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v)<=9223372036854775807n;
const uint = (v:unknown): v is number => typeof v==="number" && Number.isSafeInteger(v) && v>=0 && !Object.is(v,-0);
const time = (v:unknown): v is number => uint(v) && v<=8_640_000_000_000_000;
const iso = (v:unknown): v is string => {
  if(typeof v!=="string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v))return false;
  const t=Date.parse(v);
  return time(t) && new Date(t).toISOString()===v;
};
const sha = (v:unknown):string => createHash("sha256").update(JSON.stringify(v),"utf8").digest("hex");

/** Strict, copied own data properties only; rejects accessors, symbols, prototypes
 * other than Object/null, and extra/missing properties. JS Proxy objects are not
 * an admissible external representation: callers must parse JSON first. */
function record(v:unknown, keys:readonly string[]): Record<string,unknown>|null {
  if(v===null || typeof v!=="object" || Array.isArray(v))return null;
  const p=Object.getPrototypeOf(v);
  if(p!==Object.prototype && p!==null)return null;
  const actual=Reflect.ownKeys(v);
  if(actual.length!==keys.length || actual.some(k=>typeof k!=="string"||!keys.includes(k)))return null;
  const out:Record<string,unknown>=Object.create(null);
  for(const k of keys){
    const d=Object.getOwnPropertyDescriptor(v,k);
    if(!d || !Object.hasOwn(d,"value") || !d.enumerable)return null;
    out[k]=d.value;
  }
  return out;
}
function list(v:unknown):unknown[]|null {
  if(!Array.isArray(v) || Object.getPrototypeOf(v)!==Array.prototype || v.length>100)return null;
  if(Reflect.ownKeys(v).length!==v.length+1)return null;
  const out:unknown[]=[];
  for(let i=0;i<v.length;i++){
    const d=Object.getOwnPropertyDescriptor(v,String(i));
    if(!d || !Object.hasOwn(d,"value") || !d.enumerable)return null;
    out.push(d.value);
  }
  return out;
}
function eventType(v:unknown):v is EventType{return typeof v==="string" && Object.hasOwn(policy,v);}
type Payload<K extends EventType> = Readonly<{code:(typeof policy)[K]["code"]}>;
type EventFor<K extends EventType> = Readonly<{
  schemaVersion:1; environment:"LAB"; eventId:string; eventType:K;
  sourceNamespace:(typeof policy)[K]["source"]; sourceId:string;
  aggregateType:(typeof policy)[K]["aggregate"]; aggregateId:string;
  aggregateVersion:number; correlationId:string; occurredAt:string; payload:Payload<K>;
}>;
export type LabEvent = {[K in EventType]:EventFor<K>}[EventType];
export type Normalization = Readonly<{status:"valid";event:LabEvent;digest:string}>|Readonly<{status:"invalid"}>;
const invalid = Object.freeze({status:"invalid"} as const);
export function eventIdentity(sourceNamespace:string,sourceId:string,type:EventType):string{
  return sha(["PANOKIT","J11","LAB",1,sourceNamespace,sourceId,type]);
}
/** Stable identity excludes mutable metadata; the canonical digest covers all fields. */
export function normalizeEvent(input:unknown):Normalization{
  try{
    const r=record(input,["schemaVersion","environment","eventId","eventType","sourceNamespace","sourceId","aggregateType","aggregateId","aggregateVersion","correlationId","occurredAt","payload"]);
    if(!r||r.schemaVersion!==1||r.environment!=="LAB"||!eventType(r.eventType)||!hex(r.eventId)||!uuid(r.aggregateId)||!uuid(r.correlationId)||!uint(r.aggregateVersion)||!iso(r.occurredAt))return invalid;
    const t=r.eventType,p=policy[t];
    if(r.sourceNamespace!==p.source||r.aggregateType!==p.aggregate)return invalid;
    if(p.aggregate==="order"||t==="workshop.case.opened.v1"){
      if(r.aggregateVersion!==0)return invalid;
    }else if(t!=="bat.correction.required.v1"&&t!=="bat.infeasible.v1"&&r.aggregateVersion===0)return invalid;
    if(p.source==="j08.bat_decisions"||p.source==="j08.bat_expirations"){
      if(r.sourceId!==r.aggregateId+":"+String(r.aggregateVersion))return invalid;
    }else if(!sequence(r.sourceId))return invalid;
    if(typeof r.sourceId!=="string"||r.eventId!==eventIdentity(p.source,r.sourceId,t))return invalid;
    const payload=record(r.payload,["code"]);
    if(!payload||payload.code!==p.code)return invalid;
    const event=Object.freeze({
      schemaVersion:1,environment:"LAB",eventId:r.eventId,eventType:t,sourceNamespace:p.source,sourceId:r.sourceId,
      aggregateType:p.aggregate,aggregateId:r.aggregateId,aggregateVersion:r.aggregateVersion,
      correlationId:r.correlationId,occurredAt:r.occurredAt,payload:Object.freeze({code:p.code}),
    }) as LabEvent;
    if(Buffer.byteLength(JSON.stringify(event),"utf8")>MAX_BYTES)return invalid;
    return Object.freeze({status:"valid",event,digest:sha(event)});
  }catch{return invalid;}
}
export function compareReplay(previous:unknown,next:unknown):"invalid"|"distinct"|"duplicate"|"conflict"{
  const a=normalizeEvent(previous),b=normalizeEvent(next);
  if(a.status!=="valid"||b.status!=="valid")return "invalid";
  // Each canonical source row has one transition type, even when its normalized event ID differs.
  if(a.event.sourceNamespace===b.event.sourceNamespace&&a.event.sourceId===b.event.sourceId&&a.event.eventType!==b.event.eventType)return "conflict";
  return a.event.eventId!==b.event.eventId?"distinct":a.digest===b.digest?"duplicate":"conflict";
}

const messages: Readonly<Record<EventType,Readonly<Record<Locale,string>>>> = {
  "order.registered.v1":{fr:"Votre dossier est enregistré. Aucun paiement réel confirmé.",ar:"تم تسجيل الملف. لا يوجد تأكيد لدفع حقيقي."},
  "workshop.case.opened.v1":{fr:"Dossier à examiner techniquement. Fabrication non autorisée.",ar:"ملف للمراجعة التقنية. التصنيع غير مسموح."},
  "bat.correction.required.v1":{fr:"Une correction technique est nécessaire.",ar:"يلزم إجراء تصحيح تقني."},
  "bat.infeasible.v1":{fr:"Le dossier présente un blocage technique.",ar:"يواجه الملف عائقاً تقنياً."},
  "bat.action.required.v1":{fr:"Un BAT est à valider dans votre suivi sécurisé.",ar:"توجد معاينة تحتاج إلى موافقتكم في المتابعة الآمنة."},
  "bat.approved.v1":{fr:"Accord BAT enregistré. Fabrication non autorisée.",ar:"تم تسجيل الموافقة على المعاينة. التصنيع غير مسموح."},
  "bat.refused.v1":{fr:"Refus du BAT enregistré. Dossier à reprendre.",ar:"تم تسجيل رفض المعاينة. يجب مراجعة الملف."},
  "bat.expired.v1":{fr:"La validité du BAT a expiré.",ar:"انتهت صلاحية المعاينة."},
  "bat.superseded.v1":{fr:"Une version du BAT a été remplacée.",ar:"تم استبدال نسخة من المعاينة."},
  "payment.simulated.v1":{fr:"Paiement SIMULÉ enregistré. Aucun paiement ni reçu réel.",ar:"تم تسجيل دفع تجريبي. لا يوجد دفع أو إيصال حقيقي."},
};
type Recipient = Readonly<{recipientRef:string;role:Role;locale:Locale;active:boolean;bound:boolean;whatsappOptIn:boolean;smsAdmissible:boolean}>;
function recipient(v:unknown):Recipient|null{
  const r=record(v,["recipientRef","role","locale","active","bound","whatsappOptIn","smsAdmissible"]);
  if(!r||!uuid(r.recipientRef)||(r.role!=="client"&&r.role!=="workshop"&&r.role!=="admin")||
    (r.locale!=="fr"&&r.locale!=="ar")||typeof r.active!=="boolean"||typeof r.bound!=="boolean"||
    typeof r.whatsappOptIn!=="boolean"||typeof r.smsAdmissible!=="boolean")return null;
  return Object.freeze({recipientRef:r.recipientRef,role:r.role,locale:r.locale,active:r.active,bound:r.bound,whatsappOptIn:r.whatsappOptIn,smsAdmissible:r.smsAdmissible});
}
export type Intent = Readonly<{
  intentId:string;eventId:string;notificationKind:EventType;recipientRef:string;role:Role;
  locale:Locale;policyVersion:1;templateVersion:1;expiresAt:number;
  state:"PENDING"|"SUPPRESSED";channel:Channel|null;
  message:string|null;reason:"eligible"|"no_admissible_channel";
}>;
export type Routing = Readonly<{status:"planned";intents:readonly Intent[]}>|Readonly<{status:"denied";reason:"invalid"|"stale"|"ambiguous"}>;
const denied=(reason:"invalid"|"stale"|"ambiguous"):Routing=>Object.freeze({status:"denied",reason});
/** Facts must be supplied independently by the authenticated server, scoped to
 * this event, current aggregate and recipient binding. D1B/C must revalidate
 * them transactionally. This function cannot establish provenance or identity. */
export function routeEvent(input:unknown,trustedFacts:unknown,now:unknown):Routing{
  try{
    const n=normalizeEvent(input);
    if(n.status!=="valid"||!time(now))return denied("invalid");
    const e=n.event;
    const f=record(trustedFacts,["environment","eventId","aggregateId","aggregateVersion","current","invitation","recipients"]);
    if(!f||f.environment!=="LAB"||f.eventId!==e.eventId||f.aggregateId!==e.aggregateId||f.aggregateVersion!==e.aggregateVersion||typeof f.current!=="boolean")return denied("invalid");
    const occurred=Date.parse(e.occurredAt);
    let expiresAt=occurred+DAY;
    if(now<occurred||!time(expiresAt))return denied("invalid");
    if(!f.current||now>=expiresAt)return denied("stale");
    if(e.eventType==="bat.action.required.v1"){
      const a=record(f.invitation,["generationId","pending","feasible","linkValid","expiresAt"]);
      if(!a||a.generationId!==e.sourceId||typeof a.pending!=="boolean"||typeof a.feasible!=="boolean"||typeof a.linkValid!=="boolean"||!time(a.expiresAt))return denied("invalid");
      if(!a.pending||!a.feasible||!a.linkValid||a.expiresAt<=now)return denied("stale");
      expiresAt=Math.min(expiresAt,a.expiresAt);
    }else if(f.invitation!==null)return denied("invalid");
    const raw=list(f.recipients);
    if(!raw)return denied("invalid");
    const roles:readonly Role[]=policy[e.eventType].roles;
    const seen=new Set<string>(), candidates:Recipient[]=[];
    for(const v of raw){
      const r=recipient(v);
      if(!r)return denied("invalid");
      if(seen.has(r.recipientRef))return denied("ambiguous");
      seen.add(r.recipientRef);
      if(r.active&&r.bound&&roles.includes(r.role))candidates.push(r);
    }
    if(candidates.filter(r=>r.role==="client").length>1||candidates.filter(r=>r.role==="workshop").length>1)return denied("ambiguous");
    candidates.sort((a,b)=>a.recipientRef<b.recipientRef?-1:a.recipientRef>b.recipientRef?1:0);
    const intents=candidates.map((r):Intent=>{
      const channel:Channel|null=r.role!=="client"?"INTERNAL":r.whatsappOptIn?"WHATSAPP_FAKE":r.smsAdmissible?"SMS_FAKE":null;
      return Object.freeze({
        intentId:sha(["PANOKIT","J11","LAB","intent",e.eventId,e.eventType,r.recipientRef]),
        eventId:e.eventId,notificationKind:e.eventType,recipientRef:r.recipientRef,role:r.role,locale:r.locale,
        policyVersion:POLICY_VERSION,templateVersion:TEMPLATE_VERSION,expiresAt,state:channel?"PENDING":"SUPPRESSED",channel,
        message:channel?"[LAB] "+messages[e.eventType][r.locale]:null,reason:channel?"eligible":"no_admissible_channel",
      });
    });
    return Object.freeze({status:"planned",intents:Object.freeze(intents)});
  }catch{return denied("invalid");}
}
/** Local projection only: no event envelope, routing or recipient list.
 * Same intent always has the same alert identity, including UNKNOWN -> FAILED. */
export function localAttention(input:unknown):Readonly<{type:typeof ATTENTION_TYPE;environment:"LAB";alertId:string;intentId:string;reason:"FAILED_FINAL"|"DELIVERY_UNKNOWN";dispatchable:false}>|null{
  try{
    const r=record(input,["environment","intentId","state"]);
    if(!r||r.environment!=="LAB"||!hex(r.intentId)||(r.state!=="FAILED_FINAL"&&r.state!=="DELIVERY_UNKNOWN"))return null;
    return Object.freeze({type:ATTENTION_TYPE,environment:"LAB",alertId:sha(["PANOKIT","J11","LAB","attention",r.intentId]),intentId:r.intentId,reason:r.state,dispatchable:false});
  }catch{return null;}
}
