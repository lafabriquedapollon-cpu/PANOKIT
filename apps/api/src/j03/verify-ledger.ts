/** OFFLINE REVIEW ONLY. Never an authority, storage adapter, restore writer or API.
 * Replays the exact D1-A model with synthetic historical actors/proof references.
 * No actual evidence, authorization, timestamp or checkpoint authenticity is certified.
 */
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { IndustrialManagementModel, type Action, type Role, type Result } from './industrial-management';

type Obj = Record<string, unknown>;
type Verdict = Readonly<{status:'structure_consistent';events:number;revisions:number}|{status:'rejected';reason:'invalid'|'limit'|'checkpoint_mismatch'|'inconsistent'}>;
const reject=(reason:Extract<Verdict,{status:'rejected'}>['reason']):Verdict=>Object.freeze({status:'rejected',reason});
const obj=(x:unknown):x is Obj=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:unknown,keys:string[]):x is Obj=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const id=(x:unknown):x is string=>typeof x==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(x);
const actor=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const hex=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const sha=(s:string)=>createHash('sha256').update(s,'utf8').digest('hex');
const roles:Record<Action,Role>={edit:'editor',submit:'editor',approve:'approver',reject:'approver',withdraw:'revoker',inspect:'reader'};
const stateAction:Record<string,Action>={draft:'edit',submitted:'submit',approved:'approve',rejected:'reject',withdrawn:'withdraw'};
// Anchor MUST be independently authenticated by the future recovery coordinator.
// This verifier checks its binding only; an attacker who supplies both inputs can rewrite history.
export function verifyOfflineLedger(serialized:unknown,checkpoint:unknown):Verdict {
  try {
    if(typeof serialized!=='string'||!exact(checkpoint,['formatId','sequence','sha256'])||!id(checkpoint.formatId)||typeof checkpoint.sequence!=='number'||!Number.isSafeInteger(checkpoint.sequence)||checkpoint.sequence<1||checkpoint.sequence>4096||!hex(checkpoint.sha256))return reject('invalid');
    if(Buffer.byteLength(serialized,'utf8')>16*1024*1024)return reject('limit');
    if(sha(serialized)!==checkpoint.sha256)return reject('checkpoint_mismatch');
    const raw:unknown=JSON.parse(serialized);
    // Compact JSON export contract: rejects duplicate keys, ambiguous numeric encodings and extra whitespace.
    if(JSON.stringify(raw)!==serialized||!exact(raw,['schema','formatId','head','revisions','events'])||raw.schema!=='panokit-j03-ledger-review-v1'||!id(raw.formatId)||!exact(raw.head,['sequence','revision','state'])||!Array.isArray(raw.events)||!Array.isArray(raw.revisions))return reject('invalid');
    const formatId=raw.formatId, events:unknown[]=raw.events, revisions:unknown[]=raw.revisions;
    if(formatId!==checkpoint.formatId||raw.head.sequence!==checkpoint.sequence)return reject('checkpoint_mismatch');
    if(events.length>4096||revisions.length>1024)return reject('limit');
    if(!events.length||!revisions.length||raw.head.sequence!==events.length)return reject('inconsistent');
    // Roles here are labels reconstructed from claimed events, NOT verified historical permissions.
    // A proof reference is replayed ONLY to check the historical data structure, never authenticated.
    let active:Obj|null=null;
    let activeAction:Action|null=null;
    const token=Symbol('offline-replay');
    const model=new IndustrialManagementModel({authorize(c,a,f){
      if(c!==token||f!==formatId||!active||!actor(active.actor)||a!==activeAction)return null;
      return {actorId:active.actor,role:roles[a],action:a,formatId:f};
    }},{verify(_doc,b){return activeAction==='approve'&&active&&actor(active.proofRef)?{...b,verified:true,proofRef:active.proofRef}:null;}});
    let revisionIndex=0;
    for(let i=0;i<events.length;i++){
      const e=events[i];
      if(!exact(e,['sequence','revision','state','actor','legacyDigest','digest','proofRef','reason'])||e.sequence!==i+1||!actor(e.actor)||typeof e.state!=='string'||!Object.hasOwn(stateAction,e.state))return reject('inconsistent');
      active=e;activeAction=stateAction[e.state];
      let result:Result;
      if(activeAction==='edit'){
        const r=revisions[revisionIndex++];
        if(!exact(r,['revision','draft','draftDigest','author','contributors'])||r.revision!==revisionIndex||e.revision!==r.revision||!hex(r.draftDigest)||r.author!==e.actor||!Array.isArray(r.contributors))return reject('inconsistent');
        result=model.saveDraft(token,formatId,i,r.draft);
      } else if(activeAction==='submit')result=model.transition(token,formatId,i,'submit');
      else if(activeAction==='approve'||activeAction==='reject'||activeAction==='withdraw'){
        const binding={revision:e.revision,legacyDigest:e.legacyDigest,digest:e.digest};
        result=activeAction==='approve'?model.transition(token,formatId,i,activeAction,binding):model.transition(token,formatId,i,activeAction,binding,e.reason);
      }else return reject('inconsistent');
      if(!result.ok||result.value.revision!==e.revision||result.value.sequence!==e.sequence||result.value.state!==e.state)return reject('inconsistent');
    }
    if(revisionIndex!==revisions.length)return reject('inconsistent');
    active={actor:'OFFLINE_READER'};activeAction='inspect';
    const history=model.history(token,formatId), head=model.inspect(token,formatId);
    if(!history||!head.ok||!isDeepStrictEqual(history.revisions,revisions)||!isDeepStrictEqual(history.events,events)||!isDeepStrictEqual(raw.head,{sequence:head.value.sequence,revision:head.value.revision,state:head.value.state}))return reject('inconsistent');
    return Object.freeze({status:'structure_consistent',events:events.length,revisions:revisions.length});
  }catch{return reject('invalid');}
}
