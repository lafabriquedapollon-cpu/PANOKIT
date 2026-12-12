import {formatIdOk,parseList,parsePage,project,ReadPager,readError,readOk,type ReadResult,type Page,type Summary,type Detail,type HistoryRow,type ReadSection} from './admin-read-policy';
import {parseDraft,draftFingerprint,parseTechnicalDraftPatch,mergeTechnicalDraftPatch,prepareIndustrialSubmission,loadIndustrialSubmission,planIndustrialReview,hasIndependentPositiveReview,matchesIndustrialDecisionBinding,verifiedIndustrialProof,validIndustrialDecisionReason,type IndustrialReviewBinding,type State} from './industrial-management';
import {parseIndustrialCommand,parseTechnicalDraftCommand,parseIndustrialReviewCommand,industrialCommandFingerprint,type CommandResult,type IndustrialWriteTransactionPort} from './industrial-write-contract';

import type {IndustrialV2} from './industrial-contract-v2';

/** Unwired candidate for the approved private schema. No active review or approval route.
 * No credential issuer, database pool, route or grants are installed here. A future trusted
 * session implementation must verify identity and fence current session validity on this
 * same dedicated transaction connection until commit. A JWT alone is not sufficient. */
export interface IndustrialDraftConnection {
 query(sql:string,params?:unknown[]):Promise<{rows:Record<string,unknown>[]}>;
 release(destroy:boolean):void|Promise<void>;
}
export interface IndustrialDraftPool {connect():Promise<IndustrialDraftConnection>}
export interface IndustrialDraftSession {
 lockVerifiedActor(tx:IndustrialDraftConnection,credential:unknown):Promise<unknown>;
 /** Recheck on the same connection immediately before the commit decision. */
 checkVerifiedActor(tx:IndustrialDraftConnection,actor:string):Promise<boolean>;
}
/** Trusted evidence port, not a runtime provider. Must independently verify exact
 * private evidence and fence its validity until commit. Missing port denies approval. */
export interface IndustrialDraftEvidence {
 verify(tx:IndustrialDraftConnection,document:IndustrialV2,binding:IndustrialReviewBinding):Promise<unknown>;
}
const ns='panokit_industrial_private.';
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const bounded=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const error=(reason:Extract<CommandResult,{ok:false}>['reason']):CommandResult=>({ok:false,reason});
const receipt=(formatId:string,sequence:number,revision:number,replayed:boolean,state:State='draft'):CommandResult=>({ok:true,receipt:{formatId,sequence,revision,state,orderable:false},replayed});
const requireOne=(rows:Record<string,unknown>[])=>{if(rows.length!==1)throw Error('unexpected row count');};

