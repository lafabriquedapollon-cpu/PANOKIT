// LAB only. Evaluate trusted server metadata, not client-provided policy.
// Times are integer UTC epoch milliseconds supplied by a trusted clock.
// No legal duration is chosen here, and no storage deletion is performed.
const timestamp=v=>Number.isSafeInteger(v)&&v>=0;
const count=v=>Number.isSafeInteger(v)&&v>=0;
const unavailable=()=>Object.freeze({status:'invalid',retentionAllowsRead:false,purgeCandidate:false});
export function evaluateRetention(state,retainUntil,now,legalHold,activeReferences,activeReadLeases){
 if(!['quarantine','ready','revoked'].includes(state)||
  !timestamp(retainUntil)||!timestamp(now)||typeof legalHold!=='boolean'||
  !count(activeReferences)||!count(activeReadLeases))return unavailable();
 const expired=now>=retainUntil;
 return Object.freeze({
  status:expired?'expired':state,
  // Not an authorization grant: access requires independent role/order/session checks.
  retentionAllowsRead:state==='ready'&&!expired,
  // A candidate is not authorization to delete. The eventual worker must lock
  // and recheck current references, holds and leases before any storage action.
  purgeCandidate:expired&&!legalHold&&activeReferences===0&&activeReadLeases===0
 });
}
