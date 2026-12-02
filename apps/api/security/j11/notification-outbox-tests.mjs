import assert from 'node:assert/strict';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
export async function qualifyJ11({admin,boot,connect,close,scalar,denied,login,pickupReceipt,secondReceipt,sessionHash,secondSessionHash,archiveBytes,archiveDigest,restoreSnapshot,restartWorkerDb}){
 assert.equal(process.env.CI,'true');assert.equal(process.env.J11_DISPOSABLE_PG17,'YES');
 const {normalizeEvent,routeEvent,eventIdentity}=createRequire(import.meta.url)(process.env.J11_ENGINE);
 const roles=['j04_probe','j10_probe','j10_outsider','j10_writer','j11_dispatcher','j11_reconciler','j11_fixture_manager','j11_reader_a','j11_reader_b','j11_reader_admin','j11_reader_workshop'];
 const creds={},opened=[];const c=async role=>{const v=await connect(role,creds[role]);opened.push(v);return v;};
 const checks=[];const test=async(name,fn)=>{await fn();checks.push(name);console.log('J11_D1B '+JSON.stringify({name,status:'PASS'}));};
 const count=(table,db=admin)=>scalar(db,'select count(*)::int from j11_private.'+table);
 const tx=async(db,q,args)=>{await db.query('begin isolation level serializable');try{const v=await scalar(db,q,args);await db.query('commit');return v;}catch(e){await db.query('rollback');throw e;}};
 const actor=randomUUID(),token=randomBytes(32).toString('hex'),a=randomUUID(),b=randomUUID(),w=randomUUID(),w2=randomUUID(),caseA=randomUUID(),caseB=randomUUID();
 const hex=()=>randomBytes(32).toString('hex');
 let orderA,orderB,link,openIntent,concurrencyProof=null,restoreProof=null,restoredAdmin;
 try{
  await boot.query('create role j10_owner nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls');
  for(const role of roles){creds[role]=hex();await boot.query("create role "+role+" login password '"+creds[role]+"' nosuperuser nocreatedb nocreaterole noreplication nobypassrls");}
  await admin.query('grant connect on database panokit_j03_industrial_lab to '+roles.join(','));
  for(const file of ['commercial-security-lab.sql','commercial-ledger-lab.sql','commercial-integrated-lab.sql','notification-outbox-lab.sql'])await admin.query(readFileSync(new URL('./'+file,import.meta.url),'utf8'));
  await admin.query('insert into j10_private.memberships values($1,$2,true,true,true)',[actor,'admin']);
  await admin.query("insert into j10_private.sessions values($1,$2,clock_timestamp()+interval '1 hour',false,true)",[token,actor]);
  for(const [receipt,client,reader,work] of [[pickupReceipt,a,'j11_reader_a',w],[secondReceipt,b,'j11_reader_b',w2]]){
   await admin.query("insert into j11_private.consent_fixtures values($1,$2,'client',$3,null,'fr',true,true,true),($1,$4,'workshop','j11_reader_workshop','j08_workshop_a','ar',true,false,false),($1,$5,'admin','j11_reader_admin',null,'fr',true,false,false)",[receipt,client,reader,work,actor]);
  }
  const writer=await c('j10_writer'),writer2=await c('j10_writer'),dispatch=await c('j11_dispatcher'),reconcile=await c('j11_reconciler'),manager=await c('j11_fixture_manager'),readerA=await c('j11_reader_a'),readerB=await c('j11_reader_b'),readerAdmin=await c('j11_reader_admin'),readerWorkshop=await c('j11_reader_workshop');
  const intake=await login('j08_intake'),issuer=await login('j08_issuer'),work=await login('j08_workshop_a'),wrong=await login('j08_workshop_b'),client=await login('j08_client'),sender=await login('j08_otp_sender');
  const reg=(db,receipt,session)=>scalar(db,'select j10_private.register_j07_order($1,$2,$3)',[token,receipt,session]);
  const open=(id,receipt,session)=>tx(intake,'select j08_private.open_case($1,$2,$3,$4)',[id,receipt,session,'j08_workshop_a']);
  const decide=(id,ver,decision,db=work)=>tx(db,'select j08_private.decide($1,$2,$3,$4)',[id,ver,archiveDigest,decision]);
  const issue=(id,ver)=>tx(issuer,'select j08_private.issue($1,$2,$3)',[id,ver,archiveBytes]);
  const rotate=async(id,ver,session)=>{const h=hex();assert.equal(await tx(issuer,'select j08_private.rotate_link($1,$2,$3,$4,$5)',[id,ver,archiveDigest,session,h]),true);return h;};
  const accept=(id,db=dispatch)=>scalar(db,'select j11_private.accept_fixture($1)',[id]);
  const ids=async(kind,recipient,db=admin)=>(await db.query('select i.intent_id from j11_private.intents i join j11_private.events e using(event_id) where e.event_type=$1 and i.recipient_ref=$2 order by e.occurred_at',[kind,recipient])).rows.map(r=>r.intent_id);
  const latest=async(kind,recipient)=>(await ids(kind,recipient)).at(-1);
  const set=(receipt,who,active,wa,sms,db=manager)=>scalar(db,'select j11_private.revoke_fixture($1,$2,$3,$4,$5)',[receipt,who,active,wa,sms]);
  await test('B01 exact PG17, local database, empty outbox, ACL and no source write grants',async()=>{
   assert.equal(await scalar(admin,"select current_setting('server_version_num')::int"),170012);assert.equal(await count('events'),0);
   assert.equal(await scalar(admin,"select has_table_privilege('j11_owner','j08_private.cases','UPDATE')"),false);
   for(const db of [dispatch,reconcile,manager,readerA,readerB,readerAdmin,readerWorkshop,writer,intake,wrong]){
    await denied(()=>db.query('select * from j11_private.events'));await denied(()=>db.query('delete from j11_private.intents'));await denied(()=>db.query('set role j11_owner'));
   }
   await denied(()=>readerA.query("select j11_private.accept_fixture('x')"));
   await denied(()=>dispatch.query("select j11_private.capture('a','b','c',null,0,null,now())"));
   await denied(()=>readerA.query("select j11_private.reconcile('x','{}')"));
  });
  await test('B02 actual J10 source rollback includes outbox and intents',async()=>{
   await writer.query('begin');try{assert.ok(await reg(writer,pickupReceipt,sessionHash));assert.equal(await count('events'),0);}finally{await writer.query('rollback');}
   assert.equal(await count('events'),0);assert.equal(await count('intents'),0);assert.equal(await scalar(admin,'select count(*)::int from j10_private.commercial_orders'),0);
  });
  await test('B03 reversed source commit order: no cursor loss, actual J10 functions',async()=>{
   await writer.query('begin');try{
    orderA=await reg(writer,pickupReceipt,sessionHash);
    orderB=await reg(writer2,secondReceipt,secondSessionHash);
    assert.equal(await count('events'),1);
    assert.equal(await scalar(admin,"select aggregate_id::text from j11_private.events"),orderB);
    await writer.query('commit');
   }catch(e){await writer.query('rollback');throw e;}
   assert.equal(await count('events'),2);assert.equal(await count('intents'),4);
   const seq=(await admin.query("select source_id,aggregate_id::text from j11_private.events order by source_id::bigint")).rows;
   assert.equal(seq[0].aggregate_id,orderA);assert.equal(seq[1].aggregate_id,orderB);
   assert.equal(await reg(writer,pickupReceipt,sessionHash),orderA);assert.equal(await count('events'),2);
  });
  await test('B04 actual J08 source rollback and wrong session',async()=>{
   await intake.query('begin isolation level serializable');try{assert.equal(await scalar(intake,'select j08_private.open_case($1,$2,$3,$4)',[caseA,pickupReceipt,sessionHash,'j08_workshop_a']),true);assert.equal(await count('events'),2);}finally{await intake.query('rollback');}
   assert.equal(await open(caseA,pickupReceipt,secondSessionHash),false);
   assert.equal(await open(caseA,pickupReceipt,sessionHash),true);assert.equal(await open(caseB,secondReceipt,secondSessionHash),true);
   assert.equal(await open(randomUUID(),pickupReceipt,sessionHash),false);assert.equal(await count('events'),4);
   openIntent=await latest('workshop.case.opened.v1',w);assert.ok(openIntent);
  });
  await test('B05 100 concurrent acceptance calls, one durable fake receipt, no transport',async()=>{
   const pool=await Promise.all(Array.from({length:100},()=>c('j11_dispatcher')));
   const pids=await Promise.all(pool.map(db=>scalar(db,'select pg_backend_pid()')));assert.equal(new Set(pids).size,100);
   const results=await Promise.all(pool.map(db=>accept(openIntent,db)));
   assert.equal(results.length,100);assert.ok(results.every(x=>x==='SIMULATED_ACCEPTED'));
   concurrencyProof={calls:results.length,distinctConnections:new Set(pids).size};
   assert.equal(await count('fake_receipts'),1);assert.equal(await count('attempts'),1);
   for(const db of pool){await close(db);opened.splice(opened.indexOf(db),1);}
  });
  await test('B06 reader identity scope and no raw source/token fields',async()=>{
   const ar=(await readerA.query('select * from j11_private.read_mine()')).rows,br=(await readerB.query('select * from j11_private.read_mine()')).rows;
   assert.equal(ar.length,1);assert.equal(br.length,1);assert.notEqual(ar[0].intent_id,br[0].intent_id);assert.deepEqual(Object.keys(ar[0]).sort(),['event_type','intent_id','state']);
   assert.ok([...ar,...br].every(r=>r.state===null));
   const wr=(await readerWorkshop.query('select * from j11_private.read_mine()')).rows;
   assert.equal(wr.length,2);assert.ok(wr.every(r=>r.state===null));
   const adm=(await readerAdmin.query('select * from j11_private.read_mine()')).rows;
   assert.equal(adm.length,2);assert.ok(adm.every(r=>r.state==='PENDING'));
   assert.equal(await decide(caseA,0,'feasible',wrong),false);
  });
  await test('B07 actual technical decisions, link rotation, refusal, supersession and expiry',async()=>{
   assert.equal(await decide(caseA,0,'correction'),true);assert.equal(Number(await issue(caseA,0)),1);assert.equal(await decide(caseA,1,'feasible'),true);
   link=await rotate(caseA,1,sessionHash);const old=await latest('bat.action.required.v1',a);
   link=await rotate(caseA,1,sessionHash);const current=await latest('bat.action.required.v1',a);assert.notEqual(old,current);
   assert.equal(await accept(old),'CANCELLED_STALE');assert.equal(await accept(current),'SIMULATED_ACCEPTED');
   assert.equal(await tx(client,'select j08_private.refuse_bat($1,$2,$3,$4,$5,$6,$7)',[caseA,1,sessionHash,link,archiveDigest,true,'fr']),true);
   assert.ok(await latest('bat.refused.v1',a));assert.equal(Number(await issue(caseA,1)),2);
   assert.ok(await latest('bat.superseded.v1',w));assert.equal(await decide(caseA,2,'feasible'),true);link=await rotate(caseA,2,sessionHash);
   assert.equal(await tx(issuer,'select j08_private.expire_bat($1,$2,$3)',[caseA,2,archiveDigest]),true);
   assert.equal(await accept(await latest('bat.action.required.v1',a)),'CANCELLED_STALE');assert.ok(await latest('bat.expired.v1',a));
  });
  await test('B08 actual OTP approval captured without OTP/token, and infeasible second case',async()=>{
   assert.equal(Number(await issue(caseA,2)),3);assert.equal(await decide(caseA,3,'feasible'),true);link=await rotate(caseA,3,sessionHash);
   const code='123456',challenge=await tx(sender,'select j08_private.issue_otp($1,$2,$3,$4,$5,$6)',[caseA,3,sessionHash,link,archiveDigest,code]);assert.ok(challenge);
   assert.equal(await tx(client,'select j08_private.confirm_otp($1,$2,$3,$4,$5,$6,$7,$8,$9)',[caseA,3,sessionHash,link,archiveDigest,challenge,code,'lab-bat-v1','fr']),'approved');
   assert.ok(await latest('bat.approved.v1',a));assert.equal(await decide(caseB,0,'infeasible'),true);
   assert.ok(await latest('bat.infeasible.v1',w2));
   const raw=JSON.stringify((await admin.query('select envelope from j11_private.events')).rows);
   for(const forbidden of [link,sessionHash,challenge,archiveDigest,'token_hash','session_hash','"123456"'])assert.ok(!raw.includes(forbidden));
  });
  await test('B09 simulated payment source is admin only, idempotent',async()=>{
   const idem=randomUUID();const q='select j10_private.record_simulated_payment($1,$2,$3,$4)';
   const x=await scalar(writer,q,[token,orderA,idem,1]);assert.equal(await scalar(writer2,q,[token,orderA,idem,1]),x);
   assert.equal((await ids('payment.simulated.v1',actor)).length,1);assert.equal((await ids('payment.simulated.v1',a)).length,0);
  });
  await test('B10 all ten actual normalized source events match D1A and intent identity',async()=>{
   const rows=(await admin.query('select * from j11_private.events')).rows;assert.equal(new Set(rows.map(r=>r.event_type)).size,10);
   for(const row of rows){
    const n=normalizeEvent(row.envelope);assert.equal(n.status,'valid',row.event_type);
    const intents=(await admin.query('select * from j11_private.intents where event_id=$1',[row.event_id])).rows;
    for(const i of intents){
     const f={environment:'LAB',eventId:row.event_id,aggregateId:row.aggregate_id,aggregateVersion:Number(row.aggregate_version),current:true,invitation:row.event_type==='bat.action.required.v1'?{generationId:row.source_id,pending:true,feasible:true,linkValid:true,expiresAt:+i.expires_at}:null,recipients:[{recipientRef:i.recipient_ref,role:i.role_kind,locale:i.locale,active:true,bound:true,whatsappOptIn:true,smsAdmissible:true}]};
     const r=routeEvent(row.envelope,f,Date.parse(row.envelope.occurredAt));assert.equal(r.status,'planned');assert.equal(r.intents[0].intentId,i.intent_id);
    }
   }
  });
  await test('B11 revoke committed before acceptance, no retry or fallback',async()=>{
   const id=await latest('order.registered.v1',a);assert.equal(await set(pickupReceipt,a,true,false,true),true);
   const before=await count('fake_receipts');assert.equal(await accept(id),'SUPPRESSED');assert.equal(await accept(id),'SUPPRESSED');assert.equal(await count('fake_receipts'),before);
   assert.equal(await set(pickupReceipt,a,true,true,true),true);assert.equal(await accept(id),'SUPPRESSED');
  });
  await test('B12 concurrent consent revocation wins before final guard; scoped reader revoked',async()=>{
   const id=await latest('order.registered.v1',b),before=await count('fake_receipts');
   await manager.query('begin');try{
    assert.equal(await set(secondReceipt,b,false,false,false),true);
    const pid=await scalar(dispatch,'select pg_backend_pid()');
    const pending=accept(id);let blocked=false;
    for(let k=0;k<100;k++){if(await scalar(admin,"select coalesce((select wait_event_type='Lock' from pg_stat_activity where pid=$1),false)",[pid])){blocked=true;break;}await new Promise(r=>setTimeout(r,20));}
    await manager.query('commit');assert.equal(await pending,'CANCELLED_STALE');assert.equal(blocked,true);
   }catch(e){await manager.query('rollback');throw e;}
   assert.equal(await count('fake_receipts'),before);assert.equal((await readerB.query('select * from j11_private.read_mine()')).rows.length,0);
  });
  await test('B13 admin membership revoked, no administrative delivery or read',async()=>{
   const id=await latest('payment.simulated.v1',actor),before=await count('fake_receipts');
   await admin.query('update j10_private.memberships set active=false where actor=$1',[actor]);
   assert.equal(await accept(id),'CANCELLED_STALE');assert.equal(await count('fake_receipts'),before);assert.equal((await readerAdmin.query('select * from j11_private.read_mine()')).rows.length,0);
   await admin.query('update j10_private.memberships set active=true where actor=$1',[actor]);
  });
  await test('B14 replay duplicate and durable conflict quarantine in separate transaction',async()=>{
   // A current, otherwise admissible admin intent proves quarantine, not merely a stale BAT.
   const row=(await admin.query("select * from j11_private.events where event_type='order.registered.v1' and aggregate_id=$1",[orderA])).rows[0];
   const iid=await scalar(admin,"select intent_id from j11_private.intents where event_id=$1 and recipient_ref=$2",[row.event_id,actor]);
   assert.equal(await scalar(admin,"select state from j11_private.intents where intent_id=$1",[iid]),'PENDING');
   const compare=payload=>scalar(reconcile,'select j11_private.reconcile($1,$2)',[row.event_id,JSON.stringify(payload)]);
   assert.equal(await compare(row.envelope),'duplicate');
   assert.equal(await compare({...row.envelope,sourceId:'9999999'}),'invalid');
   const bad={...row.envelope,eventType:'payment.simulated.v1',eventId:eventIdentity(row.source_namespace,row.source_id,'payment.simulated.v1'),payload:{code:'SIMULATED_PAYMENT_RECORDED'}};
   assert.equal(normalizeEvent(bad).status,'valid');
   await admin.query('begin');try{
    assert.equal(await scalar(admin,'select j11_private.capture($1,$2,$3,$4,$5,$6,$7)',[row.source_namespace,row.source_id,bad.eventType,row.aggregate_id,row.aggregate_version,row.receipt_id,row.occurred_at]),'conflict');
   }finally{await admin.query('rollback');}
   assert.equal(await scalar(admin,"select count(*)::int from j11_private.audit where event_id=$1 and reason='CONFLICT'",[row.event_id]),0);
   assert.equal(await compare(bad),'conflict');assert.equal(await compare(bad),'conflict');
   assert.equal(await scalar(admin,"select count(*)::int from j11_private.audit where event_id=$1 and reason='CONFLICT'",[row.event_id]),1);
   const before=await count('fake_receipts');assert.equal(await accept(iid),'CANCELLED_STALE');assert.equal(await count('fake_receipts'),before);
  });
  await test('B15 final acceptance rollback is atomic',async()=>{
   const id=await latest('bat.expired.v1',actor),before=await count('fake_receipts');
   // Expired version is stale now. Use an unaccepted current order admin intention instead.
   const current=await scalar(admin,"select i.intent_id from j11_private.intents i join j11_private.events e using(event_id) where e.event_type='order.registered.v1' and e.aggregate_id=$1 and i.recipient_ref=$2",[orderB,actor]);assert.ok(id&&current);
   await dispatch.query('begin');try{assert.equal(await accept(current),'SIMULATED_ACCEPTED');assert.equal(await count('fake_receipts'),before);}finally{await dispatch.query('rollback');}
   assert.equal(await count('fake_receipts'),before);assert.equal(await accept(current),'SIMULATED_ACCEPTED');assert.equal(await count('fake_receipts'),before+1);
  });
  await test('B16 workshop reassignment fixture blocks old intent and reader; no cross-workshop leakage',async()=>{
   const id=await latest('bat.infeasible.v1',w2),before=await count('fake_receipts');assert.ok(id);
   // Fixture administrator only: simulate a stale recipient assignment while actual J08 stays assigned to A.
   await admin.query("update j11_private.consent_fixtures set workshop='j08_workshop_b' where receipt_id=$1 and recipient_ref=$2",[secondReceipt,w2]);
   assert.equal(await accept(id),'CANCELLED_STALE');assert.equal(await count('fake_receipts'),before);
   const wr=(await readerWorkshop.query('select * from j11_private.read_mine()')).rows;assert.ok(!wr.some(r=>r.intent_id===id));
  });
  await test('B17 immutable evidence and no public grants',async()=>{
   for(const table of ['events','audit','attempts','fake_receipts'])await denied(()=>admin.query('delete from j11_private.'+table));
   assert.equal(await scalar(admin,"select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='j11_private' and exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x where x.grantee=0 and x.privilege_type='EXECUTE')"),0);
   assert.equal(await scalar(admin,"select rolcanlogin from pg_roles where rolname='j11_owner'"),false);
  });
  await test('B18 cold physical snapshot restore, exact seven-table evidence, no replay reset',async()=>{
   const tables=['events','intents','deliveries','attempts','fake_receipts','audit','consent_fixtures'];
   const evidence=async db=>Promise.all(tables.map(async t=>{
    const value=await scalar(db,"select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text),'[]'::jsonb)::text from j11_private."+t+" x");
    return {table:t,count:await count(t,db),digest:createHash('sha256').update(value).digest('hex')};
   }));
   const before=await evidence(admin);
   const {db:restored,files,manifestDigest}=await restoreSnapshot();restoredAdmin=restored;opened.length=0;
   assert.ok(Number.isInteger(files)&&files>0);assert.match(manifestDigest,/^[a-f0-9]{64}$/);
   assert.deepEqual(await evidence(restored),before);
   const fresh=await c('j11_dispatcher');assert.equal(await accept(openIntent,fresh),'SIMULATED_ACCEPTED');
   assert.deepEqual(await evidence(restored),before);
   await close(fresh);opened.splice(opened.indexOf(fresh),1);
   restoreProof={files,manifestDigest,tablesVerified:before.length,tableDigestsMatch:true,replayDidNotMutate:true};
  });
  assert.equal(checks.length,18);console.log('J11_D1B_RESULT '+JSON.stringify({passed:checks.length,total:18,concurrency:concurrencyProof,restore:restoreProof}));
  if(process.env.J11_WORKER_LAB==='YES'){
   const {qualifyWorker}=await import('./notification-worker-tests.mjs');
   await qualifyWorker({admin:restoredAdmin,connect,close,scalar,denied,login,creds,token,actor,a,caseA,orderA,orderB,pickupReceipt,sessionHash,archiveBytes,archiveDigest,restartWorkerDb});
  }
 }finally{
  for(const db of opened)await close(db);
  if(process.env.J11_EVIDENCE)writeFileSync(process.env.J11_EVIDENCE,JSON.stringify({sha:process.env.GITHUB_SHA,checks,scope:'LAB',concurrency:concurrencyProof,restore:restoreProof},null,2));
 }
}
