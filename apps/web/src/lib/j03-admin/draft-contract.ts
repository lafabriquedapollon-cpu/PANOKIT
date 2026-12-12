/** LAB draft transport contract; no identity, permissions or proof issuer in the browser. */
import {parseSummary,type Summary} from './read-model';
export const groups={
 legacy:{widthMm:'n',heightMm:'n',depthMm:'n',labelFr:'s',labelAr:'s'},
 manufacturer:{reference:'s',documentVersion:'s',documentDate:'s'},
 dimensions:{widthToleranceMm:'n',heightToleranceMm:'n',depthToleranceMm:'n',massG:'n'},
 electrical:{lighting:'s',supply:'s',ratedVoltageMv:'n',ratedPowerMw:'n',use:'s'},
 mounting:{method:'s',allowedSupports:'s',installationInstructions:'s',installerResponsibility:'s'},
 artwork:{usableWidthMm:'n',usableHeightMm:'n',frArRules:'s',logoRules:'s'},
 packaging:{widthMm:'n',heightMm:'n',depthMm:'n',grossMassG:'n',transportConstraints:'s'},
 commercial:{currency:'s',factoryCostMinor:'n',leadMinDays:'n',leadMaxDays:'n',conditions:'s'},
 quality:{inspection:'s',acceptanceCriteria:'s',afterSalesLimits:'s'}
} as const;
export const bomShape={id:'s',partRef:'s',material:'s',finish:'s',quantity:'n',unit:'s'} as const;
export const kinds=['dimensions','bom','electrical','mounting','artwork','packaging','commercial','quality'] as const;
export type Values=Record<string,string>;
export type DraftInput={fields:Values;rows:Values[];evidence:string[]};
export type DraftSnapshot={formatId:string;sequence:number;revision:number;draft:DraftInput};
export type DraftReason='denied'|'invalid'|'conflict'|'unavailable';
export type DraftResult<T>={ok:true;value:T}|{ok:false;reason:DraftReason};
export type DraftSaveCommand={formatId:string;expectedSequence:number;commandId:string;draft:DraftInput};
export interface LabDraftPort{
 open(id:string):Promise<unknown>;
 save(input:DraftSaveCommand):Promise<unknown>;
}
export const validId=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(v);
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
const exact=(v:unknown,k:string[]):v is Record<string,unknown>=>object(v)&&Reflect.ownKeys(v).length===k.length&&k.every(x=>{const d=Object.getOwnPropertyDescriptor(v,x);return !!d&&'value'in d&&d.enumerable;});
const fail=():never=>{throw Error('invalid draft');};
const shape:Record<string,string>=Object.fromEntries(Object.entries(groups).flatMap(([g,f])=>Object.entries(f).map(([k,t])=>[g+'.'+k,t])));
function value(v:unknown,t:string):string{
 if(typeof v!=='string'||v.length>500||v.trim()!==v||/[\p{Cc}\p{Cf}]/u.test(v))return fail();
 if(t==='n'&&(!/^(0|[1-9][0-9]*)$/.test(v)||!Number.isSafeInteger(Number(v))))return fail();
 if(!v.length)return fail();return v;
}
function fields(v:unknown,s:Record<string,string>):Values{
 if(!object(v))return fail();const out:Values={};
 for(const k of Reflect.ownKeys(v)){if(typeof k!=='string'||!Object.hasOwn(s,k))return fail();const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!('value'in d)||!d.enumerable)return fail();out[k]=value(d.value,s[k]);}
 return out;
}
export function validateDraft(v:unknown):DraftInput{
 if(!exact(v,['fields','rows','evidence'])||!Array.isArray(v.rows)||v.rows.length>256||!Array.isArray(v.evidence)||v.evidence.length>8||Object.keys(v.rows).length!==v.rows.length||Object.keys(v.evidence).length!==v.evidence.length)return fail();
 const rows=Array.from(v.rows,r=>fields(r,bomShape));
 const evidence=Array.from(v.evidence,k=>{if(typeof k!=='string'||!(kinds as readonly string[]).includes(k))return fail();return k;});
 if(new Set(evidence).size!==evidence.length)return fail();
 return {fields:fields(v.fields,shape),rows,evidence};
}
/** Shared descriptive request validation only: never establishes identity or permission. */
export function parseDraftSaveCommand(v:unknown):DraftSaveCommand{
 if(!exact(v,['formatId','expectedSequence','commandId','draft'])||!validId(v.formatId)||typeof v.expectedSequence!=='number'||!Number.isSafeInteger(v.expectedSequence)||Object.is(v.expectedSequence,-0)||v.expectedSequence<0||v.expectedSequence>=4096||typeof v.commandId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v.commandId))return fail();
 return {formatId:v.formatId,expectedSequence:v.expectedSequence,commandId:v.commandId,draft:validateDraft(v.draft)};
}
export const emptyDraft=():DraftInput=>({fields:{},rows:[],evidence:[]});
export function parseSnapshot(v:unknown,id:string):DraftSnapshot{
 if(!exact(v,['formatId','sequence','revision','draft'])||v.formatId!==id||!validId(v.formatId)||typeof v.sequence!=='number'||!Number.isSafeInteger(v.sequence)||v.sequence<0||v.sequence>4096||typeof v.revision!=='number'||!Number.isSafeInteger(v.revision)||v.revision<0||v.revision>1024||v.revision>v.sequence||(v.sequence===0)!==(v.revision===0))return fail();
 const draft=validateDraft(v.draft);if(v.sequence===0&&(Object.keys(draft.fields).length||draft.rows.length||draft.evidence.length))return fail();
 return {formatId:v.formatId,sequence:v.sequence,revision:v.revision,draft};
}
export function parseDraftResult<T>(v:unknown,p:(v:unknown)=>T):DraftResult<T>{
 try{if(exact(v,['ok','value'])&&v.ok===true)return {ok:true,value:p(v.value)};if(exact(v,['ok','reason'])&&v.ok===false&&typeof v.reason==='string'&&['denied','invalid','conflict','unavailable'].includes(v.reason))return {ok:false,reason:v.reason as DraftReason};}catch{/* refuse malformed result */}return {ok:false,reason:'unavailable'};
}
export function parseReceipt(v:unknown,id:string,sequence:number,revision:number):Summary{
 const r=parseSummary(v);if(r.formatId!==id||r.sequence!==sequence+1||r.revision!==revision+1||r.state!=='draft')return fail();return r;
}
export function toModelDraft(input:DraftInput,evidence:(k:string)=>unknown){
 const v=validateDraft(input);const legacy:Record<string,unknown>={},manufacturer:Record<string,unknown>={},details:Record<string,unknown>={};
 for(const [path,raw] of Object.entries(v.fields)){const [g,k]=path.split('.');const target=g==='legacy'?legacy:g==='manufacturer'?manufacturer:(details[g]??={}) as Record<string,unknown>;target[k]=shape[path]==='n'?Number(raw):raw;}
 if(v.rows.length)details.bom=v.rows.map(r=>Object.fromEntries(Object.entries(r).map(([k,x])=>[k,k==='quantity'?Number(x):x])));
 if(v.evidence.length)legacy.evidence=v.evidence.map(evidence);
 return {legacy,manufacturer,details};
}

