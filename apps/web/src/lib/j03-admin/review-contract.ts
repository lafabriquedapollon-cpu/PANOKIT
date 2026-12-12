import {parseSummary,type Summary,type State} from './read-model';
export type ReviewAction='submit'|'approve'|'reject'|'withdraw';
export type ReviewReason='invalid'|'denied'|'conflict'|'unverified'|'unavailable';
export type ReviewResult<T>={ok:true;value:T}|{ok:false;reason:ReviewReason};
export type ReviewSnapshot={summary:Summary;actions:ReviewAction[]};
export type ReviewRequest={formatId:string;expectedSequence:number;commandId:string;action:ReviewAction;reason?:string};
export interface LabReviewPort{open(formatId:string):Promise<unknown>;execute(input:ReviewRequest):Promise<unknown>}
const transitions:Record<ReviewAction,readonly [State,State]>={submit:['draft','submitted'],approve:['submitted','approved'],reject:['submitted','rejected'],withdraw:['approved','withdrawn']};
const reasons=['invalid','denied','conflict','unverified','unavailable'];
const actions=Object.keys(transitions);
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&'value'in d&&d.enumerable;});
const fail=():never=>{throw Error('invalid review projection');};
export function parseReview(v:unknown,p:Summary):ReviewSnapshot{
 if(!exact(v,['summary','actions'])||!Array.isArray(v.actions)||v.actions.length>2||Object.keys(v.actions).length!==v.actions.length)return fail();
 const s=parseSummary(v.summary);if(s.formatId!==p.formatId||s.sequence!==p.sequence||s.revision!==p.revision||s.state!==p.state)return fail();
 const a=Array.from(v.actions,k=>{if(typeof k!=='string'||!actions.includes(k)||transitions[k as ReviewAction][0]!==s.state)return fail();return k as ReviewAction;});
 if(new Set(a).size!==a.length)return fail();return {summary:s,actions:a};
}
export const validReason=(s:string)=>s.length>0&&s.length<=500&&s.trim()===s&&!/[\p{Cc}\p{Cf}]/u.test(s);
export function reviewReceipt(v:unknown,p:Summary,action:ReviewAction):Summary{const s=parseSummary(v);if(p.state!==transitions[action][0]||s.formatId!==p.formatId||s.revision!==p.revision||s.sequence!==p.sequence+1||s.state!==transitions[action][1])return fail();return s;}
export function reviewResult<T>(v:unknown,parse:(v:unknown)=>T):ReviewResult<T>{try{if(exact(v,['ok','value'])&&v.ok===true)return {ok:true,value:parse(v.value)};if(exact(v,['ok','reason'])&&v.ok===false&&typeof v.reason==='string'&&reasons.includes(v.reason))return {ok:false,reason:v.reason as ReviewReason};}catch{/* fail closed */}return {ok:false,reason:'unavailable'};}

/** Client-side confirmation only. A receipt is not a verified decision.
 * Existing port remains the sole transport; no new permission or authority. */
export async function executeAndReopenReview(port:LabReviewPort,snapshot:ReviewSnapshot,commandId:string,action:ReviewAction,reason?:string):Promise<ReviewResult<ReviewSnapshot>>{
 let prior:ReviewSnapshot,request:ReviewRequest;
 try{
  const summary=parseSummary(snapshot.summary);
  prior=parseReview(snapshot,summary);
  const needsReason=action==='reject'||action==='withdraw';
  if(!prior.actions.includes(action)||summary.sequence>=Number.MAX_SAFE_INTEGER||typeof commandId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(commandId)||(needsReason?(typeof reason!=='string'||!validReason(reason)):reason!==undefined))return {ok:false,reason:'invalid'};
  request={formatId:summary.formatId,expectedSequence:summary.sequence,commandId,action,...(needsReason?{reason}:{})};
 }catch{return {ok:false,reason:'invalid'};}
 try{
  const receipt=reviewResult(await port.execute(request),v=>reviewReceipt(v,prior.summary,action));
  if(!receipt.ok)return receipt;
  const read=reviewResult(await port.open(prior.summary.formatId),v=>{
   if(!exact(v,['summary','actions']))return fail();
   const current=parseSummary(v.summary);
   if(current.formatId!==receipt.value.formatId)return fail();
   return parseReview(v,current);
  });
  if(!read.ok)return {ok:false,reason:read.reason==='denied'||read.reason==='conflict'?read.reason:'unavailable'};
  if(read.value.summary.sequence>receipt.value.sequence)return {ok:false,reason:'conflict'};
  return reviewResult({ok:true,value:read.value},v=>parseReview(v,receipt.value));
 }catch{return {ok:false,reason:'unavailable'};}
}
