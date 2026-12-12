import {parseDraft,draftFingerprint,parseTechnicalDraftPatch,mergeTechnicalDraftPatch,prepareIndustrialSubmission} from './industrial-management';
import {parseIndustrialCommand,parseTechnicalDraftCommand,industrialCommandFingerprint,type CommandResult,type IndustrialWriteTransactionPort} from './industrial-write-contract';

/** Unwired candidate for the approved private schema. Full edit, scoped technical patch and submission only.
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
}
const ns='panokit_industrial_private.';
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const bounded=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const error=(reason:Extract<CommandResult,{ok:false}>['reason']):CommandResult=>({ok:false,reason});
const receipt=(formatId:string,sequence:number,revision:number,replayed:boolean,state:'draft'|'submitted'='draft'):CommandResult=>({ok:true,receipt:{formatId,sequence,revision,state,orderable:false},replayed});
const requireOne=(rows:Record<string,unknown>[])=>{if(rows.length!==1)throw Error('unexpected row count');};

export function createIndustrialPgDraftPort(pool:IndustrialDraftPool,session:IndustrialDraftSession):IndustrialWriteTransactionPort{
 return {async execute(credential,raw){
  let cmd;let draft;
  try{cmd=parseIndustrialCommand(raw)??parseTechnicalDraftCommand(raw);if(!cmd)return error('invalid');if(cmd.action!=='edit'&&cmd.action!=='edit_technical'&&cmd.action!=='submit')return error('unavailable');if(cmd.action!=='submit')draft=cmd.action==='edit_technical'?parseTechnicalDraftPatch(cmd.draft):parseDraft(cmd.draft);}catch{return error('invalid');}
  const technical=cmd.action==='edit_technical',submitting=cmd.action==='submit',target=submitting?'submitted':'draft';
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
   const auth=await tx.query('select actor_id::text as actor from '+ns+"industrial_assignments where format_id=$1 and actor_id=$2 and responsibility='contributor' and revoked_at is null and capabilities @> $3::text[] for share",[format,actor,submitting?['submit']:technical?['replace_technical']:['replace_technical','replace_commercial','replace_evidence']]);
   if(auth.rows.length!==1||auth.rows[0].actor!==actor)return await abort('denied');
   // Authorization is required even for historical replay.
   const prior=await tx.query('select r.fingerprint,e.sequence,e.revision,e.state,e.actor_id::text as actor from '+ns+'industrial_receipts r join '+ns+'industrial_events e on e.format_id=r.format_id and e.sequence=r.event_sequence where r.actor_id=$1 and r.format_id=$2 and r.command_id=$3',[actor,format,cmd.commandId]);
   if(prior.rows.length>1)throw Error('duplicate receipt');
   if(prior.rows.length===1){
    const r=prior.rows[0];if(r.fingerprint!==fingerprint)return await abort('conflict');
    if(r.actor!==actor||r.state!==target||r.sequence!==expected+1||!bounded(r.sequence,1,4096)||!bounded(r.revision,1,1024)||r.revision>r.sequence)throw Error('invalid receipt');
    await tx.query('COMMIT');return receipt(format,r.sequence,r.revision,true,target);
   }
   const {sequence,revision,state}=dossiers.rows[0];
   if(!bounded(sequence,0,4096)||!bounded(revision,0,1024)||revision>sequence||!(sequence===0?revision===0&&state===null:revision>0&&['draft','submitted','approved','rejected','withdrawn'].includes(String(state))))throw Error('invalid dossier');
   if(sequence!==expected||state==='submitted'||(technical&&state!==null&&state!=='draft'&&state!=='rejected'))return await abort('conflict');
   if(sequence>=4096)return await abort('unavailable');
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
   await tx.query('COMMIT');return receipt(format,next,rev,false);
  }catch{
   destroy=true;if(tx){try{await tx.query('ROLLBACK');}catch{/* uncertain outcome; no retry */}}
   return error('unavailable');
  }finally{if(tx){try{await tx.release(destroy);}catch{/* release is not a retry or evidence of persistence */}}}
 }};
}
