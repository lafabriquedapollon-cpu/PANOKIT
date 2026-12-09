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