export function createIndustrialPgDraftPort(pool:IndustrialDraftPool,session:IndustrialDraftSession,evidence?:IndustrialDraftEvidence):IndustrialWriteTransactionPort{
 return {async execute(credential,raw){
  let cmd;let draft;
  try{cmd=parseIndustrialCommand(raw)??parseTechnicalDraftCommand(raw)??parseIndustrialReviewCommand(raw);if(!cmd)return error('invalid');if(cmd.action==='edit'||cmd.action==='edit_technical')draft=cmd.action==='edit_technical'?parseTechnicalDraftPatch(cmd.draft):parseDraft(cmd.draft);}catch{return error('invalid');}
  const technical=cmd.action==='edit_technical',submitting=cmd.action==='submit',reviewing=cmd.action==='review',approving=cmd.action==='approve',rejecting=cmd.action==='reject',withdrawing=cmd.action==='withdraw';
  const deciding=reviewing||approving||rejecting||withdrawing;
  const target:State=submitting||reviewing?'submitted':approving?'approved':rejecting?'rejected':withdrawing?'withdrawn':'draft';
  const role=withdrawing?'revoker':reviewing?'controller':approving||rejecting?'approver':'contributor';
  const caps=deciding?[withdrawing?'withdraw':reviewing?'review':approving?'approve':'reject']:submitting?['submit']:technical?['replace_technical']:['replace_technical','replace_commercial','replace_evidence'];
  const fingerprint=industrialCommandFingerprint(raw as string),format=cmd.formatId,expected=cmd.expectedSequence;
  let tx:IndustrialDraftConnection|undefined;let destroy=false;
  try{
   tx=await pool.connect();await tx.query('BEGIN');
   const actor=await session.lockVerifiedActor(tx,credential);
   const abort=async(reason:Extract<CommandResult,{ok:false}>['reason'])=>{await tx!.query('ROLLBACK');return error(reason);};
   if(!uuid(actor))return await abort('denied');
   // Serialize writers and assignment changes by the dossier lock; assignment is also locked.
   // Provisioning/revocation must follow the approved locking protocol before activation.
   const dossiers=await tx.query('select sequence,revision,state from '+ns+'industrial_dossiers where format_id=$1 for update',[format]);
   if(dossiers.rows.length!==1)return await abort('denied');
   const auth=await tx.query('select actor_id::text as actor from '+ns+"industrial_assignments where format_id=$1 and actor_id=$2 and responsibility=$4 and revoked_at is null and capabilities @> $3::text[] for share",[format,actor,caps,role]);
   if(auth.rows.length!==1||auth.rows[0].actor!==actor)return await abort('denied');
   // Authorization is required even for historical replay.
   const prior=await tx.query('select r.fingerprint,e.sequence,e.revision,e.state,e.actor_id::text as actor from '+ns+'industrial_receipts r join '+ns+'industrial_events e on e.format_id=r.format_id and e.sequence=r.event_sequence where r.actor_id=$1 and r.format_id=$2 and r.command_id=$3',[actor,format,cmd.commandId]);
   if(prior.rows.length>1)throw Error('duplicate receipt');
   if(prior.rows.length===1){
    const r=prior.rows[0];if(r.fingerprint!==fingerprint)return await abort('conflict');
    if(r.actor!==actor||r.state!==target||r.sequence!==expected+1||!bounded(r.sequence,1,4096)||!bounded(r.revision,1,1024)||r.revision>r.sequence)throw Error('invalid receipt');
    if(!await session.checkVerifiedActor(tx,actor))return await abort('denied');
    await tx.query('COMMIT');return receipt(format,r.sequence,r.revision,true,target);
   }
   const {sequence,revision,state}=dossiers.rows[0];
   if(!bounded(sequence,0,4096)||!bounded(revision,0,1024)||revision>sequence||!(sequence===0?revision===0&&state===null:revision>0&&['draft','submitted','approved','rejected','withdrawn'].includes(String(state))))throw Error('invalid dossier');
   if(sequence!==expected||(deciding?state!==(withdrawing?'approved':'submitted'):state==='submitted')||(technical&&state!==null&&state!=='draft'&&state!=='rejected'))return await abort('conflict');
   if(sequence>=4096)return await abort('unavailable');
   if(deciding){
    const prev=await tx.query('select draft,draft_digest,contributors::text[] as contributors from '+ns+'industrial_revisions where format_id=$1 and revision=$2',[format,revision]);
    requireOne(prev.rows);
    const people=prev.rows[0].contributors;
    if(!Array.isArray(people)||people.length===0||!people.every(uuid))throw Error('invalid contributor history');
    const loaded=loadIndustrialSubmission(format,revision,prev.rows[0].draft,prev.rows[0].draft_digest);
    if(!loaded)throw Error('invalid submitted document');
    const b=loaded.binding;
    const first=await tx.query('select actor_id::text as actor,legacy_digest,digest from '+ns+"industrial_events where format_id=$1 and revision=$2 and state='submitted' order by sequence asc limit 1",[format,revision]);
    const current=await tx.query('select legacy_digest,digest,state,revision from '+ns+'industrial_events where format_id=$1 and sequence=$2',[format,sequence]);
    requireOne(first.rows);requireOne(current.rows);
    const submitted=first.rows[0],latest=current.rows[0];
    if(!uuid(submitted.actor)||submitted.legacy_digest!==b.legacyDigest||submitted.digest!==b.digest||latest.state!==(withdrawing?'approved':'submitted')||latest.revision!==revision||latest.legacy_digest!==b.legacyDigest||latest.digest!==b.digest)throw Error('invalid submitted history');
    const ctx={binding:b,contributors:people,submitter:submitted.actor};
    if(!withdrawing&&(people.includes(actor)||submitted.actor===actor))return await abort('denied');
    let proofRef:string|null=null,reason:string|null=null;
    const review=cmd.action==='review'?planIndustrialReview(ctx,actor,cmd.binding,cmd.decision,cmd.reason):null;
    if(cmd.action==='review'){
     if(!review)return await abort('invalid');
    }else if(cmd.action==='approve'||cmd.action==='reject'||cmd.action==='withdraw'){
     if(!matchesIndustrialDecisionBinding(b,cmd.binding))return await abort('conflict');
     if(cmd.action==='approve'){
      // Latest review only, tied to the last submitted event. A correction supersedes positive review.
      const rows=await tx.query('select format_id as "formatId",revision,legacy_digest as "legacyDigest",digest,controller::text as controller,decision,reason from '+ns+'industrial_reviews where format_id=$1 and revision=$2 and event_sequence=$3',[format,revision,sequence]);
      if(rows.rows.length!==1||!hasIndependentPositiveReview(ctx,actor,rows.rows[0]))return await abort('unverified');
      const reviewer=rows.rows[0].controller;
      const active=await tx.query('select actor_id::text as actor from '+ns+"industrial_assignments where format_id=$1 and actor_id=$2 and responsibility='controller' and revoked_at is null and capabilities @> ARRAY['review']::text[] for share",[format,reviewer]);
      if(active.rows.length!==1||active.rows[0].actor!==reviewer)return await abort('unverified');
      if(!evidence)return await abort('unverified');
      proofRef=verifiedIndustrialProof(b,await evidence.verify(tx,loaded.document,b));
      if(!proofRef)return await abort('unverified');
     }else{
      if(!validIndustrialDecisionReason(cmd.reason))return await abort('invalid');
      reason=cmd.reason;
     }
    }else throw Error('unexpected action');
    const next=sequence+1;
    requireOne((await tx.query('insert into '+ns+'industrial_events(format_id,sequence,revision,state,actor_id,legacy_digest,digest,proof_ref,reason) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning sequence',[format,next,revision,target,actor,b.legacyDigest,b.digest,proofRef,reason])).rows);
    if(review)requireOne((await tx.query('insert into '+ns+'industrial_reviews(format_id,revision,controller,event_sequence,legacy_digest,digest,decision,reason) values($1,$2,$3,$4,$5,$6,$7,$8) returning review_id',[format,revision,actor,next,b.legacyDigest,b.digest,review.decision,review.reason])).rows);
    requireOne((await tx.query('update '+ns+'industrial_dossiers set sequence=$2,state=$3 where format_id=$1 and sequence=$4 returning sequence',[format,next,target,expected])).rows);
    requireOne((await tx.query('insert into '+ns+'industrial_receipts(actor_id,format_id,command_id,fingerprint,event_sequence) values($1,$2,$3,$4,$5) returning event_sequence',[actor,format,cmd.commandId,fingerprint,next])).rows);
    if(!await session.checkVerifiedActor(tx,actor))return await abort('denied');
    await tx.query('COMMIT');return receipt(format,next,revision,false,target);
   }
   if(submitting){
    if(state!=='draft'||revision<1)return await abort('conflict');
    const prev=await tx.query('select draft,draft_digest from '+ns+'industrial_revisions where format_id=$1 and revision=$2',[format,revision]);
    requireOne(prev.rows);
    const binding=prepareIndustrialSubmission(format,revision,prev.rows[0].draft,prev.rows[0].draft_digest);
    if(!binding)return await abort('invalid');
    const next=sequence+1;
    requireOne((await tx.query('insert into '+ns+"industrial_events(format_id,sequence,revision,state,actor_id,legacy_digest,digest) values($1,$2,$3,'submitted',$4,$5,$6) returning sequence",[format,next,revision,actor,binding.legacyDigest,binding.digest])).rows);
    requireOne((await tx.query('update '+ns+"industrial_dossiers set sequence=$2,state='submitted' where format_id=$1 and sequence=$3 returning sequence",[format,next,expected])).rows);
    requireOne((await tx.query('insert into '+ns+'industrial_receipts(actor_id,format_id,command_id,fingerprint,event_sequence) values($1,$2,$3,$4,$5) returning event_sequence',[actor,format,cmd.commandId,fingerprint,next])).rows);
    if(!await session.checkVerifiedActor(tx,actor))return await abort('denied');
    await tx.query('COMMIT');return receipt(format,next,revision,false,'submitted');
   }
   if(revision>=1024)return await abort('unavailable');
   if(!draft)throw Error('missing draft');
   let contributors:string[]=[actor];
   if(state==='draft'||state==='rejected'){
    const prev=await tx.query('select contributors::text[] as contributors,draft,draft_digest from '+ns+'industrial_revisions where format_id=$1 and revision=$2',[format,revision]);
    requireOne(prev.rows);const people=prev.rows[0].contributors;
    if(!Array.isArray(people)||people.length===0||!people.every(uuid))throw Error('invalid contributor history');
    contributors=[...new Set([...people,actor])].sort();
    if(technical){const before=parseDraft(prev.rows[0].draft);if(draftFingerprint(before)!==prev.rows[0].draft_digest)throw Error('invalid draft history');draft=mergeTechnicalDraftPatch(before,draft);}
   }
   const next=sequence+1,rev=revision+1;
   requireOne((await tx.query('insert into '+ns+'industrial_revisions(format_id,revision,draft,draft_digest,author,contributors) values($1,$2,$3::jsonb,$4,$5,$6::uuid[]) returning revision',[format,rev,JSON.stringify(draft),draftFingerprint(draft),actor,contributors])).rows);
   requireOne((await tx.query('insert into '+ns+"industrial_events(format_id,sequence,revision,state,actor_id) values($1,$2,$3,'draft',$4) returning sequence",[format,next,rev,actor])).rows);
   requireOne((await tx.query('update '+ns+"industrial_dossiers set sequence=$2,revision=$3,state='draft' where format_id=$1 and sequence=$4 returning sequence",[format,next,rev,expected])).rows);
   requireOne((await tx.query('insert into '+ns+'industrial_receipts(actor_id,format_id,command_id,fingerprint,event_sequence) values($1,$2,$3,$4,$5) returning event_sequence',[actor,format,cmd.commandId,fingerprint,next])).rows);
   if(!await session.checkVerifiedActor(tx,actor))return await abort('denied');
    await tx.query('COMMIT');return receipt(format,next,rev,false);
  }catch{
   destroy=true;if(tx){try{await tx.query('ROLLBACK');}catch{/* uncertain outcome; no retry */}}
   return error('unavailable');
  }finally{if(tx){try{await tx.release(destroy);}catch{/* release is not a retry or evidence of persistence */}}}
 }};
}

