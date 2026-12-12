// Isolated adapter contract tests; not PG or hosted Auth qualification.
const assert = require('node:assert/strict');
const {createIndustrialNativeSessionGuard}=require(process.argv[2]);
const u='11111111-1111-4111-8111-111111111111',s='22222222-2222-4222-8222-222222222222';
const ok={userId:u,sessionId:s,aal:'aal2',userActive:true,sessionActive:true,nowMs:'1700000000000',validUntilMs:'1700000001000'};
let passed=0;
function tx(results){return {calls:[],async query(q,p){this.calls.push({q,p});const next=results.shift();if(next instanceof Error)throw next;return {rows:next};}};}
const valid=(r=ok)=>[[{singleton:true}],[{user_id:u}],[{session_id:s}],[r]];
async function run(name,fn){await fn();passed++;console.log('NATIVE_ADAPTER '+JSON.stringify({name,status:'PASS'}));}
(async()=>{
const g=createIndustrialNativeSessionGuard();
await run('exact AUTH-01 output and lock order',async()=>{const c=tx(valid());const r=await g.lockCurrent(c,u,s);assert.deepEqual(r,{...ok,nowMs:Number(ok.nowMs),validUntilMs:Number(ok.validUntilMs)});assert(Object.isFrozen(r));assert.equal(c.calls.length,4);for(const call of c.calls.slice(0,3))assert.match(call.q,/for share$/);assert.match(c.calls[3].q,/clock_timestamp\(\)/);assert.deepEqual(c.calls[2].p,[s,u]);});
await run('invalid UUIDs no SQL',async()=>{const c=tx([]);assert.equal(await g.lockCurrent(c,'invalid',s),null);assert.equal(c.calls.length,0);});
await run('disabled policy',async()=>{const c=tx([[]]);assert.equal(await g.lockCurrent(c,u,s),null);assert.equal(c.calls.length,1);});
await run('missing user',async()=>{const c=tx([[{singleton:true}],[]]);assert.equal(await g.lockCurrent(c,u,s),null);});
await run('missing or wrong session',async()=>{for(const r of [[],[{session_id:u}]])assert.equal(await g.lockCurrent(tx([[{singleton:true}],[{user_id:u}],r]),u,s),null);});
for(const [name,r] of [['ban',{userActive:false}],['revoked or unknown mode',{sessionActive:false}],['mismatch',{userId:s}],['wrong AAL',{aal:'aal3'}],['expired',{validUntilMs:ok.nowMs}],['malformed clock',{nowMs:'Infinity'}],['unsafe clock',{nowMs:'9007199254740992'}]])await run(name,async()=>assert.equal(await g.lockCurrent(tx(valid({...ok,...r})),u,s),null));
await run('SQL error propagates to existing transaction rollback',async()=>assert.rejects(()=>g.lockCurrent(tx([new Error('TEST_ONLY SQL error')]),u,s),/TEST_ONLY SQL error/));
await run('each recheck obtains fresh database clock and policy',async()=>{const c=tx([...valid(),...valid({...ok,sessionActive:false})]);assert(await g.lockCurrent(c,u,s));assert.equal(await g.lockCurrent(c,u,s),null);assert.equal(c.calls.length,8);});
assert.equal(passed,14);console.log('NATIVE_ADAPTER_RESULT '+JSON.stringify({passed,failed:0,notRun:0,postgres:false,hostedAuth:false}));
})().catch(e=>{console.error(e);process.exitCode=1;});
