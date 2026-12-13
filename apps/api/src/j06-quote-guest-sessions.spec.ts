import { test } from 'node:test';
import { deepStrictEqual as eq, strictEqual as equal, rejects, throws, match, notEqual } from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createQualificationGuestSessions } from './j06/quote-guest-sessions';
const identity={database:'qualification_test',role:'qualification_test_role'};
const actual={login:identity.role,role:identity.role,db:identity.database,superuser:false,bypassrls:false,createrole:false,createdb:false,replication:false};
const token='1'.repeat(64),owner=createHash('sha256').update('panokit:j06:qualification-session:v1:').update(token).digest('hex');
const hash=(t:string)=>createHash('sha256').update('panokit:j06:qualification-session:v1:').update(t).digest('hex');
type Reply={rows:Record<string,unknown>[];command:string};
function fixture(override?:(sql:string,args:unknown[])=>Reply|undefined){
  const calls:{sql:string;args:unknown[]}[]=[];let closes=0;
  const client={async query(sql:string,args:unknown[]=[]):Promise<Reply>{
    calls.push({sql,args});const response=override?.(sql,args);if(response)return response;
    if(sql.startsWith('select session_user'))return {command:'SELECT',rows:[actual]};
    if(sql.startsWith('insert'))return {command:'INSERT',rows:[{session_hash:args[0]}]};
    if(sql.startsWith('update'))return {command:'UPDATE',rows:[{session_hash:args[0]}]};
    if(sql.startsWith('select session_hash'))return {command:'SELECT',rows:[{session_hash:args[0],active:true}]};
    return {command:sql.split(' ')[0].toUpperCase(),rows:[]};
  },async close(){closes++;}};
  return {client,calls,closes:()=>closes,store:createQualificationGuestSessions(async()=>client,identity,60)};
}
test('explicit positive integer lifetime and restricted identity required',()=>{
  for(const ttl of [0,-1,1.5,Infinity,2147483648])throws(()=>createQualificationGuestSessions(async()=>fixture().client,identity,ttl));
  for(const role of ['postgres','j06_runtime','bad role'])throws(()=>createQualificationGuestSessions(async()=>fixture().client,{...identity,role},60));
});
test('issue returns independent random 256-bit capabilities only after commit; SQL receives digests only',async()=>{
  const a=fixture(),b=fixture(),t=await a.store.issue(),u=await b.store.issue();match(t,/^[a-f0-9]{64}$/);notEqual(t,u);
  eq(a.calls.map(c=>c.sql.split(' ')[0]),['select','begin','insert','commit']);eq(a.calls[2].args,[hash(t),60]);equal(JSON.stringify(a.calls).includes(t),false);equal(a.closes(),1);
});
test('identity mismatch refuses before begin',async()=>{const f=fixture(sql=>sql.startsWith('select session_user')?{command:'SELECT',rows:[{...actual,bypassrls:true}]}:undefined);await rejects(()=>f.store.issue(),/QUALIFICATION_GUEST_UNAVAILABLE/);equal(f.calls.length,1);equal(f.closes(),1);});
test('insert mismatch rolls back and closes',async()=>{const f=fixture(sql=>sql.startsWith('insert')?{command:'INSERT',rows:[{session_hash:owner}]}:undefined);await rejects(()=>f.store.issue(),/QUALIFICATION_GUEST_UNAVAILABLE/);equal(f.calls.at(-1)?.sql,'rollback');equal(f.closes(),1);});
test('ambiguous commit never returns a capability',async()=>{const f=fixture(sql=>sql==='commit'?{command:'ROLLBACK',rows:[]}:undefined);await rejects(()=>f.store.issue(),/QUALIFICATION_GUEST_UNAVAILABLE/);equal(f.calls.at(-1)?.sql,'rollback');equal(f.closes(),1);});
test('malformed revoke is rejected without SQL',async()=>{const f=fixture();equal(await f.store.revoke('not-a-token'),false);equal(f.calls.length,0);});
test('revoke is bound to token hash and committed',async()=>{const f=fixture();equal(await f.store.revoke(token),true);eq(f.calls[2].args,[owner]);equal(f.calls.at(-1)?.sql,'commit');});
test('repeated or unknown revocation returns false',async()=>{const f=fixture(sql=>sql.startsWith('update')?{command:'UPDATE',rows:[]}:undefined);equal(await f.store.revoke(token),false);equal(f.calls.at(-1)?.sql,'commit');});
test('digest alone, wrong owner and malformed bearer cannot lock',async()=>{const f=fixture();for(const bearer of [owner,'bad',null])eq(await f.store.forBearer(bearer).lockGuestSession(f.client,owner),{sessionHash:owner,active:false});equal((await f.store.forBearer(token).lockGuestSession(f.client,'a'.repeat(64))).active,false);equal(f.calls.length,0);});
test('valid bearer locks on the supplied connection, then checks exactly once',async()=>{const f=fixture(),s=f.store.forBearer(token);equal((await s.checkGuestSession(f.client,owner)).active,false);equal((await s.lockGuestSession(f.client,owner)).active,true);match(f.calls[0].sql,/for share$/);equal((await s.lockGuestSession(f.client,owner)).active,false);equal((await s.checkGuestSession(fixture().client,owner)).active,false);equal((await s.checkGuestSession(f.client,owner)).active,true);equal((await s.checkGuestSession(f.client,owner)).active,false);equal(f.calls.length,2);});
test('expired, revoked, missing, duplicate and malformed rows deny',async()=>{for(const rows of [[],[{session_hash:owner,active:false}],[{session_hash:owner,active:'true'}],[{session_hash:'a'.repeat(64),active:true}],[{session_hash:owner,active:true},{session_hash:owner,active:true}]]){const f=fixture(()=>({command:'SELECT',rows}));equal((await f.store.forBearer(token).lockGuestSession(f.client,owner)).active,false);}});
test('clock-based final check denies when validity changes',async()=>{let n=0;const f=fixture(()=>({command:'SELECT',rows:[{session_hash:owner,active:++n===1}]})),s=f.store.forBearer(token);equal((await s.lockGuestSession(f.client,owner)).active,true);equal((await s.checkGuestSession(f.client,owner)).active,false);match(f.calls[1].sql,/clock_timestamp\(\)/);});
test('SQL failure at lock or check is fail closed',async()=>{const f=fixture(()=>{throw Error('private diagnostic');});equal((await f.store.forBearer(token).lockGuestSession(f.client,owner)).active,false);let n=0;const g=fixture(()=>{if(++n===1)return {command:'SELECT',rows:[{session_hash:owner,active:true}]};throw Error('private diagnostic');}),s=g.store.forBearer(token);equal((await s.lockGuestSession(g.client,owner)).active,true);equal((await s.checkGuestSession(g.client,owner)).active,false);});
test('pending lock cannot be used as a final check',async()=>{let finish!: (r:Reply)=>void;const f=fixture(),client={...f.client,query:()=>new Promise<Reply>(resolve=>{finish=resolve;})},s=f.store.forBearer(token),pending=s.lockGuestSession(client,owner);equal((await s.checkGuestSession(client,owner)).active,false);finish({command:'SELECT',rows:[{session_hash:owner,active:true}]});equal((await pending).active,true);});
