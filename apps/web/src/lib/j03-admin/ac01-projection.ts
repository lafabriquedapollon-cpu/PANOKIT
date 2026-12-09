/** AC01 read-only synthetic projection. Not an admission or proof issuer. */
import {parseSummary,parseDetail,type Summary,type HistoryRow,type Field} from './read-model';
import {evidenceKinds} from './field-presentation';

type Kind=typeof evidenceKinds[number];
type Requirement='required'|'not-applicable'|'unknown';
type Rule={kind:Kind;requirement:Requirement;reason:'synthetic-exclusion'|null};
type Comparison={before:Summary;after:Summary;beforeFields:readonly Field[];afterFields:readonly Field[]};
export type Ac01Projection={rules:readonly Rule[];deadline:string|null;asOf:string;comparison:Comparison|null};
export type Change={key:string;before:string|null;after:string|null};
const fail=():never=>{throw Error('invalid synthetic AC01 projection');};
const exact=(x:unknown,keys:readonly string[]):x is Record<string,unknown>=>{
 if(!x||typeof x!=='object'||Array.isArray(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x)))return false;
 return Reflect.ownKeys(x).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d&&'value' in d&&d.enumerable;});
};
const dense=(v:unknown,max:number):v is unknown[]=>Array.isArray(v)&&v.length<=max&&Reflect.ownKeys(v).length===v.length+1&&Array.from({length:v.length},(_,i)=>{const d=Object.getOwnPropertyDescriptor(v,String(i));return !!d&&'value' in d&&d.enumerable;}).every(Boolean);
const instant=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const same=(a:Summary,b:Summary)=>a.formatId===b.formatId&&a.sequence===b.sequence&&a.revision===b.revision&&a.state===b.state&&a.orderable===false&&b.orderable===false;
function parseRule(v:unknown):Rule{
 if(!exact(v,['kind','requirement','reason'])||!evidenceKinds.includes(v.kind as Kind))return fail();
 const r=v.requirement;
 if(r!=='required'&&r!=='not-applicable'&&r!=='unknown')return fail();
 if(r==='not-applicable'?v.reason!=='synthetic-exclusion':v.reason!==null)return fail();
 return {kind:v.kind as Kind,requirement:r,reason:v.reason as Rule['reason']};
}
function snapshot(v:unknown){
 if(!exact(v,['summary','section','data'])||v.section!=='technical')return fail();
 const summary=parseSummary(v.summary);
 if(summary.revision<1||summary.sequence<summary.revision)return fail();
 return parseDetail(v,summary,'technical');
}
/** Only an explicitly injected synthetic fixture, bound to the current selection, is accepted. */
export function parseAc01(v:unknown,selected:Summary):Ac01Projection|null{
 try{
  if(!exact(v,['scope','summary','rules','deadline','asOf','comparison'])||v.scope!=='TEST_ONLY'||!same(parseSummary(v.summary),selected))return fail();
  if(selected.revision<1||selected.sequence<selected.revision)return fail();
  if(!dense(v.rules,8))return fail();
  const rules=Array.from(v.rules,parseRule);
  if(new Set(rules.map(r=>r.kind)).size!==rules.length||!instant(v.asOf)||!(v.deadline===null||instant(v.deadline)))return fail();
  let comparison:Comparison|null=null;
  if(v.comparison!==null){
   if(!exact(v.comparison,['before','after']))return fail();
   const b=snapshot(v.comparison.before),a=snapshot(v.comparison.after);
   if(!same(a.summary,selected)||b.summary.formatId!==selected.formatId||b.summary.revision>=selected.revision||b.summary.sequence>=selected.sequence)return fail();
   comparison={before:b.summary,after:a.summary,beforeFields:b.fields,afterFields:a.fields};
  }
  return {rules,deadline:v.deadline,asOf:v.asOf,comparison};
 }catch{return null;}
}
export function evidenceRows(fields:readonly Field[],projection:Ac01Projection|null){
 return evidenceKinds.map(kind=>{
  const rule=projection?.rules.find(r=>r.kind===kind);
  const declared=fields.some(f=>/^evidence\.[1-8]\.kind$/.test(f.key)&&f.value===kind);
  return {kind,declared,requirement:rule?.requirement??'unknown',reason:rule?.reason??null};
 });
}
export function revisionChanges(projection:Ac01Projection|null,history:readonly HistoryRow[]):Change[]|null{
 const c=projection?.comparison;if(!c)return null;
 const matches=(s:Summary)=>history.some(h=>h.sequence===s.sequence&&h.revision===s.revision&&h.state===s.state);
 if(!matches(c.before)||!matches(c.after))return null;
 const b=new Map(c.beforeFields.map(f=>[f.key,f.value])),a=new Map(c.afterFields.map(f=>[f.key,f.value]));
 return [...new Set([...b.keys(),...a.keys()])].sort().filter(k=>b.get(k)!==a.get(k)).map(key=>({key,before:b.get(key)??null,after:a.get(key)??null}));
}
/** Deadline is a synthetic review instant, not a real expiry policy. Equality requires review. */
export function reviewTiming(projection:Ac01Projection|null):'unknown'|'review-needed'|'not-reached'{
 if(!projection?.deadline)return 'unknown';
 return Date.parse(projection.asOf)>=Date.parse(projection.deadline)?'review-needed':'not-reached';
}