/** LOT2-C: descriptive import only. No revision, evidence, authority or save. */
export type DraftImport=Pick<DraftInput,'fields'|'rows'>;
export function parseDraftImport(v:unknown,expectedFormatId:string):DraftImport{
 if(!validId(expectedFormatId)||!exact(v,['formatId','fields','rows'])||v.formatId!==expectedFormatId)return fail();
 const clean=validateDraft({fields:v.fields,rows:v.rows,evidence:[]});
 return {fields:clean.fields,rows:clean.rows};
}
/** Bound file content before parsing; imported data never carries a proof or authority. */
export function parseDraftImportText(text:unknown,expectedFormatId:string):DraftInput{
 const limit=3*1024*1024;
 if(typeof text!=='string'||text.length>limit||new TextEncoder().encode(text).byteLength>limit)return fail();
 try{return {...parseDraftImport(JSON.parse(text),expectedFormatId),evidence:[]};}catch{return fail();}
}
/** Inventory omissions, not required-field rules or industrial eligibility. */
export function describeDraftOmissions(input:unknown){
 const clean=validateDraft(input);
 return {
  fields:Object.keys(shape).filter(k=>!Object.hasOwn(clean.fields,k)),
  bomEmpty:clean.rows.length===0,
  bomRows:clean.rows.map((row,index)=>({index,fields:Object.keys(bomShape).filter(k=>!Object.hasOwn(row,k))})),
 };
}

