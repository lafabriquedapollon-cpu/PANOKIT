import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {performance} from 'node:perf_hooks';
import {createWorkerLab} from './notification-worker-lab.mjs';
import {confineWorkerNetwork} from './notification-network-lab.mjs';
export async function qualifyWorker({admin:initialAdmin,connect,close,scalar,denied,login,creds,token,actor,a,caseA,orderA,orderB,pickupReceipt,sessionHash,archiveBytes,archiveDigest,restartWorkerDb}){
 assert.equal(process.env.J11_WORKER_LAB,'YES');
 let admin=initialAdmin;
 const pw=randomBytes(32).toString('hex'),checks=[],measure={},opened=new Set();
 const db=async(role,password)=>{const c=await connect(role,password);opened.add(c);return c;};
 const end=async c=>{opened.delete(c);await close(c);};
 const withDb=async(role,password,fn)=>{const c=await db(role,password);try{return await fn(c);}finally{await end(c);}};
 const open=async()=>{const c=await db('j11_worker',pw);return {query:(q,args)=>c.query(q,args),close:()=>end(c)};};
 const worker=createWorkerLab(open);
 const test=async(name,fn)=>{await fn();checks.push(name);console.log('J11_D1C '+JSON.stringify({name,status:'PASS'}));};
 const state=id=>scalar(admin,'select state from j11_private.intents where intent_id=$1',[id]);
 const row=async id=>(await admin.query('select * from j11_private.intents where intent_id=$1',[id])).rows[0];
 const receipts=id=>scalar(admin,'select count(*)::int from j11_private.fake_receipts where intent_id=$1',[id]);
 const attempts=async id=>(await admin.query('select attempt_no,channel,outcome,started_at from j11_private.attempts where intent_id=$1 order by attempt_no',[id])).rows;
 const fault=(id,n,outcome)=>admin.query('insert into j11_private.worker_faults values($1,$2,$3)',[id,n,outcome]);
 const due=id=>admin.query("update j11_private.intents set ready_at=clock_timestamp()-interval '1 second' where intent_id=$1",[id]);
 const expireLease=id=>admin.query("update j11_private.intents set lease_until=clock_timestamp()-interval '1 second' where intent_id=$1 and state='CLAIMED'",[id]);
 const drain=async()=>{for(let i=0;i<5;i++){const x=await worker.batch(64);assert.ok(!x.some(r=>r.status==='unavailable'));if(x.at(-1).status==='idle')return;}throw Error('drain bounded');};
 const claimFor=async id=>{for(let i=0;i<64;i++){const c=await worker.claim();if(c.status==='swept')continue;assert.equal(c.status,'claimed');if(c.intentId===id)return c;await worker.finish(c);}throw Error('target not claimed');};
 const pay=async(order=orderA)=>{
  const payment=await withDb('j10_writer',creds.j10_writer,c=>scalar(c,'select j10_private.record_simulated_payment($1,$2,$3,$4)',[token,order,randomUUID(),1]));
  return scalar(admin,"select i.intent_id from j11_private.intents i join j11_private.events e using(event_id) join j10_private.commercial_audit s on s.seq::text=e.source_id where e.source_namespace='j10.commercial_audit' and s.payment_id=$1 and i.recipient_ref=$2",[payment,actor]);
 };
 const tx=async(role,q,args)=>{const c=await login(role);try{await c.query('begin isolation level serializable');try{const x=await scalar(c,q,args);await c.query('commit');return x;}catch(e){await c.query('rollback');throw e;}}finally{await close(c);}};
 const invite=async()=>{
  const head=Number(await scalar(admin,'select head from j08_private.cases where case_id=$1',[caseA]));
  assert.equal(Number(await tx('j08_issuer','select j08_private.issue($1,$2,$3)',[caseA,head,archiveBytes])),head+1);
  assert.equal(await tx('j08_workshop_a','select j08_private.decide($1,$2,$3,$4)',[caseA,head+1,archiveDigest,'feasible']),true);
  const link=randomBytes(32).toString('hex');
  assert.equal(await tx('j08_issuer','select j08_private.rotate_link($1,$2,$3,$4,$5)',[caseA,head+1,archiveDigest,sessionHash,link]),true);
  const id=await scalar(admin,"select i.intent_id from j11_private.intents i join j11_private.events e using(event_id) where e.event_type='bat.action.required.v1' and e.aggregate_id=$1 and e.aggregate_version=$2 and i.recipient_ref=$3",[caseA,head+1,a]);
  assert.ok(id);return {id,link,version:head+1};
 };
 const consent=(active,wa,sms)=>withDb('j11_fixture_manager',creds.j11_fixture_manager,c=>scalar(c,'select j11_private.revoke_fixture($1,$2,$3,$4,$5)',[pickupReceipt,a,active,wa,sms]));
 let networkProof=null;
 try{
  await admin.query("create role j11_worker login password '"+pw+"' nosuperuser nocreatedb nocreaterole noreplication nobypassrls");
  await admin.query('grant connect on database panokit_j03_industrial_lab to j11_worker');
  await admin.query(readFileSync(new URL('./notification-worker-lab.sql',import.meta.url),'utf8'));
  await test('C01 network namespace witnesses positive, then HTTP DNS SMTP denied and DB remains reachable',async()=>{
   networkProof=await confineWorkerNetwork();assert.equal(await scalar(admin,'select 1'),1);
  });
  await test('C02 old accept bypass removed and worker ACL, no public execution',async()=>{
   assert.equal(await scalar(admin,"select to_regprocedure('j11_private.accept_fixture(text)') is null"),true);
   await withDb('j11_worker',pw,async c=>{
    for(const q of ['select * from j11_private.intents','select * from j11_private.worker_faults','update j11_private.intents set state=state','set role j11_owner',"select j11_private.capture('x','y','z',null,0,null,now())"])await denied(()=>c.query(q));
    await c.query('begin isolation level serializable');try{await denied(()=>c.query('select j11_private.claim_next()'));}finally{await c.query('rollback');}
   });
   for(const role of ['j11_dispatcher','j11_reader_a','j11_reconciler'])await withDb(role,creds[role],c=>denied(()=>c.query('select j11_private.claim_next()')));
   assert.equal(await scalar(admin,"select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='j11_private' and exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x where x.grantee=0 and x.privilege_type='EXECUTE')"),0);
   await drain();
  });
  await test('C03 100 distinct concurrent claim connections, one winner; 100 finish calls one receipt',async()=>{
   const id=await pay(),pool=await Promise.all(Array.from({length:100},()=>db('j11_worker',pw)));
   try{
    const pids=await Promise.all(pool.map(c=>scalar(c,'select pg_backend_pid()')));assert.equal(new Set(pids).size,100);
    const t=performance.now(),claims=await Promise.all(pool.map(c=>scalar(c,'select j11_private.claim_next()')));
    const winners=claims.filter(c=>c.status==='claimed');assert.equal(winners.length,1);assert.equal(winners[0].intentId,id);assert.equal(claims.filter(c=>c.status==='idle').length,99);
    const claim=winners[0],out=await Promise.all(pool.map(c=>scalar(c,'select j11_private.finish_claim($1,$2,$3)',[id,claim.fence,claim.token])));
    assert.equal(out.filter(v=>v==='SIMULATED_ACCEPTED').length,1);assert.equal(out.filter(v=>v==='denied').length,99);
    assert.equal(await receipts(id),1);assert.equal((await attempts(id)).length,1);
    measure.concurrency={distinctConnections:pids.length,claims:claims.length,finishCalls:out.length,elapsedMs:Math.round(performance.now()-t)};
   }finally{for(const c of pool)await end(c);}
  });
  await test('C04 SKIP LOCKED selects another due row, no waiting on held intent',async()=>{
   const x=await pay(),y=await pay();await admin.query('begin');
   try{await admin.query('select 1 from j11_private.intents where intent_id=$1 for update',[x]);const c=await worker.claim();assert.equal(c.intentId,y);await admin.query('rollback');assert.equal(await worker.finish(c),'SIMULATED_ACCEPTED');}
   catch(e){await admin.query('rollback');throw e;}
   assert.equal(await worker.finish(await claimFor(x)),'SIMULATED_ACCEPTED');
  });
  await test('C05 rollback uncommitted claim leaves fence/budget unchanged',async()=>{
   const id=await pay();await withDb('j11_worker',pw,async c=>{await c.query('begin');try{const k=await scalar(c,'select j11_private.claim_next()');assert.equal(k.intentId,id);}finally{await c.query('rollback');}});
   const r=await row(id);assert.equal(r.state,'PENDING');assert.equal(r.fence,'0');assert.equal(r.claim_count,0);assert.equal(r.attempt_count,0);
   assert.equal(await worker.finish(await claimFor(id)),'SIMULATED_ACCEPTED');
  });
  await test('C06 killed worker after committed claim, lease expiry and monotone fencing',async()=>{
   const id=await pay();const child=fork(new URL('./notification-worker-child.mjs',import.meta.url),[],{stdio:['ignore','ignore','ignore','ipc']});
   let claim;
   try{
    const message=once(child,'message');child.send({password:pw});[claim]=await Promise.race([message,new Promise((_,reject)=>setTimeout(()=>reject(Error('child timeout')),5000))]);
    assert.equal(claim.intentId,id);assert.equal(claim.status,'claimed');
   }finally{const exited=once(child,'exit');child.kill('SIGKILL');await exited;}
   const r=await row(id);assert.equal(r.state,'CLAIMED');assert.equal(r.attempt_count,0);
   const remaining=await scalar(admin,'select extract(epoch from lease_until-clock_timestamp())::float8 from j11_private.intents where intent_id=$1',[id]);assert.ok(remaining>50&&remaining<=60);
   assert.equal((await worker.claim()).status,'idle');
   assert.equal(await worker.finish({...claim,token:randomUUID()}),'denied');
   await expireLease(id);assert.equal(await worker.finish(claim),'denied');
   const fresh=await claimFor(id);assert.equal(fresh.fence,claim.fence+1);assert.notEqual(fresh.token,claim.token);
   assert.equal(await worker.finish(claim),'denied');assert.equal(await worker.finish(fresh),'SIMULATED_ACCEPTED');assert.equal(await receipts(id),1);
  });
  await test('C07 backend terminated before commit, rollback receipt and restart lease without duplication',async()=>{
   const id=await pay(),k=await claimFor(id),c=await db('j11_worker',pw);
   c.on('error',()=>{});try{
    const pid=await scalar(c,'select pg_backend_pid()');await c.query('begin');
    assert.equal(await scalar(c,'select j11_private.finish_claim($1,$2,$3)',[id,k.fence,k.token]),'SIMULATED_ACCEPTED');
    assert.equal(await receipts(id),0);assert.equal(await scalar(admin,'select pg_terminate_backend($1)',[pid]),true);
    for(let n=0;n<100;n++){if(!await scalar(admin,'select exists(select 1 from pg_stat_activity where pid=$1)',[pid]))break;await new Promise(r=>setTimeout(r,10));}
   }finally{await end(c);}
   assert.equal(await receipts(id),0);assert.equal((await attempts(id)).length,0);assert.equal(await state(id),'CLAIMED');
   await expireLease(id);assert.equal(await worker.finish(await claimFor(id)),'SIMULATED_ACCEPTED');assert.equal(await receipts(id),1);
  });
  await test('C08 committed receipt then ACK lost, worker reconciles rather than resend',async()=>{
   const id=await pay();let lost=false;
   const uncertain=createWorkerLab(async()=>{const c=await open();return {...c,query:async(q,args)=>{const result=await c.query(q,args);if(q.includes('finish_claim')&&!lost){lost=true;throw Error('fixture lost ACK after commit');}return result;}};});
   const result=await uncertain.tick();assert.deepEqual(result,{status:'reconciled',state:'SIMULATED_ACCEPTED'});assert.equal(lost,true);
   assert.equal(await receipts(id),1);assert.equal((await attempts(id)).length,1);assert.equal((await worker.claim()).status,'idle');
  });
  await test('C09 unknown with no receipt stays terminal, attention deduplicated, no retry or fallback',async()=>{
   const v=await invite(),id=v.id;await fault(id,1,'UNKNOWN');const k=await claimFor(id);
   assert.equal(await worker.finish(k),'DELIVERY_UNKNOWN');assert.equal(await worker.reconcile(k),'DELIVERY_UNKNOWN');
   assert.equal(await worker.finish(k),'denied');assert.equal(await receipts(id),0);assert.equal((await attempts(id)).length,1);
   const channels=await scalar(admin,'select count(*)::int from j11_private.deliveries where intent_id=$1',[id]);assert.equal(channels,1);
   await due(id);await drain();assert.equal(await state(id),'DELIVERY_UNKNOWN');
   await withDb('j11_reader_admin',creds.j11_reader_admin,async c=>{const r=(await c.query('select * from j11_private.read_attention()')).rows.filter(x=>x.intent_id===id);assert.deepEqual(r,[{intent_id:id,state:'DELIVERY_UNKNOWN'}]);});
   await withDb('j11_reader_a',creds.j11_reader_a,c=>denied(()=>c.query('select * from j11_private.read_attention()')));
  });
  await test('C10 transient failures bounded to five attempts; actual DB backoff and early claim denied',async()=>{
   const id=await pay();for(let n=1;n<=5;n++)await fault(id,n,'DEFINITE_TRANSIENT');
   for(let n=1;n<=5;n++){
    const k=await claimFor(id);assert.equal(await worker.finish(k),n===5?'FAILED_FINAL':'RETRY_WAIT');
    const r=await row(id);assert.equal(r.attempt_count,n);
    if(n<5){const a=(await attempts(id)).at(-1);const delay=(+r.ready_at-+a.started_at)/1000;assert.ok(delay>=[30,120,600,1800][n-1]&&delay<=[35,125,605,1805][n-1]);assert.equal((await worker.claim()).status,'idle');await due(id);}
   }
   assert.equal((await attempts(id)).length,5);assert.equal(await receipts(id),0);await due(id);assert.equal((await worker.claim()).status,'idle');
  });
  await test('C11 WhatsApp certain permanent failure allows SMS only, shared attempt budget',async()=>{
   const {id}=await invite();await fault(id,1,'DEFINITE_PERMANENT');await fault(id,2,'DEFINITE_TRANSIENT');
   assert.equal(await worker.finish(await claimFor(id)),'RETRY_WAIT');assert.equal((await row(id)).active_channel,'SMS_FAKE');
   await due(id);assert.equal(await worker.finish(await claimFor(id)),'RETRY_WAIT');
   await due(id);assert.equal(await worker.finish(await claimFor(id)),'SIMULATED_ACCEPTED');
   assert.deepEqual((await attempts(id)).map(x=>[x.channel,x.outcome]),[['WHATSAPP_FAKE','DEFINITE_PERMANENT'],['SMS_FAKE','DEFINITE_TRANSIENT'],['SMS_FAKE','ACCEPTED']]);assert.equal(await receipts(id),1);
   assert.deepEqual((await admin.query('select channel,state from j11_private.deliveries where intent_id=$1 order by channel',[id])).rows,[{channel:'SMS_FAKE',state:'SIMULATED_ACCEPTED'},{channel:'WHATSAPP_FAKE',state:'FAILED_FINAL'}]);
  });
  await test('C12 fallback forbidden without SMS consent; consent revoked after claim',async()=>{
   assert.equal(await consent(true,true,false),true);const v=await invite();await fault(v.id,1,'DEFINITE_PERMANENT');
   assert.equal(await worker.finish(await claimFor(v.id)),'FAILED_FINAL');assert.equal((await attempts(v.id)).length,1);assert.equal(await receipts(v.id),0);
   assert.equal(await consent(true,true,true),true);const v2=await invite(),k=await claimFor(v2.id);
   assert.equal(await consent(true,false,true),true);assert.equal(await worker.finish(k),'SUPPRESSED');assert.equal((await attempts(v2.id)).length,0);assert.equal(await receipts(v2.id),0);
   assert.equal(await consent(true,true,true),true);await drain();
  });
  await test('C13 revocation concurrent with finish, lock wait observed before consent commit',async()=>{
   const v=await invite(),k=await claimFor(v.id);
   await withDb('j11_fixture_manager',creds.j11_fixture_manager,async manager=>{
    await withDb('j11_worker',pw,async c=>{
     await manager.query('begin');try{
      assert.equal(await scalar(manager,'select j11_private.revoke_fixture($1,$2,$3,$4,$5)',[pickupReceipt,a,false,false,false]),true);
      const pid=await scalar(c,'select pg_backend_pid()');const pending=scalar(c,'select j11_private.finish_claim($1,$2,$3)',[v.id,k.fence,k.token]);let blocked=false;
      for(let n=0;n<100;n++){if(await scalar(admin,"select coalesce((select wait_event_type='Lock' from pg_stat_activity where pid=$1),false)",[pid])){blocked=true;break;}await new Promise(r=>setTimeout(r,20));}
      await manager.query('commit');assert.equal(await pending,'CANCELLED_STALE');assert.equal(blocked,true);
     }catch(e){await manager.query('rollback');throw e;}
    });
   });
   assert.equal(await receipts(v.id),0);assert.equal((await attempts(v.id)).length,0);assert.equal(await consent(true,true,true),true);await drain();
  });
  await test('C14 stale BAT/link after claim, no fake receipt',async()=>{
   const v=await invite(),k=await claimFor(v.id);
   assert.equal(await tx('j08_issuer','select j08_private.revoke_link($1,$2,$3)',[caseA,v.version,v.link]),true);
   assert.equal(await worker.finish(k),'CANCELLED_STALE');assert.equal(await receipts(v.id),0);await drain();
  });
  await test('C15 TTL and claim cap (20) are independent of attempt budget',async()=>{
   const id=await pay();
   for(let i=1;i<=20;i++){const k=await claimFor(id);assert.equal(k.fence,i);await expireLease(id);}
   const swept=await worker.claim();assert.deepEqual(swept,{status:'swept',state:'FAILED_FINAL'});assert.equal((await row(id)).claim_count,20);assert.equal((await attempts(id)).length,0);
   const expired=await pay();await admin.query("update j11_private.intents set expires_at=clock_timestamp()-interval '1 second' where intent_id=$1",[expired]);assert.deepEqual(await worker.claim(),{status:'swept',state:'CANCELLED_STALE'});assert.equal(await receipts(expired),0);
  });
  await test('C16 real PG outage, worker unavailable, restart preserves claimed work and fencing',async()=>{
   const id=await pay(),k=await claimFor(id);
   admin=await restartWorkerDb(async()=>{assert.deepEqual(await worker.tick(),{status:'unavailable',stage:'claim'});});opened.clear();
   assert.equal(await state(id),'CLAIMED');await expireLease(id);const next=await claimFor(id);assert.equal(next.fence,k.fence+1);
   assert.equal(await worker.finish(k),'denied');assert.equal(await worker.finish(next),'SIMULATED_ACCEPTED');assert.equal(await receipts(id),1);
  });
  await test('C17 queue limits: 40 per receipt, 64 global; all source events retained',async()=>{
   await drain();const before=await scalar(admin,'select count(*)::int from j11_private.events');
   const t=performance.now(),ids=[];for(let i=0;i<42;i++)ids.push(await pay(orderA));for(let i=0;i<30;i++)ids.push(await pay(orderB));
   assert.equal(await scalar(admin,'select count(*)::int from j11_private.events'),before+72);
   assert.equal(await scalar(admin,"select count(*)::int from j11_private.intents where state in ('PENDING','CLAIMED','RETRY_WAIT')"),64);
   assert.equal(await scalar(admin,"select count(*)::int from j11_private.intents i join j11_private.events e using(event_id) where e.receipt_id=$1 and i.state in ('PENDING','CLAIMED','RETRY_WAIT')",[pickupReceipt]),40);
   assert.equal(await scalar(admin,"select count(*)::int from j11_private.audit where reason='QUEUE_LIMIT'"),8);
   measure.admission={events:72,admitted:64,suppressed:8,elapsedMs:Math.round(performance.now()-t)};
   const start=performance.now();await drain();measure.drain={intents:64,elapsedMs:Math.round(performance.now()-start)};
   assert.equal(await scalar(admin,"select count(*)::int from j11_private.intents where state in ('PENDING','CLAIMED','RETRY_WAIT')"),0);
   assert.equal(await scalar(admin,"select count(*)::int from j11_private.fake_receipts where intent_id=any($1)",[ids]),64);
  });
  await test('C18 actual lock timeout during final guard, worker reconciles uncommitted attempt',async()=>{
   const id=await pay();
   // Hold the authorized recipient fixture while the claim is free. The DB finish must time out.
   await admin.query('begin');
   try{
    await admin.query('select 1 from j11_private.consent_fixtures where receipt_id=$1 and recipient_ref=$2 for update',[pickupReceipt,actor]);
    let timeoutSeen=false;
    const observed=createWorkerLab(async()=>{const c=await open();await c.query("set lock_timeout='100ms'");return {...c,query:async(q,args)=>{try{return await c.query(q,args);}catch(e){if(q.includes('finish_claim')&&e.code==='55P03')timeoutSeen=true;throw e;}}};});
    assert.deepEqual(await observed.tick(),{status:'reconciled',state:'CLAIMED'});assert.equal(timeoutSeen,true);
    assert.equal(await receipts(id),0);assert.equal((await attempts(id)).length,0);
   }finally{await admin.query('rollback');}
   await expireLease(id);assert.equal(await worker.finish(await claimFor(id)),'SIMULATED_ACCEPTED');assert.equal(await receipts(id),1);
  });
  await test('C19 actual deadlock detected and rolled back, no duplicate receipt',async()=>{
   const id=await pay(),k=await claimFor(id),eid=await scalar(admin,'select event_id from j11_private.intents where intent_id=$1',[id]);
   await withDb('j11_worker',pw,async c=>{
    const pid=await scalar(c,'select pg_backend_pid()');
    await admin.query('begin');let pending;
    try{
     await admin.query("set local deadlock_timeout='100ms'");
     await admin.query('select 1 from j11_private.consent_fixtures where receipt_id=$1 and recipient_ref=$2 for update',[pickupReceipt,actor]);
     pending=scalar(c,'select j11_private.finish_claim($1,$2,$3)',[id,k.fence,k.token]).then(value=>({value}),e=>({code:e.code}));
     let blocked=false;for(let n=0;n<100;n++){await admin.query('select pg_stat_clear_snapshot()');if(await scalar(admin,"select coalesce((select wait_event_type='Lock' from pg_stat_activity where pid=$1),false)",[pid])){blocked=true;break;}await new Promise(r=>setTimeout(r,20));}
     assert.equal(blocked,true);
     // Invert lock order only in the privileged fault injector to force the cycle.
     let adminCode=null;try{await admin.query('select 1 from j11_private.events where event_id=$1 for update',[eid]);}catch(e){adminCode=e.code;}
     await admin.query('rollback');const result=await pending;
     assert.ok(adminCode==='40P01'||result.code==='40P01');
     if(result.code==='40P01'){assert.equal(await receipts(id),0);assert.equal(await worker.reconcile(k),'CLAIMED');await expireLease(id);assert.equal(await worker.finish(await claimFor(id)),'SIMULATED_ACCEPTED');}
     else assert.equal(result.value,'SIMULATED_ACCEPTED');
     assert.equal(await receipts(id),1);assert.equal((await attempts(id)).length,1);
    }finally{await admin.query('rollback');if(pending)await pending;}
   });
  });
  await test('C20 concurrent producers preserve global/per-receipt caps and all source events',async()=>{
   await drain();const before=await scalar(admin,'select count(*)::int from j11_private.events');
   const oldSuppressed=await scalar(admin,"select count(*)::int from j11_private.audit where reason='QUEUE_LIMIT'");
   const start=performance.now();
   const ids=await Promise.all(Array.from({length:72},(_,i)=>pay(i%2===0?orderA:orderB)));
   assert.equal(new Set(ids).size,72);assert.equal(await scalar(admin,'select count(*)::int from j11_private.events'),before+72);
   assert.equal(await scalar(admin,"select count(*)::int from j11_private.intents where state in ('PENDING','CLAIMED','RETRY_WAIT')"),64);
   const counts=(await admin.query("select count(*)::int as n from j11_private.intents i join j11_private.events e using(event_id) where i.state in ('PENDING','CLAIMED','RETRY_WAIT') group by e.receipt_id")).rows;
   assert.equal(counts.length,2);assert.ok(counts.every(r=>r.n<=40));
   assert.equal(await scalar(admin,"select count(*)::int from j11_private.audit where reason='QUEUE_LIMIT'"),oldSuppressed+8);
   measure.concurrentAdmission={events:72,admitted:64,suppressed:8,elapsedMs:Math.round(performance.now()-start)};
   await drain();assert.equal(await scalar(admin,"select count(*)::int from j11_private.fake_receipts where intent_id=any($1)",[ids]),64);
  });
  await test('C21 global invariants, no duplicate accept, no worker token exposed, closed bounded batch',async()=>{
   assert.equal(await scalar(admin,"select count(*)::int from (select intent_id from j11_private.attempts where outcome='ACCEPTED' group by intent_id having count(*)>1)x"),0);
   assert.equal(await scalar(admin,"select count(*)::int from j11_private.intents i where attempt_count<>(select count(*) from j11_private.attempts a where a.intent_id=i.intent_id)"),0);
   assert.equal(await scalar(admin,"select count(*)::int from j11_private.intents i where (state='SIMULATED_ACCEPTED')<>exists(select 1 from j11_private.fake_receipts f where f.intent_id=i.intent_id)"),0);
   assert.equal(await scalar(admin,"select count(*)::int from j11_private.intents where attempt_count>5 or claim_count>20 or lease_until is not null"),0);
   await withDb('j11_reader_admin',creds.j11_reader_admin,async c=>{const rows=(await c.query('select * from j11_private.read_mine()')).rows;assert.ok(rows.length<=100);for(const r of rows)assert.deepEqual(Object.keys(r).sort(),['event_type','intent_id','state']);});
   await assert.rejects(()=>worker.batch(65));assert.deepEqual(await worker.batch(1),[{status:'idle'}]);
  });
  assert.equal(checks.length,21);console.log('J11_D1C_RESULT '+JSON.stringify({passed:checks.length,total:21,network:networkProof,measure}));
  if(process.env.J11_UI_LAB==='YES'){
   const {qualifyUi}=await import('./notification-ui-tests.mjs');
   await qualifyUi({admin,connect,close,scalar,denied,creds,actor,a,caseA,pickupReceipt,sessionHash,archiveBytes,archiveDigest,worker,pay,fault,claimFor,consent,invite,tx,drain});
  }
 }finally{for(const c of [...opened])await end(c);if(process.env.J11_EVIDENCE)writeFileSync(join(dirname(process.env.J11_EVIDENCE),'worker-report.json'),JSON.stringify({sha:process.env.GITHUB_SHA,checks,network:networkProof,measure,scope:'LAB'},null,2));}
}
