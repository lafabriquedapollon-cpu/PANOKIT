import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {startNotificationBroker} from './notification-ui-broker.mjs';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const gate=()=>{let release;const wait=new Promise(r=>release=r);return {wait,release};};
const empty={rows:[],bounded:100};
export async function qualifyBrokerHardening(check){
 let reader=async()=>empty,reads=0;
 const broker=await startNotificationBroker(async(b,signal)=>{reads++;return reader(b,signal);});
 const req=(id,role='adm',signal=AbortSignal.timeout(8000))=>fetch(broker.baseUrl+'/j11-lab/data/'+role,{headers:{cookie:'panokit_j11_lab='+id},signal});
 const slots=[];
 try{
  for(let i=0;i<32;i++)slots.push(broker.issue('adm',{},100));
  assert.throws(()=>broker.issue('adm',{}));check('d2-live-cap',true);
  await sleep(130);
  const fresh=broker.issue('adm',{});check('d2-expired-slots-recycled',typeof fresh==='string');
  check('d2-expired-cookie-denied',(await req(slots[0])).status===403);
  check('d2-cross-role-denied',(await req(fresh,'client')).status===403);
  check('d2-valid-double-read',(await req(fresh)).status===200&&reads===2);
  let entered=gate(),finished=gate(),cancelled=false;
  reader=async(b,signal)=>{entered.release();try{await new Promise((_,reject)=>{const stop=()=>{cancelled=true;reject(Error('cancelled'));};if(signal.aborted)stop();else signal.addEventListener('abort',stop,{once:true});});}finally{finished.release();}};
  let start=performance.now(),pending=req(fresh);await entered.wait;
  const timeout=await pending,elapsed=performance.now()-start;await finished.wait;
  check('d2-timeout-fail-closed',timeout.status===503&&elapsed>=4800&&elapsed<7500&&Object.keys(await timeout.json()).sort().join('|')==='manufacturable|scope|status');
  check('d2-timeout-cancelled-reader',cancelled);
  reader=async()=>empty;check('d2-slot-reusable-after-settle',(await req(fresh)).status===200);
  entered=gate();finished=gate();cancelled=false;
  reader=async(b,signal)=>{entered.release();try{await new Promise((_,reject)=>{const stop=()=>{cancelled=true;reject(Error('cancelled'));};if(signal.aborted)stop();else signal.addEventListener('abort',stop,{once:true});});}finally{finished.release();}};
  pending=req(fresh);await entered.wait;broker.revoke(fresh);
  check('d2-revoke-inflight-denied',(await pending).status===403);await finished.wait;check('d2-revoke-aborts',cancelled);
  const next=broker.issue('adm',{});
  entered=gate();finished=gate();cancelled=false;
  const client=new AbortController();pending=req(next,'adm',client.signal);const rejected=pending.then(()=>false,()=>true);
  await entered.wait;client.abort();check('d2-client-disconnect',await rejected);await finished.wait;check('d2-disconnect-aborts',cancelled);
  broker.revoke(next);
  // A reader that ignores cancellation must continue to occupy its capacity slot.
  entered=gate();const release=gate();
  reader=async()=>{entered.release();await release.wait;return empty;};
  const held=broker.issue('adm',{});pending=req(held);await entered.wait;
  const slow=await pending;check('d2-uncooperative-deadline',slow.status===503);
  check('d2-uncooperative-no-overlap',(await req(held)).status===503);
  release.release();await sleep(50);
  reader=async()=>empty;check('d2-uncooperative-recovery',(await req(held)).status===200);
  broker.revoke(held);
 }finally{await broker.close();}
 await qualifyBrokerExtended(check);
}

