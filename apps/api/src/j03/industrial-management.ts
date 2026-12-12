import { createHash } from 'node:crypto';
import {grant,listGrant,formatIdOk,summary,project,parseList,parsePage,ReadPager,readError,readOk,type ReadAuthority,type ReadResult,type Page,type Summary,type Detail,type HistoryRow,type ReadSection} from './admin-read-policy';
import { PILOT_MODEL, industrialDigest, type PublicFormat } from './industrial-admission';
import { industrialV2Digest, parseIndustrialV2, readPublicPilotFormats, type IndustrialV2 } from './industrial-contract-v2';

// Executable SINGLE-PROCESS reference model. No runtime issuer, database, routes or LIVE.
export type Action = 'edit'|'submit'|'approve'|'reject'|'withdraw'|'inspect';
export type Role = 'editor'|'approver'|'revoker'|'reader';
export type Authority = { authorize(credential: unknown, action: Action, formatId: string): unknown };
export type EvidenceVerifier = { verify(document: IndustrialV2, binding: Readonly<{formatId:string;revision:number;legacyDigest:string;digest:string}>): unknown };
export type State = 'draft'|'submitted'|'approved'|'rejected'|'withdrawn';
type Obj = Record<string, unknown>;
type Json = null|boolean|number|string|Json[]|{[key:string]:Json};
type Draft = Readonly<{legacy?:Json;manufacturer?:Json;details?:Json}>;
type Revision = Readonly<{revision:number;draft:Draft;draftDigest:string;author:string;contributors:readonly string[]}>;
type Event = Readonly<{sequence:number;revision:number;state:State;actor:string;legacyDigest:string|null;digest:string|null;proofRef:string|null;reason:string|null}>;
type RecordState = Readonly<{sequence:number;revisions:readonly Revision[];events:readonly Event[]}>;
export type View = Readonly<{formatId:string;sequence:number;revision:number;state:State;draft:Draft;legacyDigest:string|null;digest:string|null}>;
export type Result = Readonly<{ok:true;value:View}|{ok:false;reason:'denied'|'invalid'|'conflict'|'state'|'missing'|'unverified'|'unavailable'|'limit'}>;
type Reason=Extract<Result,{ok:false}>['reason'];
const err=(reason:Reason):Result=>Object.freeze({ok:false,reason});
const plain=(x:unknown):x is Obj=>!!x&&typeof x==='object'&&!Array.isArray(x)&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const own=(x:Obj,k:string)=>Object.getOwnPropertyDescriptor(x,k);
const exact=(x:unknown,keys:readonly string[]):x is Obj=>plain(x)&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>{const d=own(x,k);return !!d&&'value'in d&&d.enumerable;});
const id=(x:unknown):x is string=>typeof x==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(x);
const actor=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const hash=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const uint=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&!Object.is(x,-0);
const str=(x:unknown,max=500):x is string=>typeof x==='string'&&x.length<=max&&x.length>0&&x.trim()===x&&!/[\p{Cc}\p{Cf}]/u.test(x);
const roles:Record<Action,readonly Role[]>={edit:['editor'],submit:['editor'],approve:['approver'],reject:['approver'],withdraw:['revoker'],inspect:['editor','approver','revoker','reader']};
// Partial input only: exact allowed names, bounded leaves, no authority or IDs injected.
// Full semantics and cross-field validation are exclusively the existing E1 parser at submission.
type Shape='s'|'n'|{[key:string]:Shape}|readonly [Shape];
const evidence:Shape={kind:'s',privateRef:'s',sha256:'s'};
const shape:Shape={legacy:{widthMm:'n',heightMm:'n',depthMm:'n',labelFr:'s',labelAr:'s',evidence:[evidence]},manufacturer:{reference:'s',documentVersion:'s',documentDate:'s'},details:{dimensions:{widthToleranceMm:'n',heightToleranceMm:'n',depthToleranceMm:'n',massG:'n'},bom:[{id:'s',partRef:'s',material:'s',finish:'s',quantity:'n',unit:'s'}],electrical:{lighting:'s',supply:'s',ratedVoltageMv:'n',ratedPowerMw:'n',use:'s'},mounting:{method:'s',allowedSupports:'s',installationInstructions:'s',installerResponsibility:'s'},artwork:{usableWidthMm:'n',usableHeightMm:'n',frArRules:'s',logoRules:'s'},packaging:{widthMm:'n',heightMm:'n',depthMm:'n',grossMassG:'n',transportConstraints:'s'},commercial:{currency:'s',factoryCostMinor:'n',leadMinDays:'n',leadMaxDays:'n',conditions:'s'},quality:{inspection:'s',acceptanceCriteria:'s',afterSalesLimits:'s'}}};
function partial(value:unknown,s:Shape):Json {
 if(s==='s'){if(!str(value))throw Error('invalid');return value;}
 if(s==='n'){if(!uint(value))throw Error('invalid');return value;}
 if(Array.isArray(s)){
  if(!Array.isArray(value)||value.length>256||Reflect.ownKeys(value).length!==value.length+1)throw Error('invalid');
  const out:Json[]=[];for(let i=0;i<value.length;i++){const d=Object.getOwnPropertyDescriptor(value,String(i));if(!d||!('value'in d)||!d.enumerable)throw Error('invalid');out.push(partial(d.value,s[0]));}return Object.freeze(out) as Json[];
 }
 if(!plain(value))throw Error('invalid');
 const out:{[key:string]:Json}={};
 for(const k of Reflect.ownKeys(value).sort((a,b)=>String(a).localeCompare(String(b),'en'))){if(typeof k!=='string'||!Object.hasOwn(s,k))throw Error('invalid');const d=own(value,k);if(!d||!('value'in d)||!d.enumerable)throw Error('invalid');out[k]=partial(d.value,(s as {[key:string]:Shape})[k]);}
 return Object.freeze(out);
}
export function parseDraft(x:unknown):Draft {const d=partial(x,shape);if(Buffer.byteLength(JSON.stringify(d),'utf8')>262144)throw Error('limit');return d as Draft;}
export function draftFingerprint(draft:Draft):string {return createHash('sha256').update('PANOKIT/J03/DRAFT/V1\0').update(JSON.stringify(draft)).digest('hex');}

