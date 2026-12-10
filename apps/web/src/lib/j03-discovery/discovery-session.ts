/** A03: local-only descriptive editing; no storage, HTTP or authority. */
import {validateTaxonomy,type Taxonomy,type Base} from './taxonomy';
import {validateLabCatalogue,commonKeys,formatKeys,type LabCatalogue,type Format,type Sheet,type Option,type Compatibility,type CommonKey,type Datum,type FormatKey} from './model-formats';
export type Collection=keyof Taxonomy;
export type DiscoveryFixture=Readonly<{taxonomy:unknown;catalogue:unknown}>;
export type Session={taxonomy:Taxonomy;catalogue:LabCatalogue};
export function openDiscovery(f:DiscoveryFixture):Session{const taxonomy=validateTaxonomy(f.taxonomy);return {taxonomy,catalogue:validateLabCatalogue(taxonomy,f.catalogue)};}
const missing=():Datum<never>=>({state:'missing'});
const map=<K extends string,V>(keys:readonly K[],fn:(k:K)=>V)=>Object.fromEntries(keys.map(k=>[k,fn(k)])) as Record<K,V>;
function newId(id:string){if(!/^test-[a-z0-9][a-z0-9-]{0,58}$/.test(id))throw Error('TEST_ONLY identifier required');}
function replace<T>(items:readonly T[],match:(x:T)=>boolean,value:T,create:boolean):T[]{const has=items.some(match);if(has===create)throw Error('duplicate or unknown identifier');return create?[...items,value]:items.map(x=>match(x)?value:x);}
function ensureSheet(c:LabCatalogue,modelId:string):Sheet{let s=c.sheets.find(s=>s.modelId===modelId);if(!s){s={modelId,common:map(commonKeys,missing),options:c.options.map(o=>({optionId:o.id,status:'missing'}))};c.sheets.push(s);}return s;}
/** Existing IDs never change, and new IDs are LAB-only. Whole candidate is revalidated before adoption. */
export function saveTaxonomyRow(s:Session,collection:Collection,existingId:string|null,row:unknown):Session{
 const next=openDiscovery(s);if(!row||typeof row!=='object'||typeof (row as Base).id!=='string')throw Error('row');const id=(row as Base).id;if(existingId===null)newId(id);else if(id!==existingId)throw Error('stable id');
 const source=next.taxonomy[collection] as readonly Base[];const taxonomy=validateTaxonomy({...next.taxonomy,[collection]:replace(source,x=>x.id===id,row as Base,existingId===null)});
 if(collection==='models')ensureSheet(next.catalogue,id);return openDiscovery({taxonomy,catalogue:next.catalogue});
}
export function saveOption(s:Session,existingId:string|null,option:Option):Session{
 const next=openDiscovery(s);
 if(existingId===null){newId(option.id);if(option.state==='archived')throw Error('new option cannot be archived');}
 else {
  if(option.id!==existingId)throw Error('stable id');
  const previous=next.catalogue.options.find(o=>o.id===existingId);
  if(!previous)throw Error('unknown option');
  if(previous.state==='archived'&&(option.state!=='archived'||option.nameFr!==previous.nameFr||option.nameAr!==previous.nameAr))throw Error('archived option is immutable');
  if(option.state==='archived'&&(option.nameFr!==previous.nameFr||option.nameAr!==previous.nameAr))throw Error('archive preserves labels');
 }
 next.catalogue.options=replace(next.catalogue.options,o=>o.id===option.id,option,existingId===null);
 if(existingId===null){for(const sh of next.catalogue.sheets)sh.options.push({optionId:option.id,status:'missing'});for(const f of next.catalogue.formats)f.options.push({optionId:option.id,choice:{source:'model'}});}
 return openDiscovery(next);
}
export function saveCommon(s:Session,modelId:string,key:CommonKey,datum:Datum<string>):Session{const next=openDiscovery(s);if(!next.taxonomy.models.some(m=>m.id===modelId)||!commonKeys.includes(key))throw Error('unknown model or key');ensureSheet(next.catalogue,modelId).common[key]=datum;return openDiscovery(next);}
export function saveCompatibility(s:Session,modelId:string,formatId:string|null,optionId:string,status:Compatibility|'inherit'):Session{const next=openDiscovery(s);if(!next.taxonomy.models.some(m=>m.id===modelId)||!next.catalogue.options.some(o=>o.id===optionId))throw Error('unknown model or option');const sh=ensureSheet(next.catalogue,modelId);if(formatId===null){if(status==='inherit')throw Error('model cannot inherit');const o=sh.options.find(o=>o.optionId===optionId);if(!o)throw Error('option');o.status=status;}else{const f=next.catalogue.formats.find(f=>f.id===formatId&&f.modelId===modelId);const o=f?.options.find(o=>o.optionId===optionId);if(!o)throw Error('unknown pair');o.choice=status==='inherit'?{source:'model'}:{source:'format',status};}return openDiscovery(next);}
export function makeFormat(s:Session,modelId:string,id:string,nameFr:string,nameAr:string,order:number):Format{newId(id);return {id,modelId,nameFr,nameAr,order,state:'draft',common:map(commonKeys,()=>({source:'model'})),specific:map(formatKeys,missing),options:s.catalogue.options.map(o=>({optionId:o.id,choice:{source:'model'}}))};}
export function saveFormat(s:Session,modelId:string,existingId:string|null,format:Format):Session{const next=openDiscovery(s);if(!next.taxonomy.models.some(m=>m.id===modelId)||format.modelId!==modelId)throw Error('unknown pair');if(existingId===null)newId(format.id);else if(existingId!==format.id||!next.catalogue.formats.some(f=>f.id===existingId&&f.modelId===modelId))throw Error('stable pair');ensureSheet(next.catalogue,modelId);next.catalogue.formats=replace(next.catalogue.formats,f=>f.id===format.id,format,existingId===null);return openDiscovery(next);}
export function setSpecific(s:Session,modelId:string,formatId:string,key:FormatKey,datum:Datum<number|string>):Session{const next=openDiscovery(s);const f=next.catalogue.formats.find(f=>f.modelId===modelId&&f.id===formatId);if(!f||!formatKeys.includes(key))throw Error('unknown pair or field');f.specific[key]=datum;return openDiscovery(next);}
export function setCommonOverride(s:Session,modelId:string,formatId:string,key:CommonKey,choice:Format['common'][CommonKey]):Session{const next=openDiscovery(s);const f=next.catalogue.formats.find(f=>f.modelId===modelId&&f.id===formatId);if(!f||!commonKeys.includes(key))throw Error('unknown pair or field');f.common[key]=choice;return openDiscovery(next);}
