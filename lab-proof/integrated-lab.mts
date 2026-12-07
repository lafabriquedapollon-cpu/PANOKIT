/** TEST_ONLY. Actors bound by the host, never accepted in browser command payload. */
import {IndustrialCommandModel,type WriteAuthority} from '../apps/api/src/j03/industrial-command-policy';
import type {Authority,EvidenceVerifier,Role} from '../apps/api/src/j03/industrial-management';
import type {ReadAuthority} from '../apps/api/src/j03/admin-read-policy';
import {parseDetail,parseSummary} from '../apps/web/src/lib/j03-admin/read-model';
import {validReason,type ReviewAction} from '../apps/web/src/lib/j03-admin/review-contract';
import {createHash} from 'node:crypto';
import {validateDraft,toModelDraft,validId,emptyDraft,type DraftInput,type DraftSnapshot,type DraftResult} from '../apps/web/src/lib/j03-admin/draft-contract';
const fixture=(kind:string)=>({kind,privateRef:'TEST_ONLY_'+kind+'_0000',sha256:createHash('sha256').update(kind).digest('hex')});
const good=<T,>(value:T)=>({ok:true as const,value});
const bad=(reason:'denied'|'invalid'|'conflict'|'unverified'|'unavailable')=>({ok:false as const,reason});
const ids=['test-review-01','test-review-02','test-review-03','test-review-04','test-integrated-01','test-integrated-02'];
const kinds=['dimensions','bom','electrical','mounting','artwork','packaging','commercial','quality'];
const complete={legacy:{widthMm:100,heightMm:80,depthMm:20,labelFr:'TEST_ONLY',labelAr:'اختبار فقط',evidence:kinds.map(kind=>({kind,privateRef:'TEST_ONLY_'+kind+'_0000',sha256:createHash('sha256').update(kind).digest('hex')}))},manufacturer:{reference:'TEST_ONLY',documentVersion:'TEST-1',documentDate:'2026-01-01'},details:{dimensions:{widthToleranceMm:1,heightToleranceMm:1,depthToleranceMm:1,massG:50},bom:[{id:'test-a',partRef:'TEST_A',material:'TEST_ONLY',finish:'TEST_ONLY',quantity:1,unit:'piece'}],electrical:{lighting:'TEST_ONLY',supply:'TEST_ONLY',ratedVoltageMv:100,ratedPowerMw:100,use:'indoor'},mounting:{method:'TEST_ONLY',allowedSupports:'TEST_ONLY',installationInstructions:'TEST_ONLY',installerResponsibility:'TEST_ONLY'},artwork:{usableWidthMm:90,usableHeightMm:70,frArRules:'TEST_ONLY',logoRules:'TEST_ONLY'},packaging:{widthMm:120,heightMm:90,depthMm:25,grossMassG:60,transportConstraints:'TEST_ONLY'},quality:{inspection:'TEST_ONLY',acceptanceCriteria:'TEST_ONLY',afterSalesLimits:'TEST_ONLY'},commercial:{currency:'MAD',factoryCostMinor:123,leadMinDays:1,leadMaxDays:2,conditions:'TEST_ONLY'}}};
type Actor='editor'|'approver'|'revoker'|'reader'|'same-actor';
const roles:Record<Actor,Role>={editor:'editor',approver:'approver',revoker:'revoker',reader:'reader','same-actor':'approver'};
const required={submit:'editor',approve:'approver',reject:'approver',withdraw:'revoker'} as const;
const actorId=(a:Actor)=>a==='same-actor'?'test-editor':'test-'+a;
export function makeIntegratedLab(){
 const credentials=new Map<Actor,symbol>(Object.keys(roles).map(a=>[a as Actor,Symbol(a)]));
 const revoked=new Set<Actor>();let fixtureProof=false;
 const identify=(c:unknown)=>[...credentials].find(([,v])=>v===c)?.[0];
 const base:Authority={authorize(c,action,formatId){const a=identify(c);if(!a||revoked.has(a)||!ids.includes(formatId))return null;if(action==='inspect'||action==='edit'&&a==='editor'||Object.hasOwn(required,action)&&roles[a]===required[action as ReviewAction])return {actorId:actorId(a),role:roles[a],action,formatId};return null;}};
 const write:WriteAuthority={authorizeCommand(c,r){const a=identify(c);return a&&!revoked.has(a)&&base.authorize(c,r.action,r.formatId)?{actorId:actorId(a),action:r.action,formatId:r.formatId,capabilities:r.required}:null;}};
 const proof:EvidenceVerifier={verify(_document,binding){return fixtureProof?{...binding,proofRef:'TEST_ONLY_FIXTURE',verified:true}:null;}};
 const read:ReadAuthority={authorizeRead(c,capability,formatId){const a=identify(c);if(!a||revoked.has(a)||formatId!==null&&!ids.includes(formatId))return null;return capability==='list'?{actorId:actorId(a),capability,formatId,formatIds:ids}:{actorId:actorId(a),capability,formatId};}};
 const model=new IndustrialCommandModel(base,write,proof,read);
 const cred=(a:Actor)=>credentials.get(a);
 const current=(a:Actor,id:string)=>model.adminDetail(cred(a),id,'summary');
 function open(a:Actor,id:string){const r=current(a,id);if(!r.ok)return bad(r.reason==='denied'?'denied':'conflict');const s=parseSummary(r.value.summary);const actions:ReviewAction[]=s.state==='draft'?['submit']:s.state==='submitted'?['approve','reject']:s.state==='approved'?['withdraw']:[];return good({summary:s,actions:actions.filter(x=>roles[a]===required[x]&&!revoked.has(a))});}
 function execute(a:Actor,input:unknown){
  if(!input||typeof input!=='object'||Array.isArray(input))return bad('invalid');const x=input as Record<string,unknown>;
  if(typeof x.action!=='string'||!Object.hasOwn(required,x.action)||typeof x.formatId!=='string'||!ids.includes(x.formatId)||typeof x.commandId!=='string'||!/^[A-Za-z0-9_-]{16,64}$/.test(x.commandId)||typeof x.expectedSequence!=='number'||!Number.isSafeInteger(x.expectedSequence)||x.expectedSequence<0)return bad('invalid');
  const action=x.action as ReviewAction,hasReason=action==='reject'||action==='withdraw';
  if(Object.keys(x).sort().join('|')!==(hasReason?'action|commandId|expectedSequence|formatId|reason':'action|commandId|expectedSequence|formatId')||hasReason&&(typeof x.reason!=='string'||!validReason(x.reason)))return bad('invalid');
  if(revoked.has(a)||roles[a]!==required[action])return bad('denied');
  const r=current(a,x.formatId);if(!r.ok)return bad(r.reason==='denied'?'denied':'conflict');const s=r.value.summary;if(s.sequence!==x.expectedSequence)return bad('conflict');
  const command={commandId:x.commandId,formatId:x.formatId,expectedSequence:x.expectedSequence,action};
  let binding;
  if(action!=='submit'){const e=model.adminDetail(cred(a),x.formatId,'evidence');if(!e.ok)return bad('denied');const v=e.value.data;binding={revision:s.revision,legacyDigest:v.legacyDigest,digest:v.digest};}
  const out=model.execute(cred(a),JSON.stringify({...command,...(binding?{binding}:{}),...(hasReason?{reason:x.reason}:{})}));
  return out.ok?good(out.receipt):bad(out.reason);
 }
 for(const [i,id] of ids.slice(0,4).entries()){const r=model.execute(cred('editor'),JSON.stringify({commandId:'TEST_SEED_REVIEW_000'+i,formatId:id,expectedSequence:0,action:'edit',draft:i===1?{}:complete}));if(!r.ok)throw Error('seed failed');}
 const submit=execute('editor',{formatId:ids[2],expectedSequence:1,commandId:'TEST_SUBMIT_SEED_003',action:'submit'});if(!submit.ok)throw Error('submit seed failed');
 // Only this pre-seeded synthetic fixture is approved. No switch exposed to transport.
 fixtureProof=true;try{const r=execute('approver',{formatId:ids[2],expectedSequence:2,commandId:'TEST_APPROVE_SEED_003',action:'approve'});if(!r.ok)throw Error('approve fixture failed');}finally{fixtureProof=false;}
 const permit=(a:Actor,id:string)=>a==='editor'&&!revoked.has(a)&&ids.includes(id);
 function draftOpen(a:Actor,id:unknown):DraftResult<DraftSnapshot>{
  if(!validId(id))return bad('invalid');if(!permit(a,id))return bad('denied');
  try{
   const s=model.adminDetail(cred(a),id,'summary');
   if(!s.ok)return s.reason==='missing'?good({formatId:id,sequence:0,revision:0,draft:emptyDraft()}):bad(s.reason==='denied'?'denied':'unavailable');
   const summary=parseSummary(s.value.summary);if(summary.state==='submitted')return bad('conflict');
   const t=model.adminDetail(cred(a),id,'technical'),c=model.adminDetail(cred(a),id,'commercial'),e=model.adminDetail(cred(a),id,'evidence');
   if(!t.ok||!c.ok||!e.ok)return bad('denied');
   const technical=parseDetail(t.value,summary,'technical'),b=parseDetail(c.value,summary,'commercial'),p=parseDetail(e.value,summary,'evidence');
   const rows:DraftInput['rows']=[],fields:DraftInput['fields']={};
   for(const f of [...technical.fields,...b.fields]){if(f.key.startsWith('bom.')){const [,i,k]=f.key.split('.');const index=Number(i)-1;(rows[index]??={})[k]=f.value;}else fields[f.key]=f.value;}
   const td=t.value.data.details as Record<string,unknown>;
   if(Array.isArray(td.bom)&&td.bom.length!==rows.length)return bad('unavailable');
   const raw=e.value.data.evidence as unknown[];
   const evidence=p.fields.map(f=>f.value);
   if(raw.length!==evidence.length||raw.some((v,i)=>{const x=v as Record<string,unknown>,f=fixture(evidence[i]);return x.kind!==f.kind||x.privateRef!==f.privateRef||x.sha256!==f.sha256;}))return bad('unavailable');
   return good({formatId:id,sequence:summary.sequence,revision:summary.revision,draft:validateDraft({fields,rows,evidence})});
  }catch{return bad('unavailable');}
 }
 function draftSave(a:Actor,input:unknown){
  try{
   if(!input||typeof input!=='object'||Array.isArray(input))return bad('invalid');
   const x=input as Record<string,unknown>;if(Object.keys(x).sort().join('|')!=='commandId|draft|expectedSequence|formatId'||!validId(x.formatId)||typeof x.commandId!=='string'||!/^[a-zA-Z0-9_-]{16,64}$/.test(x.commandId)||typeof x.expectedSequence!=='number'||!Number.isSafeInteger(x.expectedSequence)||x.expectedSequence<0||x.expectedSequence>4096)return bad('invalid');
   if(!permit(a,x.formatId))return bad('denied');
   const draft=toModelDraft(validateDraft(x.draft),fixture);
   const r=model.execute(cred(a),JSON.stringify({commandId:x.commandId,formatId:x.formatId,expectedSequence:x.expectedSequence,action:'edit',draft}));
   if(!r.ok)return bad(r.reason==='unverified'?'unavailable':r.reason);
   return good(r.receipt);
  }catch{return bad('invalid');}
 }

 return {open,execute,model,cred,revoked,draftOpen,draftSave,complete};
}