/** Private candidate read projection for the existing Dashboard contract. Same
 * required transaction-scoped session port; no real provider, route or grants. */
export function createIndustrialPgAdminReadPort(pool:IndustrialDraftPool,session:IndustrialDraftSession){
 const pager=new ReadPager();
 const states:readonly State[]=['draft','submitted','approved','rejected','withdrawn'];
 const stateOk=(s:unknown):s is State=>typeof s==='string'&&states.includes(s as State);
 const readSummary=(r:Record<string,unknown>):Summary=>{
  if(!formatIdOk(r.format_id)||!bounded(r.sequence,1,4096)||!bounded(r.revision,1,1024)||r.revision>r.sequence||!stateOk(r.state))throw Error('invalid summary');
  return Object.freeze({formatId:r.format_id,sequence:r.sequence,revision:r.revision,state:r.state,orderable:false});
 };
 const run=async<T>(credential:unknown,fn:(tx:IndustrialDraftConnection,actor:string)=>Promise<ReadResult<T>>):Promise<ReadResult<T>>=>{
  let tx:IndustrialDraftConnection|undefined;let destroy=false;
  try{
   tx=await pool.connect();await tx.query('BEGIN');
   const actor=await session.lockVerifiedActor(tx,credential);
   const result=uuid(actor)?await fn(tx,actor):readError('denied');
   if(result.ok&&(!uuid(actor)||!await session.checkVerifiedActor(tx,actor))){await tx.query('ROLLBACK');return readError('denied');}
   await tx.query(result.ok?'COMMIT':'ROLLBACK');return result;
  }catch{destroy=true;if(tx){try{await tx.query('ROLLBACK');}catch{/* fail closed */}}return readError('unavailable');}
  finally{if(tx){try{await tx.release(destroy);}catch{/* no retries */}}}
 };
 // Same lock ordering as the existing write port: dossier then assignment.
 const authorized=async(tx:IndustrialDraftConnection,actor:string,id:string,cap:string):Promise<Record<string,unknown>|null>=>{
  const d=await tx.query('select format_id,sequence,revision,state from '+ns+'industrial_dossiers where format_id=$1 for share',[id]);
  if(d.rows.length!==1)return null;
  const caps=cap==='read_summary'?['read_summary']:['read_summary',cap];
  const a=await tx.query('select actor_id::text as actor from '+ns+'industrial_assignments where format_id=$1 and actor_id=$2 and revoked_at is null and capabilities @> $3::text[] for share',[id,actor,caps]);
  return a.rows.length===1&&a.rows[0].actor===actor?d.rows[0]:null;
 };
 return {
  async list(credential:unknown,input:unknown):Promise<ReadResult<Page<Summary>>>{
   const q=parseList(input);if(!q)return readError('invalid');
   return run(credential,async(tx,actor)=>{
    // Bound candidate scope; refuse rather than truncate the cursor's visible set.
    const candidates=await tx.query('select d.format_id from '+ns+'industrial_dossiers d join '+ns+"industrial_assignments a on a.format_id=d.format_id where a.actor_id=$1 and a.revoked_at is null and a.capabilities @> ARRAY['read_summary']::text[] and d.sequence>0 and position($2 in d.format_id)>0 and ($3::text is null or d.state=$3) order by d.format_id limit 257",[actor,q.query,q.state]);
    if(candidates.rows.length>256)return readError('unavailable');
    const rows:Summary[]=[];
    for(const candidate of candidates.rows){
     if(!formatIdOk(candidate.format_id))throw Error('invalid format');
     const r=await authorized(tx,actor,candidate.format_id,'read_summary');
     if(!r)return readError('conflict');
     const item=readSummary(r);
     if(item.formatId.includes(q.query)&&(q.state===null||q.state===item.state))rows.push(item);
    }
    return pager.page(rows,q,['pg-list',actor,q.query,q.state]);
   });
  },
  async detail(credential:unknown,formatId:unknown,section:unknown):Promise<ReadResult<Detail>>{
   if(!formatIdOk(formatId)||typeof section!=='string'||!['summary','technical','commercial','evidence'].includes(section))return readError('invalid');
   const sec=section as ReadSection;
   return run(credential,async(tx,actor)=>{
    const r=await authorized(tx,actor,formatId,'read_'+sec);if(!r)return readError('denied');
    if(r.sequence===0)return readError('missing');
    const summary=readSummary(r);
    if(sec==='summary')return readOk({summary,section:sec,data:Object.freeze({})});
    const rev=await tx.query('select draft,draft_digest from '+ns+'industrial_revisions where format_id=$1 and revision=$2',[formatId,summary.revision]);
    const ev=await tx.query('select state,revision,legacy_digest,digest from '+ns+'industrial_events where format_id=$1 and sequence=$2',[formatId,summary.sequence]);
    requireOne(rev.rows);requireOne(ev.rows);
    const draft=parseDraft(rev.rows[0].draft),e=ev.rows[0];
    if(draftFingerprint(draft)!==rev.rows[0].draft_digest||e.state!==summary.state||e.revision!==summary.revision)throw Error('invalid history');
    let legacyDigest:string|null=null,digest:string|null=null;
    if(summary.state!=='draft'){
     const b=prepareIndustrialSubmission(formatId,summary.revision,draft,rev.rows[0].draft_digest);
     if(!b||b.legacyDigest!==e.legacy_digest||b.digest!==e.digest)throw Error('invalid binding');
     legacyDigest=b.legacyDigest;digest=b.digest;
    }else if(e.legacy_digest!==null||e.digest!==null)throw Error('invalid draft event');
    return readOk(project({formatId,sequence:summary.sequence,revision:summary.revision,state:summary.state,draft,legacyDigest,digest},sec));
   });
  },
  async history(credential:unknown,formatId:unknown,input:unknown):Promise<ReadResult<Page<HistoryRow>>>{
   const q=parsePage(input);if(!formatIdOk(formatId)||!q)return readError('invalid');
   return run(credential,async(tx,actor)=>{
    const r=await authorized(tx,actor,formatId,'read_history');if(!r)return readError('denied');
    if(r.sequence===0)return readError('missing');
    const summary=readSummary(r);
    const events=await tx.query('select sequence,revision,state from '+ns+'industrial_events where format_id=$1 order by sequence limit 4097',[formatId]);
    if(events.rows.length!==summary.sequence)throw Error('invalid event count');
    const rows:HistoryRow[]=events.rows.map((e,i)=>{
     if(e.sequence!==i+1||!bounded(e.revision,1,1024)||e.revision>i+1||!stateOk(e.state))throw Error('invalid event');
     return Object.freeze({sequence:i+1,revision:e.revision,state:e.state});
    });
    const last=rows[rows.length-1];if(last.revision!==summary.revision||last.state!==summary.state)throw Error('invalid event head');
    return pager.page(rows,q,['pg-history',actor,formatId]);
   });
  }
 };
}
