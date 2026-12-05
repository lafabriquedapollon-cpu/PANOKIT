import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import type {View,State} from './industrial-management';
export type ReadCapability='list'|'summary'|'technical'|'commercial'|'evidence'|'history';
/** Trusted synchronous port; never populated from a request body. */
export type ReadAuthority={authorizeRead(credential:unknown,capability:ReadCapability,formatId:string|null):unknown};
export type ReadResult<T>=Readonly<{ok:true;value:T}|{ok:false;reason:'denied'|'invalid'|'missing'|'unavailable'|'conflict'}>;
export type Summary=Readonly<{formatId:string;sequence:number;revision:number;state:State;orderable:false}>;
export type HistoryRow=Readonly<{sequence:number;revision:number;state:State}>;
export type Page<T>=Readonly<{items:readonly T[];nextCursor:string|null}>;
export type ReadSection=Exclude<ReadCapability,'list'|'history'>;
export type Detail=Readonly<{summary:Summary;section:ReadSection;data:Readonly<Record<string,unknown>>}>;
export const readError=(reason:Extract<ReadResult<never>,{ok:false}>['reason']):ReadResult<never>=>Object.freeze({ok:false,reason});
export const readOk=<T>(value:T):ReadResult<T>=>Object.freeze({ok:true,value});
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
function exact(v:unknown,keys:readonly string[]):v is Record<string,unknown>{return obj(v)&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&'value'in d&&d.enumerable;});}
export const formatIdOk=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(v);
export function grant(port:ReadAuthority,c:unknown,cap:ReadCapability,id:string|null):string|null {
 const v=port.authorizeRead(c,cap,id);return exact(v,['actorId','capability','formatId'])&&typeof v.actorId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v.actorId)&&v.capability===cap&&v.formatId===id?v.actorId:null;
}
export function listGrant(port:ReadAuthority,c:unknown):Readonly<{actorId:string;formatIds:readonly string[]}>|null {
 const v=port.authorizeRead(c,'list',null);
 if(!exact(v,['actorId','capability','formatId','formatIds'])||typeof v.actorId!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(v.actorId)||v.capability!=='list'||v.formatId!==null||!Array.isArray(v.formatIds)||v.formatIds.length>256||Reflect.ownKeys(v.formatIds).length!==v.formatIds.length+1)return null;
 const ids:string[]=[];for(let i=0;i<v.formatIds.length;i++){const d=Object.getOwnPropertyDescriptor(v.formatIds,String(i));if(!d||!('value'in d)||!d.enumerable||!formatIdOk(d.value)||ids.includes(d.value))return null;ids.push(d.value);}
 return Object.freeze({actorId:v.actorId,formatIds:Object.freeze(ids.sort())});
}
export const summary=(v:View):Summary=>Object.freeze({formatId:v.formatId,sequence:v.sequence,revision:v.revision,state:v.state,orderable:false});
// Source is the E2 bounded, immutable partial-draft parser output; explicit section allowlists.
function pick(v:unknown,keys:readonly string[]):Readonly<Record<string,unknown>>{const out:Record<string,unknown>={};if(obj(v))for(const k of keys)if(Object.hasOwn(v,k))out[k]=v[k];return Object.freeze(out);}
export function project(v:View,section:ReadSection):Detail{
 const legacy=obj(v.draft.legacy)?v.draft.legacy:{},details=obj(v.draft.details)?v.draft.details:{};
 let data:Readonly<Record<string,unknown>>=Object.freeze({});
 if(section==='technical') data=Object.freeze({legacy:pick(legacy,['widthMm','heightMm','depthMm','labelFr','labelAr']),manufacturer:pick(v.draft.manufacturer,['reference','documentVersion','documentDate']),details:pick(details,['dimensions','bom','electrical','mounting','artwork','packaging','quality'])});
 if(section==='commercial')data=pick(details.commercial,['currency','factoryCostMinor','leadMinDays','leadMaxDays','conditions']);
 if(section==='evidence')data=Object.freeze({evidence:Array.isArray(legacy.evidence)?Object.freeze(legacy.evidence.map(e=>pick(e,['kind','privateRef','sha256']))):Object.freeze([]),legacyDigest:v.legacyDigest,digest:v.digest});
 return Object.freeze({summary:summary(v),section,data});
}
const states=['draft','submitted','approved','rejected','withdrawn'];
export type ListInput=Readonly<{limit:number;cursor:string|null;query:string;state:State|null}>;
export type PageInput=Readonly<{limit:number;cursor:string|null}>;
function pageInput(v:unknown):boolean{return obj(v)&&typeof v.limit==='number'&&Number.isSafeInteger(v.limit)&&v.limit>=1&&v.limit<=50&&(v.cursor===null||(typeof v.cursor==='string'&&/^[1-9][0-9]{0,4}\.[a-f0-9]{64}$/.test(v.cursor)));}
export function parseList(v:unknown):ListInput|null {if(!exact(v,['limit','cursor','query','state'])||!pageInput(v)||typeof v.query!=='string'||!/^([a-z0-9-]{0,64})$/.test(v.query)||!(v.state===null||(typeof v.state==='string'&&states.includes(v.state))))return null;return v as ListInput;}
export function parsePage(v:unknown):PageInput|null{return exact(v,['limit','cursor'])&&pageInput(v)?v as PageInput:null;}
/** Instance-local cursor bound to actor, operation, filter, page size and visible projection only.
 * No global generation counter: hidden rows cannot invalidate a visible cursor. No distributed/restart guarantee. */
export class ReadPager {
 #key=randomBytes(32);
 page<T>(rows:readonly T[],input:PageInput,context:readonly unknown[]):ReadResult<Page<T>>{
  const snapshot=createHash('sha256').update(JSON.stringify([context,input.limit,rows])).digest('hex');
  const mac=(offset:number)=>createHmac('sha256',this.#key).update(JSON.stringify(['J03-D1A',snapshot,offset])).digest('hex');
  let offset=0;
  if(input.cursor!==null){const [n,tag]=input.cursor.split('.');offset=Number(n);if(offset>=rows.length||!timingSafeEqual(Buffer.from(tag,'hex'),Buffer.from(mac(offset),'hex')))return readError('conflict');}
  const end=Math.min(offset+input.limit,rows.length);return readOk(Object.freeze({items:Object.freeze(rows.slice(offset,end)),nextCursor:end<rows.length?`${end}.${mac(end)}`:null}));
 }
}