/** A technical patch never accepts commercial fields or evidence references.
 * Missing fields are preserved; an explicitly supplied BOM replaces only the BOM.
 * Canonical validation is shared with the existing full draft model. */
export function parseTechnicalDraftPatch(input:unknown):Draft {
 const patch=parseDraft(input);
 if((plain(patch.legacy)&&Object.hasOwn(patch.legacy,'evidence'))||
    (plain(patch.details)&&Object.hasOwn(patch.details,'commercial')))throw Error('invalid');
 return patch;
}
export function mergeTechnicalDraftPatch(previous:unknown,input:unknown):Draft {
 const before=parseDraft(previous),patch=parseTechnicalDraftPatch(input);
 function merge(a:unknown,b:Json):Json {
  if(!plain(b))return b;
  const out:Record<string,Json>=plain(a)?{...a} as Record<string,Json>:{};
  for(const [key,value] of Object.entries(b))out[key]=merge(out[key],value as Json);
  return out;
 }
 return parseDraft(merge(before,patch as Json));
}

function complete(formatId:string,r:Pick<Revision,'draft'|'revision'>):IndustrialV2|null {
 return parseIndustrialV2({schema:'panokit-industrial-v2',legacy:{...(r.draft.legacy as Obj),modelId:PILOT_MODEL,formatId,revision:r.revision},manufacturer:r.draft.manufacturer,details:r.draft.details});
}
function digests(d:IndustrialV2){return Object.freeze({formatId:d.legacy.formatId,revision:d.legacy.revision,legacyDigest:industrialDigest(d.legacy),digest:industrialV2Digest(d)});}
/** Candidate submission: the exact stored draft must still match its digest.
 * This is domain validation, not session verification or approval. */
