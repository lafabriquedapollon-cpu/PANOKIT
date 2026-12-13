import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Called only inside the existing guarded disposable MET-13/MET-14 runner.
// No production grants or policies. Commercial fixtures remain synthetic.
export async function runMet15PgChecks({admin,login,close,connect,db,role,ns,from,repo,persist,revalidate,request,approved}) {
  assert.deepEqual(process.argv.slice(2),['--disposable-lab']);
  assert.notEqual(process.getuid(),0);
  assert.equal(db,'panokit_j03_industrial_lab');assert.equal(role,'j06_met13_fixture');assert.equal(ns,'panokit_quote_private');
  const guard=(await admin.query("select current_database() as db,current_user as role,current_setting('server_version_num') as version,current_setting('listen_addresses') as listen")).rows;
  assert.deepEqual(guard,[{db,role:'postgres',version:'170012',listen:'127.0.0.1'}]);
  const {createQualificationGuestSessions}=from('quote-guest-sessions.js');
  const {createQualificationPgAuthority}=from('quote-pg-authority.js');
  const store=createQualificationGuestSessions(connect,{database:db,role},300); // test-only TTL
  const hash=t=>createHash('sha256').update('panokit:j06:qualification-session:v1:').update(t).digest('hex');
  const table=`${ns}.guest_sessions`;
  const withRole=async fn=>{const c=await login(role);try{return await fn(c);}finally{await close(c);}};
  let passed=0,token,owner,quote;
  const test=async(name,fn)=>{await fn();passed++;console.log('J06_MET15_PG '+JSON.stringify({name,status:'PASS'}));};
  await admin.query(readFileSync(new URL('./quote-guest-sessions-schema-candidate.sql',import.meta.url),'utf8'));
  await test('candidate denies runtime access before fixture grants',async()=>{await withRole(c=>assert.rejects(()=>c.query(`select * from ${table}`),e=>e?.code==='42501'));});
  // Fixtures only, not an approved runtime policy; quote isolation remains existing MET-13 policy.
  await admin.query(`grant select,insert,update(revoked_at) on ${table} to ${role}; create policy met15_fixture on ${table} for all to ${role} using(true) with check(true)`);
  const auth=t=>{
    const source=store.forBearer(t);
    return createQualificationPgAuthority({
      async lockGuestSession(c,o){const r=await source.lockGuestSession(c,o);if(r.active)await c.query("select set_config('panokit.met13_fixture_owner',$1,true)",[o]);return r;},
      checkGuestSession:source.checkGuestSession,
      readIndustrialV2:async()=>approved.industry,readApprovedPolicy:async()=>approved.pricing,readOwnedRouting:async()=>null
    });
  };
  const save=t=>persist(request,t,repo(auth(t)));
  const check=(t,fp)=>revalidate({fingerprint:fp},t,repo(auth(t)));
  await test('actual issue stores only the derived owner and database-clock expiration',async()=>{
    token=await store.issue();owner=hash(token);assert.match(token,/^[a-f0-9]{64}$/);
    const rows=(await admin.query(`select session_hash,revoked_at,extract(epoch from expires_at-issued_at)::integer as seconds from ${table} where session_hash=$1`,[owner])).rows;
    assert.deepEqual(rows,[{session_hash:owner,revoked_at:null,seconds:300}]);assert.equal((await admin.query(`select session_hash from ${table} where session_hash=$1`,[token])).rows.length,0);
  });
  await test('issued bearer stores and revalidates through MET-14 authority',async()=>{const r=await save(token);assert.equal(r.status,'stored');quote=r.quote;assert.equal(quote.orderable,false);assert.equal((await check(token,quote.fingerprint)).status,'revalidated');});
  await test('hash alone and another issued session cannot read the stored quote',async()=>{assert.equal((await check(owner,quote.fingerprint)).status,'unavailable');const other=await store.issue();assert.equal((await check(other,quote.fingerprint)).status,'unavailable');});
  await test('expired bearer is denied before quote storage',async()=>{const t=randomBytes(32).toString('hex');await admin.query(`insert into ${table}(session_hash,issued_at,expires_at) values($1,clock_timestamp()-interval '2 hours',clock_timestamp()-interval '1 hour')`,[hash(t)]);assert.equal((await save(t)).status,'unavailable');});
  await test('row lock fences concurrent revocation on real PostgreSQL',async()=>{
    await withRole(async c=>{
      await c.query('begin isolation level serializable');
      try{
        const s=store.forBearer(token);assert.equal((await s.lockGuestSession(c,owner)).active,true);
        await withRole(async other=>{
          await other.query('begin');try{await other.query("set local lock_timeout='200ms'");await assert.rejects(()=>other.query(`update ${table} set revoked_at=clock_timestamp() where session_hash=$1`,[owner]),e=>e?.code==='55P03');}finally{await other.query('rollback');}
        });
        assert.equal((await s.checkGuestSession(c,owner)).active,true);
      }finally{await c.query('rollback');}
    });
  });
  await test('committed revocation rejects later quote read/write and cannot resurrect',async()=>{
    assert.equal(await store.revoke(token),true);assert.equal(await store.revoke(token),false);
    assert.equal((await check(token,quote.fingerprint)).status,'unavailable');assert.equal((await save(token)).status,'unavailable');
    await assert.rejects(()=>admin.query(`update ${table} set revoked_at=null where session_hash=$1`,[owner]),e=>e?.code==='55000');
  });
  await test('runtime cannot delete and cannot extend a session lifetime',async()=>{await withRole(async c=>{await assert.rejects(()=>c.query(`delete from ${table} where session_hash=$1`,[owner]),e=>e?.code==='42501');await assert.rejects(()=>c.query(`update ${table} set expires_at=clock_timestamp()+interval '1 day' where session_hash=$1`,[owner]),e=>e?.code==='42501');});});
  assert.equal(passed,8);console.log('J06_MET15_PG_RESULT '+JSON.stringify({passed,total:8,failed:0}));
  const {runMet16PgChecks}=await import('./quote-guest-http-pg-checks.mjs');
  await runMet16PgChecks({admin,login,close,connect,db,role,ns,from,request,approved});
}
