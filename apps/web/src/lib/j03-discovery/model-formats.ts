/** LOT2-A02: pure TEST_ONLY descriptive model/format and option contract.
 * No admission, pricing, publication, I/O, mutation or real authority.
 */
import {validateTaxonomy, type Taxonomy} from './taxonomy';

export const commonKeys = ['electrical.lighting','electrical.use','mounting.method','mounting.allowedSupports'] as const;
export const formatKeys = ['legacy.widthMm','legacy.heightMm','legacy.depthMm','dimensions.massG','artwork.usableWidthMm','artwork.usableHeightMm','packaging.widthMm','packaging.heightMm','packaging.depthMm','packaging.grossMassG','commercial.leadMinDays','commercial.leadMaxDays','bomRef','studioConstraintRef','tariffRef','factoryCostRef'] as const;
export type CommonKey = typeof commonKeys[number];
export type FormatKey = typeof formatKeys[number];
export type Datum<T> = {state:'missing'} | {state:'not-applicable';reason:string} | {state:'described';value:T};
export type CommonChoice = {source:'model'} | {source:'format';datum:Datum<string>};
export type Compatibility = 'included'|'optional'|'unavailable'|'missing';
export type OptionChoice = {source:'model'} | {source:'format';status:Compatibility};
/** Legacy records without state remain active; explicit archived is terminal in the LAB session. */
export type Option = {id:string;nameFr:string;nameAr:string;state?:'active'|'archived'};
export type Sheet = {modelId:string;common:Record<CommonKey,Datum<string>>;options:{optionId:string;status:Compatibility}[]};
export type Format = {id:string;modelId:string;nameFr:string;nameAr:string;order:number;state:'draft'|'archived';common:Record<CommonKey,CommonChoice>;specific:Record<FormatKey,Datum<number|string>>;options:{optionId:string;choice:OptionChoice}[]};
export const refKinds = ['bomRef','studioConstraintRef','tariffRef','factoryCostRef'] as const;
export type RefKind = typeof refKinds[number];
export type LabReference = {id:string;kind:RefKind};
export type LabCatalogue = {scope:'TEST_ONLY';sheets:Sheet[];formats:Format[];options:Option[];references:LabReference[]};
const fail = (reason:string):never=>{throw new Error(`A02: ${reason}`);};
function record(v:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.getPrototypeOf(v)!==Object.prototype||Reflect.ownKeys(v).length!==keys.length||!keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&'value'in d&&d.enumerable;}))return fail('record shape');
 return v as Record<string,unknown>;
}
function tag(v:unknown,k:string):unknown{if(!v||typeof v!=='object')return fail('tag');const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!('value'in d)||!d.enumerable)return fail('tag');return d.value;}
function id(v:unknown):string{if(typeof v!=='string'||!/^[a-z0-9][a-z0-9-]{0,63}$/.test(v)||['constructor','prototype'].includes(v))return fail('id');return v;}
function labId(v:unknown):string{const x=id(v);if(!x.startsWith('test-')||x.length<6)return fail('synthetic id required');return x;}
function plain(v:unknown,max=160):string{if(typeof v!=='string'||!v.length||v.length>max||v.trim()!==v||/[\p{Cc}\p{Cf}<>]/u.test(v))return fail('text');return v;}
function integer(v:unknown):number{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0||Object.is(v,-0))return fail('integer');return v;}
function datum<T>(v:unknown,parse:(x:unknown)=>T):Datum<T>{const state=tag(v,'state');if(state==='missing'){record(v,['state']);return {state};}if(state==='not-applicable'){const r=record(v,['state','reason']);return {state,reason:plain(r.reason,500)};}if(state==='described'){const r=record(v,['state','value']);return {state,value:parse(r.value)};}return fail('datum state');}
function mapKeys<K extends string,T>(v:unknown,keys:readonly K[],parse:(v:unknown,k:K)=>T):Record<K,T>{const r=record(v,keys);return Object.fromEntries(keys.map(k=>[k,parse(r[k],k)])) as Record<K,T>;}
function list<T>(v:unknown,parse:(x:unknown)=>T,max=1000):T[]{if(!Array.isArray(v)||v.length>max||Reflect.ownKeys(v).length!==v.length+1)return fail('collection');const out:T[]=[];for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!('value'in d)||!d.enumerable)return fail('array entry');out.push(parse(d.value));}return out;}
function unique<T>(xs:T[],key:(x:T)=>string):T[]{if(new Set(xs.map(key)).size!==xs.length)return fail('duplicate');return xs;}
function status(x:unknown):Compatibility{if(x==='included'||x==='optional'||x==='unavailable'||x==='missing')return x;return fail('compatibility');}
function commonChoice(v:unknown):CommonChoice{const source=tag(v,'source');if(source==='model'){record(v,['source']);return {source};}if(source==='format'){const r=record(v,['source','datum']);return {source,datum:datum(r.datum,x=>plain(x,500))};}return fail('explicit common source');}
function optionChoice(v:unknown):OptionChoice{const source=tag(v,'source');if(source==='model'){record(v,['source']);return {source};}if(source==='format'){const r=record(v,['source','status']);return {source,status:status(r.status)};}return fail('explicit option source');}
function parseOption(v:unknown):Option{
 const explicit=!!v&&typeof v==='object'&&Object.hasOwn(v,'state');
 const r=record(v,explicit?['id','nameFr','nameAr','state']:['id','nameFr','nameAr']);
 const base={id:labId(r.id),nameFr:plain(r.nameFr),nameAr:plain(r.nameAr)};
 if(!explicit)return base;
 if(r.state!=='active'&&r.state!=='archived')return fail('option state');
 return {...base,state:r.state};
}
function parseSheet(v:unknown):Sheet{const r=record(v,['modelId','common','options']);return {modelId:id(r.modelId),common:mapKeys(r.common,commonKeys,x=>datum(x,y=>plain(y,500))),options:unique(list(r.options,x=>{const p=record(x,['optionId','status']);return {optionId:labId(p.optionId),status:status(p.status)};}),x=>x.optionId)};}
function parseFormat(v:unknown):Format{const r=record(v,['id','modelId','nameFr','nameAr','order','state','common','specific','options']);if(r.state!=='draft'&&r.state!=='archived')return fail('format not a LAB draft/archive');return {id:labId(r.id),modelId:id(r.modelId),nameFr:plain(r.nameFr),nameAr:plain(r.nameAr),order:integer(r.order),state:r.state,common:mapKeys(r.common,commonKeys,commonChoice),specific:mapKeys(r.specific,formatKeys,(x,k)=>datum<number|string>(x,k.endsWith('Ref')?labId:integer)),options:unique(list(r.options,x=>{const p=record(x,['optionId','choice']);return {optionId:labId(p.optionId),choice:optionChoice(p.choice)};}),x=>x.optionId)};}
function requireComplete(ids:string[],expected:Set<string>){if(ids.length!==expected.size||ids.some(x=>!expected.has(x)))return fail('missing or unknown option; declare missing explicitly');}
function value(d:Datum<number|string>):number|undefined{return d.state==='described'&&typeof d.value==='number'?d.value:undefined;}
function relations(f:Format){const s=f.specific;for(const [a,b] of [['artwork.usableWidthMm','legacy.widthMm'],['artwork.usableHeightMm','legacy.heightMm'],['dimensions.massG','packaging.grossMassG'],['commercial.leadMinDays','commercial.leadMaxDays']] as const){const x=value(s[a]),y=value(s[b]);if(x!==undefined&&y!==undefined&&x>y)return fail('inconsistent descriptive values');}for(const k of ['legacy.widthMm','legacy.heightMm','legacy.depthMm','artwork.usableWidthMm','artwork.usableHeightMm','packaging.widthMm','packaging.heightMm','packaging.depthMm'] as const){if(value(s[k])===0)return fail('zero dimension');}}
/** Only a descriptive candidate, not an admission validator. */
export function validateLabCatalogue(taxonomy:unknown,input:unknown):LabCatalogue{
 const tax:Taxonomy=validateTaxonomy(taxonomy), r=record(input,['scope','sheets','formats','options','references']);if(r.scope!=='TEST_ONLY')return fail('scope');
 const options=unique(list(r.options,parseOption),x=>x.id), sheets=unique(list(r.sheets,parseSheet),x=>x.modelId),formats=unique(list(r.formats,parseFormat),x=>x.id);
 const references=unique(list(r.references,x=>{const p=record(x,['id','kind']);if(typeof p.kind!=='string'||!(refKinds as readonly string[]).includes(p.kind))return fail('reference kind');return {id:labId(p.id),kind:p.kind as RefKind};}),x=>x.id);
 const modelIds=new Set(tax.models.map(x=>x.id)),sheetIds=new Set(sheets.map(x=>x.modelId)),optionIds=new Set(options.map(x=>x.id));
 for(const s of sheets){if(!modelIds.has(s.modelId))return fail('orphan sheet');requireComplete(s.options.map(x=>x.optionId),optionIds);}
 for(const f of formats){if(!sheetIds.has(f.modelId))return fail('orphan format');requireComplete(f.options.map(x=>x.optionId),optionIds);relations(f);for(const k of refKinds){const d=f.specific[k];if(d.state==='described'&&!references.some(x=>x.id===d.value&&x.kind===k))return fail('unknown or wrong-kind reference');}}
 return {scope:'TEST_ONLY',sheets,formats,options,references};
}
/** Returns only local admin-demo data, never a public projection. */
export function resolveLabFormat(taxonomy:unknown,input:unknown,modelId:string,formatId:string){
 const data=validateLabCatalogue(taxonomy,input);const f=data.formats.find(x=>x.id===formatId&&x.modelId===modelId),s=data.sheets.find(x=>x.modelId===modelId);if(!f||!s)return fail('unknown model/format pair');
 const common=Object.fromEntries(commonKeys.map(k=>{const c=f.common[k];return [k,{source:c.source,datum:c.source==='model'?s.common[k]:c.datum}];}));
 const options=[...f.options].sort((a,b)=>a.optionId<b.optionId?-1:a.optionId>b.optionId?1:0).map(x=>{const d=s.options.find(y=>y.optionId===x.optionId),definition=data.options.find(y=>y.id===x.optionId);if(!d||!definition)return fail('unknown option');return {optionId:x.optionId,source:x.choice.source,status:x.choice.source==='model'?d.status:x.choice.status,...(definition.state==='archived'?{optionState:'archived' as const}:{})};});
 return {scope:'TEST_ONLY' as const,modelId,formatId,state:f.state,orderable:false as const,common,specific:f.specific,options};
}
/** Descriptive option selection only. Included options are fixed; missing/unavailable reject. No price or order. */
export function describeLabSelection(taxonomy:unknown,input:unknown,modelId:string,formatId:string,selected:unknown){
 const resolved=resolveLabFormat(taxonomy,input,modelId,formatId);if(resolved.state!=='draft'||validateTaxonomy(taxonomy).models.find(x=>x.id===modelId)?.state==='archived')return fail('archived format/model');const ids=unique(list(selected,labId),x=>x);
 if(resolved.options.some(o=>o.optionState==='archived'&&o.status==='included'))return fail('archived included option blocks selection');
 for(const x of ids){const o=resolved.options.find(y=>y.optionId===x);if(!o||o.optionState==='archived'||o.status!=='optional')return fail('option not selectable');}
 return {scope:'TEST_ONLY' as const,modelId,formatId,orderable:false as const,optionIds:resolved.options.filter(x=>x.optionState!=='archived'&&(x.status==='included'||ids.includes(x.optionId))).map(x=>x.optionId)};
}
/** Stable order, explicit model pair. Archived data remains inspectable only by exact resolution. */
export function listLabFormats(taxonomy:unknown,input:unknown,modelId:string){const t=validateTaxonomy(taxonomy);if(!t.models.some(x=>x.id===modelId))return fail('unknown model');return validateLabCatalogue(t,input).formats.filter(x=>x.modelId===modelId&&x.state==='draft').sort((a,b)=>a.order-b.order||(a.id<b.id?-1:a.id>b.id?1:0)).map(x=>({id:x.id,modelId:x.modelId,nameFr:x.nameFr,nameAr:x.nameAr,orderable:false as const}));}