/** Confirm the exact revision by a fresh authorized read, never by the receipt alone. */
export async function saveAndReopenDraft(port:LabDraftPort,snapshot:DraftSnapshot,commandId:string,input:unknown):Promise<DraftResult<DraftSnapshot>>{
 let previous:DraftSnapshot,clean:DraftInput,command:DraftSaveCommand;
 try{
  previous=parseSnapshot(snapshot,snapshot.formatId);
  if(previous.revision>=1024)return {ok:false,reason:'invalid'};
  command=parseDraftSaveCommand({formatId:previous.formatId,expectedSequence:previous.sequence,commandId,draft:input});
  clean=validateDraft(command.draft);
 }catch{return {ok:false,reason:'invalid'};}
 const equalValues=(a:Values,b:Values)=>Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&a[k]===b[k]);
 const equalDraft=(a:DraftInput,b:DraftInput)=>equalValues(a.fields,b.fields)&&a.rows.length===b.rows.length&&a.rows.every((row,i)=>equalValues(row,b.rows[i]))&&a.evidence.length===b.evidence.length&&a.evidence.every(k=>b.evidence.includes(k));
 try{
  const {formatId,sequence,revision}=previous;
  // Do not let a port mutate the reference used for verifying its reply.
  const receipt=parseDraftResult(await port.save(command),v=>parseReceipt(v,formatId,sequence,revision));
  if(!receipt.ok)return receipt;
  const read=parseDraftResult(await port.open(formatId),v=>parseSnapshot(v,formatId));
  if(!read.ok)return {ok:false,reason:read.reason==='denied'||read.reason==='conflict'?read.reason:'unavailable'};
  if(read.value.sequence>receipt.value.sequence)return {ok:false,reason:'conflict'};
  if(read.value.sequence!==receipt.value.sequence||read.value.revision!==receipt.value.revision||!equalDraft(read.value.draft,clean))return {ok:false,reason:'unavailable'};
  return read;
 }catch{return {ok:false,reason:'unavailable'};}
}

/** Bridge the existing editor DTO to the existing server command envelope.
 * Descriptive drafts only: evidence kinds are not server-verified references.
 * The caller supplies an authorized transport; this does not install one. */
export interface DraftCommandTransport {
 open(formatId:string):Promise<unknown>;
 execute(raw:string):Promise<unknown>;
}
export function createDescriptiveDraftPort(transport:DraftCommandTransport):LabDraftPort{
 return {
  open:id=>transport.open(id),
  async save(input):Promise<DraftResult<Summary>>{
   let raw:string;
   try{
    const c=parseDraftSaveCommand(input);
    if(c.draft.evidence.length!==0)return {ok:false,reason:'unavailable'};
    const draft=toModelDraft(c.draft,fail);
    const encoder=new TextEncoder();
    if(encoder.encode(JSON.stringify(draft)).byteLength>262144)return {ok:false,reason:'invalid'};
    raw=JSON.stringify({commandId:c.commandId,formatId:c.formatId,expectedSequence:c.expectedSequence,action:'edit',draft});
    if(encoder.encode(raw).byteLength>300000)return {ok:false,reason:'invalid'};
   }catch{return {ok:false,reason:'invalid'};}
   try{
    const r=await transport.execute(raw);
    if(exact(r,['ok','receipt','replayed'])&&r.ok===true&&typeof r.replayed==='boolean')return {ok:true,value:parseSummary(r.receipt)};
    return parseDraftResult(r,()=>fail());
   }catch{return {ok:false,reason:'unavailable'};}
  },
 };
}
