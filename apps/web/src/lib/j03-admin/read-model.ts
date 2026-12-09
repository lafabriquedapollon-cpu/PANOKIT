/** Isolated D1-D LAB read client. No HTTP, no real authority, no writes. */
export type State='draft'|'submitted'|'approved'|'rejected'|'withdrawn';
export type Section='summary'|'technical'|'commercial'|'evidence';
export type Summary={formatId:string;sequence:number;revision:number;state:State;orderable:false};
export type HistoryRow=Omit<Summary,'formatId'|'orderable'>;
export type Page<T>={items:readonly T[];nextCursor:string|null};
export type Reason='denied'|'invalid'|'missing'|'unavailable'|'conflict';
export type Result<T>={ok:true;value:T}|{ok:false;reason:Reason};
export type Field={key:string;value:string};
export type Detail={summary:Summary;section:Section;fields:readonly Field[]};
export interface LabReadPort {
  list(input:{limit:number;cursor:string|null;query:string;state:State|null}):Promise<unknown>;
  detail(formatId:string,section:Section):Promise<unknown>;
  history(formatId:string,input:{limit:number;cursor:string|null}):Promise<unknown>;
}
const states:readonly State[]=['draft','submitted','approved','rejected','withdrawn'];
const reasons:readonly Reason[]=['denied','invalid','missing','unavailable','conflict'];
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x)&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const exact=(x:unknown,k:readonly string[]):x is Record<string,unknown>=>obj(x)&&Reflect.ownKeys(x).length===k.length&&k.every(key=>{const d=Object.getOwnPropertyDescriptor(x,key);return !!d&&'value' in d&&d.enumerable;});
const bounded=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&!Object.is(x,-0);
const id=(x:unknown):x is string=>typeof x==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(x);
export const validQuery=(x:string)=>/^[a-z0-9-]{0,64}$/.test(x);
const state=(x:unknown):x is State=>typeof x==='string'&&states.includes(x as State);
const bad=():never=>{throw Error('invalid projection');};
export function parseSummary(x:unknown):Summary {
 if(!exact(x,['formatId','sequence','revision','state','orderable'])||!id(x.formatId)||!bounded(x.sequence)||!bounded(x.revision)||!state(x.state)||x.orderable!==false)return bad();
 return {formatId:x.formatId,sequence:x.sequence,revision:x.revision,state:x.state,orderable:false};
}
function historyRow(x:unknown):HistoryRow {if(!exact(x,['sequence','revision','state'])||!bounded(x.sequence)||!bounded(x.revision)||!state(x.state))return bad();return {sequence:x.sequence,revision:x.revision,state:x.state};}
export function parsePage<T>(x:unknown,parse:(v:unknown)=>T):Page<T>{
 if(!exact(x,['items','nextCursor'])||!Array.isArray(x.items)||x.items.length>50||Object.keys(x.items).length!==x.items.length||!(x.nextCursor===null||(typeof x.nextCursor==='string'&&/^[1-9][0-9]{0,4}\.[a-f0-9]{64}$/.test(x.nextCursor))))return bad();
 const items=Array.from(x.items,parse);if(x.nextCursor!==null&&items.length===0)return bad();return {items,nextCursor:x.nextCursor};
}
export function parseList(x:unknown):Page<Summary>{const p=parsePage(x,parseSummary);if(new Set(p.items.map(v=>v.formatId)).size!==p.items.length)return bad();return p;}
export function parseHistory(x:unknown):Page<HistoryRow>{const p=parsePage(x,historyRow);if(new Set(p.items.map(v=>v.sequence)).size!==p.items.length)return bad();return p;}
export function parseResult<T>(x:unknown,parse:(v:unknown)=>T):Result<T>{
 try{if(exact(x,['ok','value'])&&x.ok===true)return {ok:true,value:parse(x.value)};
 if(exact(x,['ok','reason'])&&x.ok===false&&typeof x.reason==='string'&&reasons.includes(x.reason as Reason))return {ok:false,reason:x.reason as Reason};}catch{/* fail closed */}return {ok:false,reason:'unavailable'};
}
const schemas={legacy:['widthMm','heightMm','depthMm','labelFr','labelAr'],manufacturer:['reference','documentVersion','documentDate'],dimensions:['widthToleranceMm','heightToleranceMm','depthToleranceMm','massG'],electrical:['lighting','supply','ratedVoltageMv','ratedPowerMw','use'],mounting:['method','allowedSupports','installationInstructions','installerResponsibility'],artwork:['usableWidthMm','usableHeightMm','frArRules','logoRules'],packaging:['widthMm','heightMm','depthMm','grossMassG','transportConstraints'],quality:['inspection','acceptanceCriteria','afterSalesLimits'],commercial:['currency','factoryCostMinor','leadMinDays','leadMaxDays','conditions'],bom:['id','partRef','material','finish','quantity','unit']} as const;
function subset(x:unknown,keys:readonly string[]):Record<string,unknown>{if(!obj(x)||!Reflect.ownKeys(x).every(k=>typeof k==='string'&&keys.includes(k)&&Object.getOwnPropertyDescriptor(x,k)?.get===undefined&&Object.getOwnPropertyDescriptor(x,k)?.set===undefined))return bad();return x;}
function fields(x:unknown,keys:readonly string[],prefix:string,out:Field[]){const o=subset(x,keys);for(const k of keys){if(!Object.hasOwn(o,k))continue;const v=o[k];if(!(bounded(v)||(typeof v==='string'&&v.length<=500&&!/[\p{Cc}\p{Cf}]/u.test(v))))return bad();out.push({key:prefix+k,value:String(v)});}}
export function parseDetail(x:unknown,expected:Summary,section:Section):Detail {
 if(!exact(x,['summary','section','data'])||x.section!==section)return bad();const summary=parseSummary(x.summary);
 if(summary.formatId!==expected.formatId||summary.sequence!==expected.sequence||summary.revision!==expected.revision||summary.state!==expected.state)return bad();
 const out:Field[]=[];
 if(section==='summary'){if(!exact(x.data,[]))return bad();}
 else if(section==='commercial'){fields(x.data,schemas.commercial,'commercial.',out);}
 else if(section==='technical'){
  if(!exact(x.data,['legacy','manufacturer','details']))return bad();fields(x.data.legacy,schemas.legacy,'legacy.',out);fields(x.data.manufacturer,schemas.manufacturer,'manufacturer.',out);
  const groups=['dimensions','bom','electrical','mounting','artwork','packaging','quality'] as const;const d=subset(x.data.details,groups);
  for(const g of groups){if(!Object.hasOwn(d,g))continue;if(g==='bom'){const b=d.bom;if(!Array.isArray(b)||b.length>256||Object.keys(b).length!==b.length)return bad();Array.from(b,(row,i)=>fields(row,schemas.bom,`bom.${i+1}.`,out));}else fields(d[g],schemas[g],g+'.',out);}
 }else{
  if(!exact(x.data,['evidence','legacyDigest','digest'])||!Array.isArray(x.data.evidence)||x.data.evidence.length>8||Object.keys(x.data.evidence).length!==x.data.evidence.length)return bad();
  const hash=(v:unknown)=>v===null||(typeof v==='string'&&/^[a-f0-9]{64}$/.test(v));if(!hash(x.data.legacyDigest)||!hash(x.data.digest))return bad();
  Array.from(x.data.evidence,(v,i)=>{const e=subset(v,['kind','privateRef','sha256']);if(typeof e.kind!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(e.kind)||typeof e.privateRef!=='string'||e.privateRef.length>500||typeof e.sha256!=='string'||!/^[a-f0-9]{64}$/.test(e.sha256))return bad();out.push({key:`evidence.${i+1}.kind`,value:e.kind});});
  // Omit object references and digests from display; no downloads or proof assertion.
 }
 return {summary,section,fields:out};
}
/** Only latest read may update UI. Not a distributed security boundary. */
export class LatestRead {#version=0; cancel(){this.#version++;} async run<T>(op:()=>Promise<unknown>,parse:(v:unknown)=>T,apply:(r:Result<T>)=>void){const v=++this.#version;let r:Result<T>;try{r=parseResult(await op(),parse);}catch{r={ok:false,reason:'unavailable'};}if(v===this.#version)apply(r);}}