async function qualifyBrokerExtended(check){
 let reader=async()=>empty;
 const broker=await startNotificationBroker((b,s)=>reader(b,s));
 const req=(id,opts={})=>fetch(broker.baseUrl+'/j11-lab/data/adm',{...opts,headers:{cookie:'panokit_j11_lab='+id,...opts.headers},signal:AbortSignal.timeout(10000)});
 const cleanups=[],pending=[];
 const track=p=>{pending.push(p);void p.catch(()=>{});return p;};
 try{
  const id=broker.issue('adm',{});
  let calls=0;
  reader=async()=>{calls++;await sleep(2800);return empty;};
  const start=performance.now(),res=await req(id),elapsed=Math.round(performance.now()-start);
  check('d2-shared-budget-two-reads',calls===2&&res.status===503&&elapsed>=4800&&elapsed<7200);
  check('d2-timeout-no-data',Object.keys(await res.json()).sort().join('|')==='manufacturable|scope|status');
  await sleep(800);
  reader=async()=>empty;
  check('d2-timeout-clean-recovery',(await req(id)).status===200);
  check('d2-http-write-denied',(await req(id,{method:'POST'})).status===403);
  check('d2-cross-origin-denied',(await req(id,{headers:{origin:'http://invalid.local'}})).status===403);
  reader=async()=>({...empty,secret:'synthetic'});
  check('d2-unexpected-fields-denied',(await req(id)).status===503);
  broker.revoke(id);
  const entered=gate();let aborted=false;
  reader=async(b,s)=>{entered.release();await new Promise((_,reject)=>{const stop=()=>{aborted=true;reject(Error('aborted'));};if(s.aborted)stop();else s.addEventListener('abort',stop,{once:true});});};
  const exp=broker.issue('adm',{},1500),expiring=track(req(exp));
  await Promise.race([entered.wait,sleep(1000).then(()=>{throw Error('expiry reader did not enter');})]);
  check('d2-expiry-in-flight-denied',(await expiring).status===403);
  check('d2-expiry-in-flight-cancelled',aborted);
  // A frozen wall clock deterministically reproduces the old timer/TTL disagreement.
  const wallNow=Date.now,clockEntered=gate();let clockCancelled=false;
  reader=async(b,s)=>{clockEntered.release();await new Promise((_,reject)=>{const stop=()=>{clockCancelled=true;reject(Error('aborted'));};if(s.aborted)stop();else s.addEventListener('abort',stop,{once:true});});};
  try{
   const frozen=wallNow();Date.now=()=>frozen;
   const clockSid=broker.issue('adm',{},500),clockReq=track(req(clockSid));
   await Promise.race([clockEntered.wait,sleep(400).then(()=>{throw Error('clock probe did not enter');})]);
   const clockRes=await clockReq;
   check('d2-expiry-wall-clock-independent',clockRes.status===403&&clockCancelled&&Object.keys(await clockRes.json()).sort().join('|')==='manufacturable|scope|status');
   check('d2-expired-clock-cookie-denied',(await req(clockSid)).status===403);
  }finally{Date.now=wallNow;}
  const ids=Array.from({length:32},()=>broker.issue('adm',{}));
  let active=0,peak=0;const all=gate(),released=gate();cleanups.push(released.release);
  reader=async()=>{active++;peak=Math.max(peak,active);if(active===32)all.release();try{await released.wait;return empty;}finally{active--;}};
  const running=ids.map(x=>track(req(x)));
  await Promise.race([all.wait,sleep(3000).then(()=>{throw Error('capacity not reached');})]);
  check('d2-32-distinct-inflight',active===32);
  ids.forEach(x=>broker.revoke(x));
  const replies=await Promise.all(running);
  check('d2-32-revoked-no-data',replies.every(x=>x.status===403));
  const fresh=broker.issue('adm',{});
  check('d2-global-cap-retains-unsettled',(await req(fresh)).status===503&&active===32&&peak===32);
  released.release();await sleep(100);
  reader=async()=>empty;
  check('d2-global-cap-recovers',(await req(fresh)).status===200&&active===0);
  broker.revoke(fresh);
  check('d2-revoked-cookie-no-access',(await req(fresh)).status===403);
  console.log('J11_D2_EXTENDED '+JSON.stringify({scope:'synthetic broker LAB',elapsedMs:elapsed,peak}));
 }finally{for(const release of cleanups)release();await broker.close();await Promise.allSettled(pending);}
}