export function loadIndustrialSubmission(formatId:string,revision:number,raw:unknown,storedDigest:unknown) {
 if(!id(formatId)||!uint(revision)||revision<1||revision>1024)throw Error('invalid stored identity');
 const draft=parseDraft(raw);
 if(draftFingerprint(draft)!==storedDigest)throw Error('invalid draft history');
 const doc=complete(formatId,{revision,draft});
 return doc?{document:doc,binding:digests(doc)}:null;
}
export function prepareIndustrialSubmission(formatId:string,revision:number,raw:unknown,storedDigest:unknown) {
 return loadIndustrialSubmission(formatId,revision,raw,storedDigest)?.binding??null;
}
export function matchesIndustrialDecisionBinding(b:IndustrialReviewBinding,input:unknown):boolean {
 return exact(input,['revision','legacyDigest','digest'])&&input.revision===b.revision&&input.legacyDigest===b.legacyDigest&&input.digest===b.digest;
}
export function verifiedIndustrialProof(b:IndustrialReviewBinding,proof:unknown):string|null {
 return exact(proof,['formatId','revision','legacyDigest','digest','proofRef','verified'])&&proof.verified===true&&proof.formatId===b.formatId&&proof.revision===b.revision&&proof.legacyDigest===b.legacyDigest&&proof.digest===b.digest&&actor(proof.proofRef)?proof.proofRef:null;
}
export function validIndustrialDecisionReason(reason:unknown):reason is string {return str(reason);}
export type IndustrialReviewBinding=Readonly<{formatId:string;revision:number;legacyDigest:string;digest:string}>;
export type IndustrialReviewContext=Readonly<{binding:IndustrialReviewBinding;contributors:readonly string[];submitter:string}>;
/** Pure domain check for a review of the exact submitted revision. No capability
 * is granted here; the future caller must load all context from locked storage. */
export function planIndustrialReview(context:IndustrialReviewContext,controller:string,binding:unknown,decision:unknown,reason?:unknown) {
 const b=context.binding;
 if(!id(b.formatId)||!uint(b.revision)||b.revision<1||b.revision>1024||!hash(b.legacyDigest)||!hash(b.digest)||
    !actor(context.submitter)||context.contributors.length===0||!context.contributors.every(actor)||!actor(controller)||
    context.submitter===controller||context.contributors.includes(controller))return null;
 if(!exact(binding,['formatId','revision','legacyDigest','digest'])||binding.formatId!==b.formatId||
    binding.revision!==b.revision||binding.legacyDigest!==b.legacyDigest||binding.digest!==b.digest)return null;
 if(decision!=='positive'&&decision!=='correction')return null;
 if(decision==='positive'?reason!==undefined:!str(reason))return null;
 return Object.freeze({...b,controller,decision,reason:decision==='correction'?reason as string:null});
}
/** Review is a necessary condition only, never an approval or evidence proof.
 * The caller must supply the authoritative current review under the dossier lock. */
export function hasIndependentPositiveReview(context:IndustrialReviewContext,approver:string,currentReview:unknown):boolean {
 if(!actor(approver)||context.submitter===approver||context.contributors.includes(approver)||
    !exact(currentReview,['formatId','revision','legacyDigest','digest','controller','decision','reason'])||
    !actor(currentReview.controller)||currentReview.controller===approver||currentReview.decision!=='positive'||currentReview.reason!==null)return false;
 return planIndustrialReview(context,currentReview.controller,{formatId:currentReview.formatId,revision:currentReview.revision,legacyDigest:currentReview.legacyDigest,digest:currentReview.digest},'positive')!==null;
}
const last=<T>(a:readonly T[]):T=>a[a.length-1];
function view(formatId:string,r:RecordState):View {const e=last(r.events),v=last(r.revisions);return Object.freeze({formatId,sequence:r.sequence,revision:v.revision,state:e.state,draft:v.draft,legacyDigest:e.legacyDigest,digest:e.digest});}
const ok=(value:View):Result=>Object.freeze({ok:true,value});
export class IndustrialManagementModel {
 #records=new Map<string,RecordState>(); #busy=false; #epoch=0; #pager=new ReadPager();
 constructor(private readonly authority:Authority,private readonly evidenceVerifier:EvidenceVerifier,private readonly readAuthority?:ReadAuthority){}
 // Synchronous authority and verification ports are TRUSTED placeholders. Never expose this class as an HTTP handler.
 #principal(credential:unknown,action:Action,formatId:string):string|null {
  const p=this.authority.authorize(credential,action,formatId);
  return exact(p,['actorId','role','action','formatId'])&&actor(p.actorId)&&typeof p.role==='string'&&(roles[action] as readonly string[]).includes(p.role)&&p.action===action&&p.formatId===formatId?p.actorId:null;
 }
 #run(credential:unknown,action:Action,formatId:unknown,fn:(id:string,who:string)=>Result):Result {
  if(this.#busy)return err('unavailable'); if(!id(formatId))return err('invalid');this.#busy=true;
  try{const who=this.#principal(credential,action,formatId);return who?fn(formatId,who):err('denied');}catch{return err('unavailable');}finally{this.#busy=false;}
 }
 #append(id:string,r:RecordState|undefined,revision:Revision,event:Omit<Event,'sequence'|'revision'>,newRevision:boolean):Result {
  const sequence=(r?.sequence??0)+1;
  if(sequence>4096||revision.revision>1024)return err('limit');
  const next=Object.freeze({sequence,revisions:Object.freeze(newRevision?[...(r?.revisions??[]),revision]:[...(r?.revisions??[])]),events:Object.freeze([...(r?.events??[]),Object.freeze({sequence,revision:revision.revision,...event})])});
  this.#records.set(id,next);this.#epoch++;return ok(view(id,next));
 }
 saveDraft(credential:unknown,formatId:unknown,expectedSequence:unknown,input:unknown):Result {
  return this.#run(credential,'edit',formatId,(id,who)=>{
   if(!uint(expectedSequence))return err('invalid');const r=this.#records.get(id);if((r?.sequence??0)!==expectedSequence)return err('conflict');
   if(!r&&this.#records.size>=256)return err('limit');const prior=r?last(r.events).state:null;if(prior==='submitted')return err('state');
   let draft:Draft;try{draft=parseDraft(input);}catch(e){return err(e instanceof Error&&e.message==='limit'?'limit':'invalid');}
   const contributors=Object.freeze([...new Set([...(r&&(prior==='draft'||prior==='rejected')?last(r.revisions).contributors:[]),who])].sort());
   const revision=Object.freeze({revision:(r?last(r.revisions).revision:0)+1,draft,draftDigest:draftFingerprint(draft),author:who,contributors});
   return this.#append(id,r,revision,{state:'draft',actor:who,legacyDigest:null,digest:null,proofRef:null,reason:null},true);
  });
 }
 transition(credential:unknown,formatId:unknown,expectedSequence:unknown,action:'submit'|'approve'|'reject'|'withdraw',binding?:unknown,reason?:unknown):Result {
  if(!['submit','approve','reject','withdraw'].includes(action))return err('invalid');
  return this.#run(credential,action,formatId,(id,who)=>{
   if(!uint(expectedSequence))return err('invalid');const r=this.#records.get(id);if(!r)return err('missing');if(r.sequence!==expectedSequence)return err('conflict');
   const v=last(r.revisions),e=last(r.events);const expected=action==='submit'?'draft':action==='withdraw'?'approved':'submitted';if(e.state!==expected)return err('state');
   const doc=complete(id,v);if(!doc)return err('invalid');const d=digests(doc);
   if(action==='submit'){if(binding!==undefined||reason!==undefined)return err('invalid');return this.#append(id,r,v,{state:'submitted',actor:who,legacyDigest:d.legacyDigest,digest:d.digest,proofRef:null,reason:null},false);}
   if(!exact(binding,['revision','legacyDigest','digest'])||binding.revision!==v.revision||!hash(binding.legacyDigest)||!hash(binding.digest)||binding.legacyDigest!==d.legacyDigest||binding.digest!==d.digest||e.legacyDigest!==d.legacyDigest||e.digest!==d.digest)return err('conflict');
   if((action==='approve'||action==='reject')&&(v.contributors.includes(who)||e.actor===who))return err('denied');
   if(action==='approve'){
    if(reason!==undefined)return err('invalid');const proof=this.evidenceVerifier.verify(doc,d);
    if(!exact(proof,['formatId','revision','legacyDigest','digest','proofRef','verified'])||proof.verified!==true||proof.formatId!==id||proof.revision!==v.revision||proof.legacyDigest!==d.legacyDigest||proof.digest!==d.digest||!actor(proof.proofRef))return err('unverified');
    return this.#append(id,r,v,{state:'approved',actor:who,legacyDigest:d.legacyDigest,digest:d.digest,proofRef:proof.proofRef,reason:null},false);
   }
   if(!str(reason))return err('invalid');return this.#append(id,r,v,{state:action==='reject'?'rejected':'withdrawn',actor:who,legacyDigest:d.legacyDigest,digest:d.digest,proofRef:null,reason},false);
  });
 }
 inspect(credential:unknown,formatId:unknown):Result {return this.#run(credential,'inspect',formatId,(id)=>{const r=this.#records.get(id);return r?ok(view(id,r)):err('missing');});}
 history(credential:unknown,formatId:unknown):Readonly<{revisions:readonly Revision[];events:readonly Event[]}>|null {
  if(this.#busy||!id(formatId))return null;this.#busy=true;try{if(!this.#principal(credential,'inspect',formatId))return null;const r=this.#records.get(formatId);return r?Object.freeze({revisions:r.revisions,events:r.events}):null;}catch{return null;}finally{this.#busy=false;}
 }
 // D1-A safe candidate read surface. Legacy inspect/history/mutation results remain INTERNAL only.
 // No route may serialize those raw legacy results. This port does not issue identities.
 adminList(credential:unknown,input:unknown):ReadResult<Page<Summary>> {
  if(this.#busy)return readError('unavailable');this.#busy=true;
  try{const q=parseList(input);if(!q)return readError('invalid');if(!this.readAuthority)return readError('denied');
   const scope=listGrant(this.readAuthority,credential);if(!scope)return readError('denied');const who=scope.actorId;const rows:Summary[]=[];
   for(const id of scope.formatIds){const base=this.#principal(credential,'inspect',id);if(!base)continue;if(base!==who)return readError('denied');
    const cap=grant(this.readAuthority,credential,'summary',id);if(!cap)continue;if(cap!==who)return readError('denied');
    const r=this.#records.get(id);if(!r)continue;const v=summary(view(id,r));if(id.includes(q.query)&&(q.state===null||q.state===v.state))rows.push(v);
   }rows.sort((a,b)=>a.formatId<b.formatId?-1:a.formatId>b.formatId?1:0);
   return this.#pager.page(rows,q,['list',who,q.query,q.state]);
  }catch{return readError('unavailable');}finally{this.#busy=false;}
 }
 adminDetail(credential:unknown,formatId:unknown,section:unknown):ReadResult<Detail>{
  if(this.#busy)return readError('unavailable');this.#busy=true;
  try{if(!formatIdOk(formatId)||typeof section!=='string'||!['summary','technical','commercial','evidence'].includes(section))return readError('invalid');
   if(!this.readAuthority)return readError('denied');const who=this.#principal(credential,'inspect',formatId);
   if(!who||grant(this.readAuthority,credential,section as ReadSection,formatId)!==who)return readError('denied');
   const r=this.#records.get(formatId);return r?readOk(project(view(formatId,r),section as ReadSection)):readError('missing');
  }catch{return readError('unavailable');}finally{this.#busy=false;}
 }
 adminHistory(credential:unknown,formatId:unknown,input:unknown):ReadResult<Page<HistoryRow>>{
  if(this.#busy)return readError('unavailable');this.#busy=true;
  try{const q=parsePage(input);if(!formatIdOk(formatId)||!q)return readError('invalid');if(!this.readAuthority)return readError('denied');
   const who=this.#principal(credential,'inspect',formatId);if(!who||grant(this.readAuthority,credential,'history',formatId)!==who)return readError('denied');
   const r=this.#records.get(formatId);if(!r)return readError('missing');
   const rows=r.events.map(e=>Object.freeze({sequence:e.sequence,revision:e.revision,state:e.state}));
   return this.#pager.page(rows,q,['history',who,formatId]);
  }catch{return readError('unavailable');}finally{this.#busy=false;}
 }
 // Only the latest state is eligible. This is an internal reference projection, not a published route.
 async publicFormats():Promise<readonly PublicFormat[]|null>{
  if(this.#busy)return null;try{const epoch=this.#epoch;const entries:unknown[]=[];for(const [id,r] of this.#records){const e=last(r.events);if(e.state!=='approved')continue;const doc=complete(id,last(r.revisions));if(!doc||!e.proofRef)return null;const d=digests(doc);if(e.digest!==d.digest||e.legacyDigest!==d.legacyDigest)return null;const key={modelId:PILOT_MODEL,formatId:id,revision:d.revision,status:'approved'};entries.push({document:doc,legacyApproval:{...key,digest:d.legacyDigest},v2Approval:{...key,schema:'panokit-industrial-v2',legacyDigest:d.legacyDigest,digest:d.digest}});}const result=await readPublicPilotFormats({readSnapshot:async()=>entries});return this.#epoch===epoch?result:null;}catch{return null;}
 }
}
