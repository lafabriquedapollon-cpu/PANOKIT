import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import EmbeddedPostgres from 'embedded-postgres';
import pgDriver from 'pg';
const {Client}=pgDriver;
assert.deepEqual(process.argv.slice(2),['--disposable-lab']);
assert(process.getuid()!==0);
const req=createRequire(import.meta.url);
const {PILOT_MODEL,REQUIRED_EVIDENCE,industrialDigest,readApprovedPilotFormat}=req(process.env.J03_ADMISSION);
const {createIndustrialPgReadPort}=req(process.env.J03_PORT);
const dir=mkdtempSync(join(tmpdir(),'panokit-j03-')),db='panokit_j03_industrial_lab',port=55449;
const pw=randomBytes(32).toString('hex');
const pg=new EmbeddedPostgres({databaseDir:dir,user:'postgres',password:pw,port,authMethod:'scram-sha-256',persistent:true,postgresFlags:['-c','listen_addresses=127.0.0.1'],autoRehydrateSymlinks:true,onLog:()=>{},onError:()=>{}});
const clients=[],creds={},roles=['j03_editor','j03_approver','j03_revoker','j03_reader','j03_outsider'];let started=false,attempted=false,passed=0;
async function connect(user,password,database=db){const c=new Client({host:'127.0.0.1',port,database,user,password,connectionTimeoutMillis:5000,statement_timeout:10000,query_timeout:15000});clients.push(c);await c.connect();return c;}
const scalar=async(c,q,a=[])=>Object.values((await c.query(q,a)).rows[0])[0];
const denied=fn=>assert.rejects(fn,e=>e?.code==='42501');
async function test(name,fn){await fn();passed++;console.log('J03_C '+JSON.stringify({name,status:'PASS'}))}
function fixture(revision,formatId='test-only'){return {modelId:PILOT_MODEL,formatId,revision,widthMm:101+revision,heightMm:202,depthMm:30,labelFr:'TEST_ONLY',labelAr:'اختبار',evidence:REQUIRED_EVIDENCE.map((kind,i)=>({kind,privateRef:'fixture_evidence_'+i,sha256:String(i+1).repeat(64)}))}}
const save=(c,r,d=industrialDigest(r))=>scalar(c,'select j03_private.save_draft($1,$2,$3,$4)',[r.formatId,r.revision-1,JSON.stringify(r),d]);
const decide=(c,r,event,d=industrialDigest(r))=>scalar(c,'select j03_private.record_decision($1,$2,$3,$4)',[r.formatId,r.revision,d,event]);
const read=(c,id='test-only')=>readApprovedPilotFormat(createIndustrialPgReadPort(c,id));
let admin,reader;
try{
 await pg.initialise();attempted=true;await pg.start();started=true;
 const boot=await connect('postgres',pw,'postgres');
 const info=(await boot.query("select current_setting('server_version_num')::int as version,current_setting('listen_addresses') as bind")).rows[0];assert.equal(info.version,170012);assert.equal(info.bind,'127.0.0.1');console.log('J03_PG '+JSON.stringify(info));
 await boot.query('create database '+db);
 for(const role of roles){creds[role]=randomBytes(32).toString('hex');await boot.query("create role "+role+" login password '"+creds[role]+"' nosuperuser nocreatedb nocreaterole noreplication nobypassrls");}
 admin=await connect('postgres',pw);await admin.query('revoke connect,temporary on database '+db+' from public');await admin.query('grant connect on database '+db+' to '+roles.join(','));await admin.query('revoke create on schema public from public');
 await admin.query(readFileSync(new URL('./industrial-lab.sql',import.meta.url),'utf8'));
 const [editor,approver,revoker,rd,outsider]=await Promise.all(roles.map(r=>connect(r,creds[r])));reader=rd;
 const r1=fixture(1),r2=fixture(2),r3=fixture(3);
 await test('C01 empty and unknown format',async()=>{assert.equal(await read(reader),null);assert.equal(await read(reader,'other'),null)});
 await test('C02 role separation and no direct table access',async()=>{for(const c of [editor,approver,revoker,reader,outsider]){await denied(()=>c.query('select * from j03_private.revisions'));await denied(()=>c.query("update j03_private.events set event='approved'"));}await denied(()=>save(reader,r1));await denied(()=>save(approver,r1));await denied(()=>decide(editor,r1,'approved'));await denied(()=>decide(revoker,r1,'approved'));await denied(()=>decide(approver,r1,'withdrawn'));await denied(()=>outsider.query("select j03_private.read_snapshot('test-only')"));await denied(()=>editor.query("select j03_private.read_snapshot('test-only')"));await denied(()=>reader.query('set role j03_owner'));assert.equal(await read(admin),null)});
 await test('C03 draft persists but is invisible',async()=>{assert.equal(Number(await save(editor,r1)),1);assert.equal(await read(reader),null);assert.equal(Number(await scalar(admin,'select count(*) from j03_private.revisions')),1)});
 await test('C04 wrong digest and wrong revision do not approve',async()=>{assert.equal(await decide(approver,r1,'approved','f'.repeat(64)),false);assert.equal(await decide(approver,r2,'approved'),false);assert.equal(await read(reader),null)});
 await test('C05 exact approval yields minimal nonorderable projection',async()=>{assert.equal(await decide(approver,r1,'approved'),true);assert.equal(await decide(approver,r1,'approved'),false);const p=await read(reader);assert.deepEqual(p,{id:r1.formatId,revision:1,widthMm:r1.widthMm,heightMm:r1.heightMm,depthMm:r1.depthMm,labelFr:r1.labelFr,labelAr:r1.labelAr,orderable:false});assert(!JSON.stringify(p).includes('evidence'));assert.equal(await scalar(admin,"select actor::text from j03_private.events where event='approved'"),'j03_approver')});
 await test('C06 append only and next revision hides old approval',async()=>{assert.equal(Number(await save(editor,r2)),2);assert.equal(await read(reader),null);assert.equal(await decide(approver,r1,'approved'),false);assert.equal(Number(await scalar(admin,'select count(*) from j03_private.revisions')),2);assert.equal(await decide(approver,r2,'approved'),true);assert.equal((await read(reader)).revision,2)});
 await test('C07 withdrawal terminal and auditable',async()=>{assert.equal(await decide(revoker,r2,'withdrawn'),true);assert.equal(await read(reader),null);assert.equal(await decide(approver,r2,'approved'),false);assert.equal(await decide(revoker,r2,'withdrawn'),false);assert.equal(await scalar(admin,"select actor::text from j03_private.events where event='withdrawn'"),'j03_revoker')});
 await test('C08 concurrent optimistic writers one winner',async()=>{const second=await connect('j03_editor',creds.j03_editor);const outcomes=await Promise.allSettled([save(editor,r3),save(second,{...r3,widthMm:999})]);assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);const loser=outcomes.find(x=>x.status==='rejected');assert.equal(loser.reason.code,'40001');assert.equal(Number(await scalar(admin,'select count(*) from j03_private.revisions')),3);assert.equal(await read(reader),null)});
 await test('C09 validly shaped but false digest cannot publish',async()=>{const r=fixture(1,'bad-digest'),bad='e'.repeat(64);assert.equal(Number(await save(editor,r,bad)),1);assert.equal(await decide(approver,r,'approved',bad),true);assert.equal(await read(reader,'bad-digest'),null)});
 await test('C10 uncommitted decision not visible, rollback leaves no approval',async()=>{const r=fixture(1,'transaction');await save(editor,r);await approver.query('begin');try{assert.equal(await decide(approver,r,'approved'),true);assert.equal(await read(reader,r.formatId),null);}finally{await approver.query('rollback')}assert.equal(await read(reader,r.formatId),null);assert.equal(await decide(approver,r,'approved'),true);assert.equal((await read(reader,r.formatId)).revision,1)});
 await test('C11 persistent restart, approved and withdrawn state survive',async()=>{for(const c of clients.splice(0))await c.end();await pg.stop();started=false;await pg.start();started=true;reader=await connect('j03_reader',creds.j03_reader);admin=await connect('postgres',pw);assert.equal(await read(reader),null);assert.equal((await read(reader,'transaction')).revision,1);assert.equal(Number(await scalar(admin,"select count(*) from j03_private.events where event='withdrawn'")),1)});
 await test('C12 unavailable reader fails closed',async()=>{await reader.end();clients.splice(clients.indexOf(reader),1);assert.equal(await read(reader,'transaction'),null)});
 assert.equal(passed,12);console.log('J03_C_RESULT '+JSON.stringify({passed,failed:0,notRun:0}));

 // SCHEMA-01: independent candidate, same disposable PostgreSQL process. Superuser here is
 // fixture-only; this does NOT qualify a runtime session, grant, or permission policy.
 await admin.query(readFileSync(new URL('./industrial-schema-candidate.sql',import.meta.url),'utf8'));
 const {createIndustrialPgDraftPort}=req(join(process.env.J03_PORT,'../industrial-pg-draft.js'));
 const ns='panokit_industrial_private.',format='test-draft-pg',actor='00000000-0000-4000-8000-000000000101';
 await admin.query('insert into '+ns+'industrial_dossiers(format_id) values($1)',[format]);
 await admin.query('insert into '+ns+"industrial_assignments(format_id,actor_id,responsibility,capabilities) values($1,$2,'contributor',ARRAY['replace_technical','replace_commercial','replace_evidence'])",[format,actor]);
 const makePort=(failReceipt=false)=>createIndustrialPgDraftPort({async connect(){
  const c=await connect('postgres',pw);
  return {query(sql,args){if(failReceipt&&sql.startsWith('insert into '+ns+'industrial_receipts'))return c.query(sql,[...args.slice(0,3),'INVALID',args[4]]);return c.query(sql,args);},async release(){await c.end();clients.splice(clients.indexOf(c),1);}};
 }},{async lockVerifiedActor(_tx,credential){return credential==='TEST_ONLY'?actor:null;},async checkVerifiedActor(_tx,who){return who===actor;}});
 const command=(sequence,id,label)=>JSON.stringify({commandId:id,formatId:format,expectedSequence:sequence,action:'edit',draft:{legacy:{labelFr:label}}});
 const first=command(0,'TEST_DRAFT_PG_0001','TEST_ONLY');
 const count=async(table)=>Number(await scalar(admin,'select count(*) from '+ns+table));
 let draftPassed=0;
 async function draftTest(name,fn){await fn();draftPassed++;console.log('SCHEMA01 '+JSON.stringify({name,status:'PASS'}));}
 await draftTest('PG-DRAFT-01 closed schema and denied session',async()=>{
  const no=await connect('j03_outsider',creds.j03_outsider);await denied(()=>no.query('select * from '+ns+'industrial_dossiers'));
  assert.deepEqual(await makePort().execute('UNVERIFIED',first),{ok:false,reason:'denied'});assert.equal(await count('industrial_revisions'),0);
 });
 await draftTest('PG-DRAFT-02 atomic draft plus historical receipt',async()=>{
  const r=await makePort().execute('TEST_ONLY',first);assert.deepEqual(r,{ok:true,receipt:{formatId:format,sequence:1,revision:1,state:'draft',orderable:false},replayed:false});
  for(const table of ['industrial_revisions','industrial_events','industrial_receipts'])assert.equal(await count(table),1);
  const replay=await makePort().execute('TEST_ONLY',first);assert.deepEqual(replay,{...r,replayed:true});
  assert.deepEqual(await makePort().execute('TEST_ONLY',command(0,'TEST_DRAFT_PG_0001','OTHER')),{ok:false,reason:'conflict'});
 });
 await draftTest('PG-DRAFT-03 concurrent writers one winner',async()=>{
  const rs=await Promise.all([makePort().execute('TEST_ONLY',command(1,'TEST_DRAFT_PG_0002','TEST_A')),makePort().execute('TEST_ONLY',command(1,'TEST_DRAFT_PG_0003','TEST_B'))]);
  assert.equal(rs.filter(r=>r.ok).length,1);assert.equal(rs.filter(r=>!r.ok&&r.reason==='conflict').length,1);
  for(const table of ['industrial_revisions','industrial_events','industrial_receipts'])assert.equal(await count(table),2);
 });
 await draftTest('PG-DRAFT-04 SQL failure rolls back revision/event/CAS/receipt',async()=>{
  assert.deepEqual(await makePort(true).execute('TEST_ONLY',command(2,'TEST_DRAFT_PG_0004','TEST_ROLLBACK')),{ok:false,reason:'unavailable'});
  for(const table of ['industrial_revisions','industrial_events','industrial_receipts'])assert.equal(await count(table),2);
  assert.equal(await scalar(admin,'select sequence from '+ns+'industrial_dossiers where format_id=$1',[format]),2);
 });
 await draftTest('PG-DRAFT-05 revoked assignment denies even historical replay',async()=>{
  await admin.query('update '+ns+'industrial_assignments set revoked_at=clock_timestamp() where format_id=$1 and actor_id=$2',[format,actor]);
  assert.deepEqual(await makePort().execute('TEST_ONLY',first),{ok:false,reason:'denied'});
  assert.equal(await count('industrial_receipts'),2);
 });
 assert.equal(draftPassed,5);console.log('SCHEMA01_RESULT '+JSON.stringify({passed:draftPassed,failed:0,notRun:0}));

 // Explicit scoped technical editing: preserve protected fields on the same existing database.
 const scopeFormat='test-section-pg',technicalActor='00000000-0000-4000-8000-000000000102';
 await admin.query('insert into '+ns+'industrial_dossiers(format_id) values($1)',[scopeFormat]);
 await admin.query('insert into '+ns+"industrial_assignments(format_id,actor_id,responsibility,capabilities) values($1,$2,'contributor',ARRAY['replace_technical','replace_commercial','replace_evidence']),($1,$3,'contributor',ARRAY['replace_technical'])",[scopeFormat,actor,technicalActor]);
 const sectionPort=(who)=>createIndustrialPgDraftPort({async connect(){
  const c=await connect('postgres',pw);return {query:(sql,args)=>c.query(sql,args),async release(){await c.end();clients.splice(clients.indexOf(c),1);}};
 }},{async lockVerifiedActor(_tx,credential){return credential==='TEST_ONLY'?who:null;},async checkVerifiedActor(_tx,verified){return verified===who;}});
 const scoped=(sequence,id,draft,action='edit_technical',formatId=scopeFormat)=>JSON.stringify({commandId:id,formatId,expectedSequence:sequence,action,draft});
 const old={legacy:{labelFr:'TEST_OLD',widthMm:100,evidence:[{kind:'dimensions',privateRef:'TEST_ONLY',sha256:'a'.repeat(64)}]},details:{commercial:{factoryCostMinor:123,currency:'MAD'},dimensions:{massG:12}}};
 const latest=async()=>scalar(admin,'select draft from '+ns+'industrial_revisions where format_id=$1 order by revision desc limit 1',[scopeFormat]);
 let sectionPassed=0;
 async function sectionTest(name,fn){await fn();sectionPassed++;console.log('SECTION01 '+JSON.stringify({name,status:'PASS'}));}
 await sectionTest('technical-only actor cannot use full edit or other dossier',async()=>{
  assert.equal((await sectionPort(actor).execute('TEST_ONLY',scoped(0,'TEST_SECTION_0001',old,'edit'))).ok,true);
  assert.deepEqual(await sectionPort(technicalActor).execute('TEST_ONLY',scoped(1,'TEST_SECTION_0002',{},'edit')),{ok:false,reason:'denied'});
  assert.deepEqual(await sectionPort(technicalActor).execute('TEST_ONLY',scoped(2,'TEST_SECTION_0002',{},'edit_technical',format)),{ok:false,reason:'denied'});
 });
 await sectionTest('technical patch preserves omitted data and protected sections',async()=>{
  const raw=scoped(1,'TEST_SECTION_0003',{legacy:{labelFr:'TEST_NEW'},details:{dimensions:{massG:15}}});
  const r=await sectionPort(technicalActor).execute('TEST_ONLY',raw);assert.deepEqual(r,{ok:true,receipt:{formatId:scopeFormat,sequence:2,revision:2,state:'draft',orderable:false},replayed:false});
  assert.deepEqual(await latest(),{...old,legacy:{...old.legacy,labelFr:'TEST_NEW'},details:{...old.details,dimensions:{massG:15}}});
  assert.deepEqual(await sectionPort(technicalActor).execute('TEST_ONLY',raw),{...r,replayed:true});
  const authors=await scalar(admin,'select contributors::text[] from '+ns+'industrial_revisions where format_id=$1 and revision=2',[scopeFormat]);assert.deepEqual(authors,[actor,technicalActor]);
 });
 await sectionTest('protected input refused even if empty; no mutation',async()=>{
  const before=await latest();
  for(const draft of [{legacy:{evidence:[]}},{details:{commercial:{}}},{details:{commercial:{factoryCostMinor:1}}},{actorId:actor}]){
   assert.deepEqual(await sectionPort(technicalActor).execute('TEST_ONLY',scoped(2,'TEST_SECTION_0004',draft)),{ok:false,reason:'invalid'});
  }
  assert.deepEqual(await latest(),before);
  assert.equal(await scalar(admin,'select sequence from '+ns+'industrial_dossiers where format_id=$1',[scopeFormat]),2);
 });
 await sectionTest('revocation blocks scoped replay',async()=>{
  await admin.query('update '+ns+'industrial_assignments set revoked_at=clock_timestamp() where format_id=$1 and actor_id=$2',[scopeFormat,technicalActor]);
  assert.deepEqual(await sectionPort(technicalActor).execute('TEST_ONLY',scoped(1,'TEST_SECTION_0003',{legacy:{labelFr:'TEST_NEW'},details:{dimensions:{massG:15}}})),{ok:false,reason:'denied'});
 });
 assert.equal(sectionPassed,4);console.log('SECTION01_RESULT '+JSON.stringify({passed:sectionPassed,failed:0,notRun:0}));

 // VALIDATION01 reuses the canonical existing E2 synthetic document fixture.
 function completeFixture(id='test-format-a',revision=1) {
  return {schema:'panokit-industrial-v2',legacy:{modelId:PILOT_MODEL,formatId:id,revision,widthMm:100,heightMm:80,depthMm:20,labelFr:'TEST uniquement',labelAr:'اختبار فقط',evidence:REQUIRED_EVIDENCE.map(kind=>({kind,privateRef:'TEST_ONLY_'+kind+'_0000',sha256:'a'.repeat(64)}))},manufacturer:{reference:'TEST_ONLY',documentVersion:'TEST-1',documentDate:'2026-01-01'},details:{dimensions:{widthToleranceMm:1,heightToleranceMm:1,depthToleranceMm:1,massG:50},bom:[{id:'test-b',partRef:'TEST_B',material:'TEST_ONLY',finish:'TEST_ONLY',quantity:2,unit:'piece'},{id:'test-a',partRef:'TEST_A',material:'TEST_ONLY',finish:'TEST_ONLY',quantity:1,unit:'piece'}],electrical:{lighting:'TEST_ONLY',supply:'TEST_ONLY',ratedVoltageMv:100,ratedPowerMw:100,use:'indoor'},mounting:{method:'TEST_ONLY',allowedSupports:'TEST_ONLY',installationInstructions:'TEST_ONLY',installerResponsibility:'TEST_ONLY'},artwork:{usableWidthMm:90,usableHeightMm:70,frArRules:'TEST_ONLY',logoRules:'TEST_ONLY'},packaging:{widthMm:120,heightMm:90,depthMm:25,grossMassG:60,transportConstraints:'TEST_ONLY'},commercial:{currency:'MAD',factoryCostMinor:123,leadMinDays:1,leadMaxDays:2,conditions:'TEST_ONLY'},quality:{inspection:'TEST_ONLY',acceptanceCriteria:'TEST_ONLY',afterSalesLimits:'TEST_ONLY'}}};
}
 const validationFormat='test-validation-pg';
 await admin.query('insert into '+ns+'industrial_dossiers(format_id) values($1)',[validationFormat]);
 await admin.query('insert into '+ns+"industrial_assignments(format_id,actor_id,responsibility,capabilities) values($1,$2,'contributor',ARRAY['replace_technical','replace_commercial','replace_evidence','submit']),($1,$3,'contributor',ARRAY['replace_technical'])",[validationFormat,actor,technicalActor]);
 const submit=(sequence,id)=>JSON.stringify({commandId:id,formatId:validationFormat,expectedSequence:sequence,action:'submit'});
 const vEdit=(sequence,id,draft)=>scoped(sequence,id,draft,'edit',validationFormat);
 const readV=()=>admin.query('select sequence,revision,state from '+ns+'industrial_dossiers where format_id=$1',[validationFormat]).then(r=>r.rows[0]);
 let validationPassed=0;
 async function validationTest(name,fn){await fn();validationPassed++;console.log('VALIDATION01 '+JSON.stringify({name,status:'PASS'}));}
 await validationTest('incomplete draft cannot submit; no state or event change',async()=>{
  assert.equal((await sectionPort(actor).execute('TEST_ONLY',vEdit(0,'VALIDATION_EDIT_01',{}))).ok,true);
  assert.deepEqual(await sectionPort(actor).execute('TEST_ONLY',submit(1,'VALIDATION_SUB_001')),{ok:false,reason:'invalid'});
  assert.deepEqual(await readV(),{sequence:1,revision:1,state:'draft'});
 });
 await validationTest('complete draft submits exact revision with minimal receipt and replay',async()=>{
  const doc=completeFixture(validationFormat,2);
  const {modelId,formatId,revision,...legacy}=doc.legacy;
  assert.equal((await sectionPort(actor).execute('TEST_ONLY',vEdit(1,'VALIDATION_EDIT_02',{legacy,manufacturer:doc.manufacturer,details:doc.details}))).ok,true);
  const raw=submit(2,'VALIDATION_SUB_002');
  assert.deepEqual(await sectionPort(technicalActor).execute('TEST_ONLY',raw),{ok:false,reason:'denied'});
  const result=await sectionPort(actor).execute('TEST_ONLY',raw);
  assert.deepEqual(result,{ok:true,receipt:{formatId:validationFormat,sequence:3,revision:2,state:'submitted',orderable:false},replayed:false});
  assert.deepEqual(await sectionPort(actor).execute('TEST_ONLY',raw),{...result,replayed:true});
  assert.deepEqual(await readV(),{sequence:3,revision:2,state:'submitted'});
  assert.equal(Number(await scalar(admin,'select count(*) from '+ns+'industrial_revisions where format_id=$1',[validationFormat])),2);
  assert.equal(await scalar(admin,'select legacy_digest from '+ns+'industrial_events where format_id=$1 and sequence=3',[validationFormat]),industrialDigest(doc.legacy));
  const {industrialV2Digest}=req(join(process.env.J03_PORT,'../industrial-contract-v2.js'));
  assert.equal(await scalar(admin,'select digest from '+ns+'industrial_events where format_id=$1 and sequence=3',[validationFormat]),industrialV2Digest(doc));
 });
 await validationTest('submitted revision cannot be edited; revoked submit cannot replay',async()=>{
  assert.deepEqual(await sectionPort(actor).execute('TEST_ONLY',vEdit(3,'VALIDATION_EDIT_03',{})),{ok:false,reason:'conflict'});
  await admin.query('update '+ns+'industrial_assignments set revoked_at=clock_timestamp() where format_id=$1 and actor_id=$2',[validationFormat,actor]);
  assert.deepEqual(await sectionPort(actor).execute('TEST_ONLY',submit(2,'VALIDATION_SUB_002')),{ok:false,reason:'denied'});
  assert.deepEqual(await readV(),{sequence:3,revision:2,state:'submitted'});
 });
 assert.equal(validationPassed,3);console.log('VALIDATION01_RESULT '+JSON.stringify({passed:validationPassed,failed:0,notRun:0}));

 // REVIEW01: same disposable PG17 database and synthetic identities/evidence.
 const controller='00000000-0000-4000-8000-000000000103',approvingActor='00000000-0000-4000-8000-000000000104';
 await admin.query('insert into '+ns+"industrial_assignments(format_id,actor_id,responsibility,capabilities) values($1,$2,'controller',ARRAY['review']),($1,$3,'approver',ARRAY['approve','reject'])",[validationFormat,controller,approvingActor]);
 const verifiedFixture={async verify(_tx,_doc,b){return {...b,verified:true,proofRef:'TEST_ONLY_PROOF'};}};
 const reviewPort=(who,proof,failReceipt=false)=>createIndustrialPgDraftPort({async connect(){
  const c=await connect('postgres',pw);return {query(sql,args){if(failReceipt&&sql.startsWith('insert into '+ns+'industrial_receipts'))return c.query(sql,[...args.slice(0,3),'INVALID',args[4]]);return c.query(sql,args);},async release(){await c.end();clients.splice(clients.indexOf(c),1);}};
 }},{async lockVerifiedActor(_tx,credential){return credential==='TEST_ONLY'?who:null;},async checkVerifiedActor(_tx,verified){return verified===who;}},proof);
 const bRow=(await admin.query('select legacy_digest as "legacyDigest",digest from '+ns+'industrial_events where format_id=$1 and sequence=3',[validationFormat])).rows[0];
 const binding={formatId:validationFormat,revision:2,...bRow},decisionBinding={revision:2,...bRow};
 const reviewRaw=(sequence,id,decision='positive',reason,b=binding)=>JSON.stringify({commandId:id,formatId:validationFormat,expectedSequence:sequence,action:'review',binding:b,decision,...(reason===undefined?{}:{reason})});
 const approveRaw=(sequence,id,b=decisionBinding)=>JSON.stringify({commandId:id,formatId:validationFormat,expectedSequence:sequence,action:'approve',binding:b});
 const reviewCount=async()=>Number(await scalar(admin,'select count(*) from '+ns+'industrial_reviews where format_id=$1',[validationFormat]));
 let reviewPassed=0;
 async function reviewTest(name,fn){await fn();reviewPassed++;console.log('REVIEW01 '+JSON.stringify({name,status:'PASS'}));}
 await reviewTest('approval without review and unauthorized review denied',async()=>{
  assert.deepEqual(await reviewPort(approvingActor,verifiedFixture).execute('TEST_ONLY',approveRaw(3,'REVIEW_APPROVE_01')),{ok:false,reason:'unverified'});
  assert.deepEqual(await reviewPort(approvingActor).execute('TEST_ONLY',reviewRaw(3,'REVIEW_CONTROL_01')),{ok:false,reason:'denied'});
  assert.deepEqual(await reviewPort(controller).execute('TEST_ONLY',reviewRaw(3,'REVIEW_CONTROL_01','positive',undefined,{...binding,revision:1})),{ok:false,reason:'invalid'});
  assert.equal(await reviewCount(),0);
 });
 await reviewTest('positive review atomic replay and rollback',async()=>{
  const raw=reviewRaw(3,'REVIEW_CONTROL_02');
  assert.deepEqual(await reviewPort(controller,undefined,true).execute('TEST_ONLY',raw),{ok:false,reason:'unavailable'});
  assert.equal(await reviewCount(),0);assert.equal((await readV()).sequence,3);
  const result=await reviewPort(controller).execute('TEST_ONLY',raw);
  assert.deepEqual(result,{ok:true,receipt:{formatId:validationFormat,sequence:4,revision:2,state:'submitted',orderable:false},replayed:false});
  assert.deepEqual(await reviewPort(controller).execute('TEST_ONLY',raw),{...result,replayed:true});
  assert.equal(await reviewCount(),1);
  assert.deepEqual(await reviewPort(approvingActor).execute('TEST_ONLY',approveRaw(4,'REVIEW_APPROVE_02')),{ok:false,reason:'unverified'});
 });
 await reviewTest('correction supersedes positive review; stale approval refused',async()=>{
  const result=await reviewPort(controller).execute('TEST_ONLY',reviewRaw(4,'REVIEW_CONTROL_03','correction','TEST correction'));
  assert.equal(result.ok,true);
  assert.deepEqual(await reviewPort(approvingActor,verifiedFixture).execute('TEST_ONLY',approveRaw(4,'REVIEW_APPROVE_03')),{ok:false,reason:'conflict'});
  assert.deepEqual(await reviewPort(approvingActor,verifiedFixture).execute('TEST_ONLY',approveRaw(5,'REVIEW_APPROVE_04')),{ok:false,reason:'unverified'});
  assert.equal(await reviewCount(),2);
 });
 await reviewTest('new positive review and independent proof required; approval nonorderable',async()=>{
  assert.equal((await reviewPort(controller).execute('TEST_ONLY',reviewRaw(5,'REVIEW_CONTROL_04'))).ok,true);
  const raw=approveRaw(6,'REVIEW_APPROVE_05');
  assert.deepEqual(await reviewPort(approvingActor,{async verify(){return {verified:true};}}).execute('TEST_ONLY',raw),{ok:false,reason:'unverified'});
  assert.deepEqual(await reviewPort(controller,verifiedFixture).execute('TEST_ONLY',raw),{ok:false,reason:'denied'});
  const result=await reviewPort(approvingActor,verifiedFixture).execute('TEST_ONLY',raw);
  assert.deepEqual(result,{ok:true,receipt:{formatId:validationFormat,sequence:7,revision:2,state:'approved',orderable:false},replayed:false});
  assert.deepEqual(await reviewPort(approvingActor,verifiedFixture).execute('TEST_ONLY',raw),{...result,replayed:true});
  assert.equal(await scalar(admin,'select proof_ref from '+ns+'industrial_events where format_id=$1 and sequence=7',[validationFormat]),'TEST_ONLY_PROOF');
  assert.equal(await reviewCount(),3);
 });
 assert.equal(reviewPassed,4);console.log('REVIEW01_RESULT '+JSON.stringify({passed:reviewPassed,failed:0,notRun:0}));

 // LIFECYCLE01: existing candidate, no live withdrawal or role provisioning.
 const revokerActor='00000000-0000-4000-8000-000000000105';
 await admin.query('insert into '+ns+"industrial_assignments(format_id,actor_id,responsibility,capabilities) values($1,$2,'revoker',ARRAY['withdraw'])",[validationFormat,revokerActor]);
 const decisionRaw=(sequence,id,action,reason,b=decisionBinding)=>JSON.stringify({commandId:id,formatId:validationFormat,expectedSequence:sequence,action,binding:b,reason});
 let lifecyclePassed=0;
 async function lifecycleTest(name,fn){await fn();lifecyclePassed++;console.log('LIFECYCLE01 '+JSON.stringify({name,status:'PASS'}));}
 await lifecycleTest('withdraw requires distinct capability, exact revision and nonempty reason',async()=>{
  const raw=decisionRaw(7,'WITHDRAW_TEST_0001','withdraw','TEST withdrawal');
  assert.deepEqual(await reviewPort(approvingActor).execute('TEST_ONLY',raw),{ok:false,reason:'denied'});
  assert.deepEqual(await reviewPort(revokerActor).execute('TEST_ONLY',decisionRaw(7,'WITHDRAW_TEST_0002','withdraw','TEST',{...decisionBinding,revision:1})),{ok:false,reason:'conflict'});
  assert.deepEqual(await reviewPort(revokerActor).execute('TEST_ONLY',decisionRaw(7,'WITHDRAW_TEST_0003','withdraw','')),{ok:false,reason:'invalid'});
  assert.deepEqual(await readV(),{sequence:7,revision:2,state:'approved'});
 });
 await lifecycleTest('withdrawal rolls back on receipt failure and replays without new event',async()=>{
  const raw=decisionRaw(7,'WITHDRAW_TEST_0004','withdraw','TEST withdrawal');
  assert.deepEqual(await reviewPort(revokerActor,undefined,true).execute('TEST_ONLY',raw),{ok:false,reason:'unavailable'});
  assert.deepEqual(await readV(),{sequence:7,revision:2,state:'approved'});
  const result=await reviewPort(revokerActor).execute('TEST_ONLY',raw);
  assert.deepEqual(result,{ok:true,receipt:{formatId:validationFormat,sequence:8,revision:2,state:'withdrawn',orderable:false},replayed:false});
  assert.deepEqual(await reviewPort(revokerActor).execute('TEST_ONLY',raw),{...result,replayed:true});
  assert.deepEqual(await reviewPort(revokerActor).execute('TEST_ONLY',decisionRaw(8,'WITHDRAW_TEST_0005','withdraw','TEST repeat')),{ok:false,reason:'conflict'});
  assert.equal(await scalar(admin,'select reason from '+ns+'industrial_events where format_id=$1 and sequence=8',[validationFormat]),'TEST withdrawal');
  await admin.query('update '+ns+'industrial_assignments set revoked_at=clock_timestamp() where format_id=$1 and actor_id=$2',[validationFormat,revokerActor]);
  assert.deepEqual(await reviewPort(revokerActor).execute('TEST_ONLY',raw),{ok:false,reason:'denied'});
 });
 await lifecycleTest('new revision after withdrawal cannot reuse previous approval or review',async()=>{
  await admin.query('update '+ns+'industrial_assignments set revoked_at=null where format_id=$1 and actor_id=$2',[validationFormat,actor]);
  const doc=completeFixture(validationFormat,3);
  const {modelId,formatId,revision,...legacy}=doc.legacy;
  const raw=vEdit(8,'LIFECYCLE_EDIT_001',{legacy,manufacturer:doc.manufacturer,details:doc.details});
  assert.equal((await sectionPort(actor).execute('TEST_ONLY',raw)).ok,true);
  assert.equal((await sectionPort(actor).execute('TEST_ONLY',submit(9,'LIFECYCLE_SUB_001'))).ok,true);
  const fresh=(await admin.query('select revision,legacy_digest as "legacyDigest",digest from '+ns+'industrial_events where format_id=$1 and sequence=10',[validationFormat])).rows[0];
  assert.equal(fresh.revision,3);
  assert.deepEqual(await reviewPort(approvingActor,verifiedFixture).execute('TEST_ONLY',approveRaw(10,'LIFECYCLE_APPROVE01')),{ok:false,reason:'conflict'});
  assert.deepEqual(await reviewPort(approvingActor,verifiedFixture).execute('TEST_ONLY',approveRaw(10,'LIFECYCLE_APPROVE02',fresh)),{ok:false,reason:'unverified'});
 });
 await lifecycleTest('motivated rejection reopens edit; new revision and resubmission preserve history',async()=>{
  const fresh=(await admin.query('select revision,legacy_digest as "legacyDigest",digest from '+ns+'industrial_events where format_id=$1 and sequence=10',[validationFormat])).rows[0];
  const raw=decisionRaw(10,'LIFECYCLE_REJECT01','reject','TEST correction',fresh);
  assert.deepEqual(await reviewPort(controller).execute('TEST_ONLY',raw),{ok:false,reason:'denied'});
  assert.deepEqual(await reviewPort(approvingActor).execute('TEST_ONLY',decisionRaw(10,'LIFECYCLE_REJECT02','reject','',fresh)),{ok:false,reason:'invalid'});
  const result=await reviewPort(approvingActor).execute('TEST_ONLY',raw);
  assert.deepEqual(result,{ok:true,receipt:{formatId:validationFormat,sequence:11,revision:3,state:'rejected',orderable:false},replayed:false});
  assert.deepEqual(await reviewPort(approvingActor).execute('TEST_ONLY',raw),{...result,replayed:true});
  assert.equal((await sectionPort(technicalActor).execute('TEST_ONLY',scoped(11,'LIFECYCLE_EDIT_002',{legacy:{labelFr:'TEST corrected'}},'edit_technical',validationFormat))).ok,true);
  assert.equal((await sectionPort(actor).execute('TEST_ONLY',submit(12,'LIFECYCLE_SUB_002'))).ok,true);
  assert.deepEqual(await readV(),{sequence:13,revision:4,state:'submitted'});
  const authors=await scalar(admin,'select contributors::text[] from '+ns+'industrial_revisions where format_id=$1 and revision=4',[validationFormat]);
  assert.deepEqual(authors,[actor,technicalActor]);
  assert.equal(await reviewCount(),3);
  assert.deepEqual((await admin.query('select state from '+ns+'industrial_events where format_id=$1 and sequence in (7,8,11,13) order by sequence',[validationFormat])).rows.map(x=>x.state),['approved','withdrawn','rejected','submitted']);
 });
 assert.equal(lifecyclePassed,4);console.log('LIFECYCLE01_RESULT '+JSON.stringify({passed:lifecyclePassed,failed:0,notRun:0}));
 // READ01: reuse the existing Dashboard projection and the same candidate storage.
 const {createIndustrialPgAdminReadPort}=req(join(process.env.J03_PORT,'../industrial-pg-draft.js'));
 const dashboardReader='00000000-0000-4000-8000-000000000106';
 await admin.query('insert into '+ns+"industrial_assignments(format_id,actor_id,responsibility,capabilities) values($1,$2,'contributor',ARRAY['read_summary','read_technical','read_history'])",[validationFormat,dashboardReader]);
 const dashboardRead=createIndustrialPgAdminReadPort({async connect(){
  const c=await connect('postgres',pw);return {query:(sql,args)=>c.query(sql,args),async release(){await c.end();clients.splice(clients.indexOf(c),1);}};
 }},{async lockVerifiedActor(_tx,credential){return credential==='TEST_ONLY'?dashboardReader:null;},async checkVerifiedActor(_tx,who){return who===dashboardReader;}});
 const filter={limit:20,cursor:null,query:'',state:null};
 let readPassed=0;
 async function readTest(name,fn){await fn();readPassed++;console.log('READ01 '+JSON.stringify({name,status:'PASS'}));}
 await readTest('list shows only assigned dossiers and current nonorderable summary',async()=>{
  assert.deepEqual(await dashboardRead.list('UNVERIFIED',filter),{ok:false,reason:'denied'});
  const r=await dashboardRead.list('TEST_ONLY',filter);
  assert.deepEqual(r,{ok:true,value:{items:[{formatId:validationFormat,sequence:13,revision:4,state:'submitted',orderable:false}],nextCursor:null}});
  assert.deepEqual(await dashboardRead.detail('TEST_ONLY',scopeFormat,'summary'),{ok:false,reason:'denied'});
 });
 await readTest('technical projection preserves actual correction and hides restricted fields',async()=>{
  const r=await dashboardRead.detail('TEST_ONLY',validationFormat,'technical');assert.equal(r.ok,true);
  assert.equal(r.value.data.legacy.labelFr,'TEST corrected');assert.equal(r.value.summary.sequence,13);
  assert(!JSON.stringify(r).includes('factoryCostMinor'));assert(!JSON.stringify(r).includes('privateRef'));
  for(const section of ['commercial','evidence'])assert.deepEqual(await dashboardRead.detail('TEST_ONLY',validationFormat,section),{ok:false,reason:'denied'});
 });
 await readTest('history is paginated, bound to current actor and contains no private fields',async()=>{
  const a=await dashboardRead.history('TEST_ONLY',validationFormat,{limit:5,cursor:null});assert.equal(a.ok,true);
  assert.equal(a.value.items.length,5);assert(a.value.nextCursor);
  const b=await dashboardRead.history('TEST_ONLY',validationFormat,{limit:5,cursor:a.value.nextCursor});assert.equal(b.ok,true);assert.equal(b.value.items[0].sequence,6);
  assert.deepEqual(await dashboardRead.history('TEST_ONLY',validationFormat,{limit:4,cursor:a.value.nextCursor}),{ok:false,reason:'conflict'});
  assert.deepEqual(Object.keys(b.value.items[0]).sort(),['revision','sequence','state']);
 });
 await readTest('revoked reader loses detail, history and list access immediately',async()=>{
  await admin.query('update '+ns+'industrial_assignments set revoked_at=clock_timestamp() where format_id=$1 and actor_id=$2',[validationFormat,dashboardReader]);
  assert.deepEqual(await dashboardRead.detail('TEST_ONLY',validationFormat,'technical'),{ok:false,reason:'denied'});
  assert.deepEqual(await dashboardRead.history('TEST_ONLY',validationFormat,{limit:5,cursor:null}),{ok:false,reason:'denied'});
  assert.deepEqual(await dashboardRead.list('TEST_ONLY',filter),{ok:true,value:{items:[],nextCursor:null}});
 });
 assert.equal(readPassed,4);console.log('READ01_RESULT '+JSON.stringify({passed:readPassed,failed:0,notRun:0}));
 // AUTH01: contract qualification only. Synthetic rows in the same disposable PG17 process.
 const {createIndustrialTransactionSession,createIndustrialTransactionEvidence}=req(join(process.env.J03_PORT,'../industrial-transaction-security.js'));
 const authSession='00000000-0000-4000-8000-000000000201',issuer='https://test-only.supabase.co/auth/v1';
 await admin.query('create table '+ns+'auth01_fixture (session_id uuid primary key,user_id uuid not null,active boolean not null,user_active boolean not null,aal text not null,deadline_ms bigint not null)');
 const now=()=>Math.floor(Date.now()/1000);
 await admin.query('insert into '+ns+'auth01_fixture values($1,$2,true,true,$3,$4)',[authSession,actor,'aal1',Date.now()+600000]);
 const claims={iss:issuer,aud:'authenticated',role:'authenticated',is_anonymous:false,sub:actor,session_id:authSession,aal:'aal1',iat:now()-5,exp:now()+600};
 const token='Bearer TEST_ONLY.payload.signature';
 const verifier={async verifyAccessToken(){return {...claims};}},readerFixture={async getUser(){return {data:{user:{id:actor}},error:null};}};
 const source={async lockCurrent(tx,userId,sessionId){
  const r=await tx.query('select session_id::text as "sessionId",user_id::text as "userId",active as "sessionActive",user_active as "userActive",aal,extract(epoch from clock_timestamp())*1000 as "nowMs",deadline_ms as "validUntilMs" from '+ns+'auth01_fixture where user_id=$1 and session_id=$2 for share',[userId,sessionId]);
  if(r.rows.length!==1)return null;
  const row=r.rows[0];return {...row,nowMs:Math.floor(Number(row.nowMs)),validUntilMs:Number(row.validUntilMs)};
 }};
 const authPool={async connect(){const c=await connect('postgres',pw);return {query:(sql,args)=>c.query(sql,args),async release(){await c.end();clients.splice(clients.indexOf(c),1);}};}};
 const sessionGate=(s=source,v=verifier,r=readerFixture)=>createIndustrialTransactionSession(issuer,v,r,s);
 let authPassed=0;
 async function authTest(name,fn){await fn();authPassed++;console.log('AUTH01 '+JSON.stringify({name,status:'PASS'}));}
 await authTest('signed recognition alone, wrong session/identity, expired policy and malformed bearer deny',async()=>{
  const tx=await authPool.connect();await tx.query('BEGIN');
  try{
   assert.equal(await sessionGate({async lockCurrent(){return null;}}).lockVerifiedActor(tx,token),null);
   assert.equal(await sessionGate(source,{async verifyAccessToken(){return {...claims,session_id:'00000000-0000-4000-8000-000000000202'};}}).lockVerifiedActor(tx,token),null);
   assert.equal(await sessionGate(source,verifier,{async getUser(){return {data:{user:{id:technicalActor}},error:null};}}).lockVerifiedActor(tx,token),null);
   assert.equal(await sessionGate(source,{async verifyAccessToken(){return {...claims,exp:now()-1};}}).lockVerifiedActor(tx,token),null);
   assert.equal(await sessionGate().lockVerifiedActor(tx,{actorId:actor}),null);
   assert.equal(await sessionGate({async lockCurrent(){return {userId:actor,sessionId:authSession,userActive:true,sessionActive:true,aal:'aal1',nowMs:Date.now(),validUntilMs:Date.now()-1};}}).lockVerifiedActor(tx,token),null);
  }finally{await tx.query('ROLLBACK');await tx.release(false);}
 });
 await authTest('session row locked on same transaction; revocation cannot interleave',async()=>{
  const tx=await authPool.connect();const g=sessionGate();await tx.query('BEGIN');
  try{
   assert.equal(await g.lockVerifiedActor(tx,token),actor);
   const other=await authPool.connect();await other.query('BEGIN');
   try{await assert.rejects(()=>other.query('select * from '+ns+'auth01_fixture where session_id=$1 for update nowait',[authSession]),e=>e?.code==='55P03');}
   finally{await other.query('ROLLBACK');await other.release(false);}
   assert.equal(await g.checkVerifiedActor(tx,actor),true);await tx.query('COMMIT');
  }finally{await tx.release(false);}
  await admin.query('update '+ns+'auth01_fixture set active=false where session_id=$1',[authSession]);
  const t=await authPool.connect();await t.query('BEGIN');try{assert.equal(await sessionGate().lockVerifiedActor(t,token),null);}finally{await t.query('ROLLBACK');await t.release(false);}
  await admin.query('update '+ns+'auth01_fixture set active=true where session_id=$1',[authSession]);
 });
 await authTest('expired at decision rolls back actual write and rejects historical replay',async()=>{
  let calls=0;const expiring={async lockCurrent(tx,u,s){const r=await source.lockCurrent(tx,u,s);calls++;return calls===2?{...r,validUntilMs:r.nowMs}:r;}};
  const raw=JSON.stringify({commandId:'AUTH01_EDIT_TEST01',formatId:validationFormat,expectedSequence:13,action:'edit',draft:{}});
  // A submitted dossier cannot edit. Use an already authorized submitter's historical receipt for replay.
  const replay=submit(12,'LIFECYCLE_SUB_002');
  const gate=createIndustrialPgDraftPort(authPool,sessionGate(expiring));
  assert.deepEqual(await gate.execute(token,replay),{ok:false,reason:'denied'});
  assert.equal(calls,2);
  const authFormat='test-auth-pg';
  await admin.query('insert into '+ns+'industrial_dossiers(format_id) values($1)',[authFormat]);
  await admin.query('insert into '+ns+"industrial_assignments(format_id,actor_id,responsibility,capabilities) values($1,$2,'contributor',ARRAY['replace_technical','replace_commercial','replace_evidence'])",[authFormat,actor]);
  calls=0;
  const edit=JSON.stringify({...JSON.parse(raw),formatId:authFormat,expectedSequence:0});
  assert.deepEqual(await gate.execute(token,edit),{ok:false,reason:'denied'});assert.equal(calls,2);
  assert.equal(await scalar(admin,'select sequence from '+ns+'industrial_dossiers where format_id=$1',[authFormat]),0);
  assert.equal(Number(await scalar(admin,'select count(*) from '+ns+'industrial_receipts where format_id=$1',[authFormat])),0);
 });
 await authTest('evidence requires exact verified private object set and bound proof',async()=>{
  const document=completeFixture(validationFormat,4);
  const {parseIndustrialV2,industrialV2Digest}=req(join(process.env.J03_PORT,'../industrial-contract-v2.js'));
  const doc=parseIndustrialV2(document);assert(doc);
  const b={formatId:validationFormat,revision:4,legacyDigest:industrialDigest(doc.legacy),digest:industrialV2Digest(doc)};
  const attestation={...b,proofRef:'TEST_ONLY_AUTH_PROOF',verified:true,entries:doc.legacy.evidence.map((e,i)=>({...e,version:'TEST_VERSION_'+i,verified:true,active:true}))};
  const tx=await authPool.connect();await tx.query('BEGIN');
  try{
   const verify=async x=>createIndustrialTransactionEvidence({async lockVerifiedSet(){return x;}}).verify(tx,doc,b);
   const {entries,...proof}=attestation;assert.deepEqual(await verify(attestation),proof);
   for(const bad of [null,{...attestation,digest:'0'.repeat(64)},{...attestation,entries:entries.slice(1)},{...attestation,entries:entries.map((e,i)=>i?e:{...e,sha256:'0'.repeat(64)})},{...attestation,entries:entries.map((e,i)=>i?e:{...e,active:false})}])assert.equal(await verify(bad),null);
  }finally{await tx.query('ROLLBACK');await tx.release(false);}
 });
 assert.equal(authPassed,4);console.log('AUTH01_RESULT '+JSON.stringify({passed:authPassed,failed:0,notRun:0}));

 // DEV-AUTH ACL qualification: same disposable loopback PG17 cluster, isolated
 // database so the historical candidate and its approval regressions stay intact.
 // Auth schema/API roles below are TEST_ONLY stand-ins, not native Supabase proof.
 let aclPassed=0;
 async function aclTest(name,fn){await fn();aclPassed++;console.log('DEV_AUTH_ACL '+JSON.stringify({name,status:'PASS'}));}
 const aclDb='panokit_j03_dev_auth_test_only';
 const aclRole='panokit_industrial_runtime_dev',aclLogin='j03_dev_auth_fixture_login';
 const aclAdmin=await connect('postgres',pw,'postgres');
 assert.equal(await scalar(aclAdmin,"select count(*)::int from pg_roles where rolname in ('anon','authenticated','service_role','panokit_industrial_runtime_dev','j03_dev_auth_fixture_login')"),0);
 await aclAdmin.query('create database '+aclDb);
 for(const r of ['anon','authenticated','service_role'])await aclAdmin.query('create role '+r+' nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls');
 const ac=await connect('postgres',pw,aclDb);
 await ac.query('revoke connect,temporary on database '+aclDb+' from public; revoke create on schema public from public; create schema auth; create table auth.users(id uuid primary key); create table auth.sessions(id uuid primary key); revoke all on schema auth from public;');
 // R3 recovery fixture: synthetic old catalogue and nonempty identities, no hosted access.
 for(const r of ['panokit_preflight','pk_fiche_r1_reader'])await aclAdmin.query('create role '+r+' nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls');
 await ac.query(`create schema panokit_private;
 create table panokit_private.fiche_document_dossiers(dossier_id text primary key);
 create table panokit_private.fiche_document_assignments(dossier_id text references panokit_private.fiche_document_dossiers, responsibility text);
 alter table panokit_private.fiche_document_dossiers enable row level security;
 alter table panokit_private.fiche_document_dossiers force row level security;
 create schema storage; create table storage.buckets(id text primary key); create table storage.objects(id uuid primary key);
 create table auth.identities(id uuid primary key); create table auth.refresh_tokens(id bigint primary key); create table auth.mfa_factors(id uuid primary key);
 insert into panokit_private.fiche_document_dossiers values('test-r3');
 insert into panokit_private.fiche_document_assignments values('test-r3','contributor');
 insert into auth.users values('00000000-0000-4000-8000-000000000701');
 insert into auth.identities values('00000000-0000-4000-8000-000000000702');
 insert into auth.sessions values('00000000-0000-4000-8000-000000000703');
 insert into storage.buckets values('test-r3');
 insert into storage.objects values('00000000-0000-4000-8000-000000000704');`);
 const recoverySql=readFileSync(new URL('./dev_auth_foundation.CANDIDATE.sql',import.meta.url),'utf8');
 const r3Marker='-- R3: compare protected baseline before COMMIT (TEST_ONLY injection anchor).';
 assert.equal(recoverySql.split(r3Marker).length,2);
 assert.equal(recoverySql.split('\nCOMMIT;').length,2);
 const protectedState=async()=> (await ac.query(`select
 (select jsonb_agg(to_jsonb(d) order by dossier_id) from panokit_private.fiche_document_dossiers d) as dossiers,
 (select jsonb_agg(to_jsonb(a) order by dossier_id) from panokit_private.fiche_document_assignments a) as assignments,
 (select jsonb_agg(id order by id) from auth.users) as users,
 (select jsonb_agg(id order by id) from auth.sessions) as sessions,
 (select jsonb_agg(id order by id) from auth.identities) as identities,
 (select jsonb_agg(id order by id) from storage.buckets) as buckets,
 (select jsonb_agg(id order by id) from storage.objects) as objects,
 has_schema_privilege('anon','panokit_private','USAGE') as anon_usage`)).rows[0];
 const r3Before=await protectedState();
 assert.equal(r3Before.assignments[0].responsibility,'contributor');
 assert.equal(r3Before.anon_usage,false);
 let recoveryPassed=0;
 async function recoveryReject(label,sql,message){
  try{await assert.rejects(()=>ac.query(sql),e=>e?.code==='P0001'&&e.message===message);}
  finally{await ac.query('ROLLBACK');}
  assert.equal(await scalar(ac,"select to_regnamespace('panokit_industrial_private') is null"),true);
  assert.equal(await scalar(ac,"select count(*)::int from pg_roles where rolname='panokit_industrial_runtime_dev'"),0);
  assert.deepEqual(await protectedState(),r3Before);
  recoveryPassed++;console.log('MIG01_RECOVERY '+JSON.stringify({label,status:'PASS'}));
 }
 await recoveryReject('same-row-count mutation',recoverySql.replace(r3Marker,"update panokit_private.fiche_document_assignments set responsibility='approver';\n"+r3Marker),'MIG-01 R3: protected baseline changed');
 await recoveryReject('unexpected ACL',recoverySql.replace(r3Marker,'grant usage on schema panokit_private to anon;\n'+r3Marker),'MIG-01 R3: protected baseline changed');
 await recoveryReject('late transaction failure',recoverySql.replace('\nCOMMIT;', ()=>"\nDO $$BEGIN RAISE EXCEPTION 'TEST_ONLY late failure'; END$$;\nCOMMIT;"),'TEST_ONLY late failure');
 await aclTest('01 exact foundation and ACL script, rollback',async()=>{
  await ac.query(readFileSync(new URL('./dev_auth_foundation.CANDIDATE.sql',import.meta.url),'utf8'));
  assert.deepEqual(await protectedState(),r3Before);
  for(const table of ['dossiers','assignments','revisions','events','reviews','receipts'])assert.equal(await scalar(ac,'select count(*)::int from '+ns+'industrial_'+table),0);
  recoveryPassed++;console.log('MIG01_RECOVERY '+JSON.stringify({label:'exact candidate commit, protected fixture unchanged',status:'PASS'}));
  assert.equal(recoveryPassed,4);console.log('MIG01_RECOVERY_RESULT '+JSON.stringify({passed:recoveryPassed,failed:0,notRun:0,hosted:false}));
  // Remove only these synthetic rows/table so historical native tests start as before.
  await ac.query("delete from auth.sessions where id='00000000-0000-4000-8000-000000000703'; delete from auth.users where id='00000000-0000-4000-8000-000000000701'; drop table auth.refresh_tokens;");
  assert.equal(await scalar(ac,"select count(*)::int from pg_auth_members m join pg_roles r on r.oid=m.roleid where r.rolname=$1",[aclRole]),0);
  await ac.query(readFileSync(new URL('./qualify_acl.TEST_ONLY.sql',import.meta.url),'utf8'));
  assert.equal(await scalar(ac,'select count(*)::int from '+ns+'industrial_dossiers'),0);
  assert.equal(await scalar(ac,'select count(*)::int from '+ns+'industrial_revisions'),0);
 });
 // Test credential exists only inside this temporary CI cluster. Never output it.
 const aclPw=randomBytes(32).toString('hex');
 await aclAdmin.query("create role "+aclLogin+" login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls password '"+aclPw+"'");
 await aclAdmin.query('grant '+aclRole+' to '+aclLogin);
 await ac.query('grant connect on database '+aclDb+' to '+aclLogin);
 const aclConnect=async()=>{
  const c=await connect(aclLogin,aclPw,aclDb);
  await c.query('set role '+aclRole);
  const who=(await c.query('select session_user,current_user')).rows[0];
  assert.equal(who.session_user,aclLogin);assert.equal(who.current_user,aclRole);
  return c;
 };
 const aclFormat='test-only-dev-auth-port',aclActor='11111111-1111-4111-8111-111111111111';
 await ac.query('insert into '+ns+'industrial_dossiers(format_id) values($1)',[aclFormat]);
 await ac.query('insert into '+ns+"industrial_assignments(format_id,actor_id,responsibility,capabilities) values($1,$2,'contributor',ARRAY['replace_technical','replace_commercial','replace_evidence'])",[aclFormat,aclActor]);
 const aclPort=createIndustrialPgDraftPort({async connect(){const c=await aclConnect();return {query:(q,a)=>c.query(q,a),async release(){await c.end();clients.splice(clients.indexOf(c),1);}};}},{async lockVerifiedActor(_tx,credential){return credential==='TEST_ONLY'?aclActor:null;},async checkVerifiedActor(_tx,who){return who===aclActor;}});
 const aclCommand=(seq,id,label)=>JSON.stringify({commandId:id,formatId:aclFormat,expectedSequence:seq,action:'edit',draft:{legacy:{labelFr:label}}});
 const aclRaw=aclCommand(0,'TEST_ACL_PORT_0001','TEST_ONLY');
 await aclTest('02 existing port under independent non-admin login and replay',async()=>{
  assert.deepEqual(await aclPort.execute('INVALID',aclRaw),{ok:false,reason:'denied'});
  const got=await aclPort.execute('TEST_ONLY',aclRaw);assert.deepEqual(got,{ok:true,receipt:{formatId:aclFormat,sequence:1,revision:1,state:'draft',orderable:false},replayed:false});
  assert.deepEqual(await aclPort.execute('TEST_ONLY',aclRaw),{...got,replayed:true});
  assert.equal(await scalar(ac,'select count(*)::int from '+ns+'industrial_receipts'),1);
 });
 await aclTest('03 concurrent CAS and append-only constraints',async()=>{
  const rs=await Promise.all([aclPort.execute('TEST_ONLY',aclCommand(1,'TEST_ACL_PORT_0002','TEST_A')),aclPort.execute('TEST_ONLY',aclCommand(1,'TEST_ACL_PORT_0003','TEST_B'))]);
  assert.equal(rs.filter(r=>r.ok).length,1);assert.equal(rs.filter(r=>!r.ok&&r.reason==='conflict').length,1);
  const c=await aclConnect();
  for(const t of ['revisions','events','reviews','receipts']){await denied(()=>c.query('delete from '+ns+'industrial_'+t));await denied(()=>c.query('truncate '+ns+'industrial_'+t));}
  await denied(()=>c.query('update '+ns+'industrial_revisions set draft=\'{}\''));
  await denied(()=>c.query('insert into '+ns+"industrial_dossiers(format_id) values('test-only-forbidden')"));
  await denied(()=>c.query('insert into '+ns+"industrial_assignments(format_id,actor_id,responsibility) values('test-only-dev-auth-port','22222222-2222-4222-8222-222222222222','approver')"));
  assert.equal(await scalar(ac,'select count(*)::int from '+ns+'industrial_revisions'),2);
 });
 await aclTest('04 generated review identity and rollback',async()=>{
  const c=await aclConnect();await c.query('begin');
  try{
   const sequence=3,revision=2,digest='a'.repeat(64),controller='22222222-2222-4222-8222-222222222222';
   await c.query('insert into '+ns+"industrial_events(format_id,sequence,revision,state,actor_id,legacy_digest,digest) values($1,$2,$3,'submitted',$4,$5,$5)",[aclFormat,sequence,revision,controller,digest]);
   const review=await scalar(c,'insert into '+ns+"industrial_reviews(format_id,revision,controller,event_sequence,legacy_digest,digest,decision) values($1,$2,$3,$4,$5,$5,'positive') returning review_id",[aclFormat,revision,controller,sequence,digest]);
   assert(Number(review)>0);
  }finally{await c.query('rollback');}
  assert.equal(await scalar(ac,'select count(*)::int from '+ns+'industrial_reviews'),0);
  assert.equal(await scalar(ac,'select count(*)::int from '+ns+'industrial_events'),2);
 });
 await aclTest('05 assignment lock serializes revocation, replay then denied',async()=>{
  const c=await aclConnect();await c.query('begin');
  try{
   assert.equal(await scalar(c,'select version from '+ns+'industrial_assignments where format_id=$1 and actor_id=$2 for share',[aclFormat,aclActor]),1);
   await ac.query("set lock_timeout='200ms'");
   try{await assert.rejects(()=>ac.query('update '+ns+'industrial_assignments set revoked_at=clock_timestamp() where format_id=$1 and actor_id=$2',[aclFormat,aclActor]),e=>e?.code==='55P03');}
   finally{await ac.query('reset lock_timeout');}
  }finally{await c.query('rollback');}
  await ac.query('update '+ns+'industrial_assignments set revoked_at=clock_timestamp() where format_id=$1 and actor_id=$2',[aclFormat,aclActor]);
  assert.deepEqual(await aclPort.execute('TEST_ONLY',aclRaw),{ok:false,reason:'denied'});
  assert.equal(await scalar(ac,'select count(*)::int from '+ns+'industrial_receipts'),2);
 });
 assert.equal(aclPassed,5);console.log('DEV_AUTH_ACL_RESULT '+JSON.stringify({passed:aclPassed,failed:0,notRun:0,nativeAuth:false,storage:false}));

 // DEV-AUTH-NATIVE: extend existing isolated ACL database with TEST_ONLY Auth
 // schema. No hosted Auth service, network, real users or credentials are used.
 let nativePassed=0;
 async function nativeTest(name,fn){await fn();nativePassed++;console.log('DEV_AUTH_NATIVE '+JSON.stringify({name,status:'PASS'}));}
 const {createIndustrialNativeSessionGuard}=req(join(process.env.J03_PORT,'../industrial-native-session-guard.js'));
 const nativeGuard=createIndustrialNativeSessionGuard();
 const nativeRole='supabase_auth_admin',nativePw=randomBytes(32).toString('hex');
 await aclAdmin.query("create role "+nativeRole+" login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls password '"+nativePw+"'");
 await ac.query('grant connect on database '+aclDb+' to '+nativeRole);
 await ac.query("alter table auth.users add column banned_until timestamptz, add column deleted_at timestamptz, add column is_anonymous boolean not null default false, add column email_confirmed_at timestamptz, add column phone_confirmed_at timestamptz; alter table auth.sessions add column user_id uuid not null references auth.users(id) on delete cascade, add column aal text, add column not_after timestamptz, add column refresh_token_counter bigint, add column refresh_token_hmac_key text, add column oauth_client_id uuid; create table auth.refresh_tokens(id bigint primary key,session_id uuid references auth.sessions(id) on delete cascade,revoked boolean); grant usage on schema auth to supabase_auth_admin; alter table auth.users owner to supabase_auth_admin; alter table auth.sessions owner to supabase_auth_admin; alter table auth.refresh_tokens owner to supabase_auth_admin; alter table auth.users enable row level security; alter table auth.sessions enable row level security; alter table auth.refresh_tokens enable row level security;");
 const native=await connect(nativeRole,nativePw,aclDb);
 assert.deepEqual((await native.query('select current_user,session_user')).rows[0],{current_user:nativeRole,session_user:nativeRole});
 const nu='00000000-0000-4000-8000-000000000301',nss='00000000-0000-4000-8000-000000000302',otherSession='00000000-0000-4000-8000-000000000303';
 const guardPolicy=ns+'auth_guard_policy',guardUsers=ns+'auth_guard_users',guardSessions=ns+'auth_guard_sessions';
 const countV1=async()=>Number(await scalar(ac,'select active_v1_count from '+guardSessions+' where session_id=$1',[nss]));
 const readGuard=async(u=nu,s=nss)=>{const c=await aclConnect();await c.query('BEGIN');try{return await nativeGuard.lockCurrent(c,u,s);}finally{await c.query('ROLLBACK');await c.end();clients.splice(clients.indexOf(c),1);}};
 await native.query('insert into auth.users(id,email_confirmed_at) values($1,clock_timestamp())',[nu]);
 await native.query("insert into auth.sessions(id,user_id,aal) values($1,$2,'aal2')",[nss,nu]);
 await native.query('insert into auth.refresh_tokens values(901,$1,false)',[nss]);
 await nativeTest('01 bootstrap existing session; candidate disabled; exact SQL recipe',async()=>{
  await ac.query(readFileSync(new URL('./dev_auth_session_guard.CANDIDATE.sql',import.meta.url),'utf8'));
  assert.equal(await countV1(),1);
  assert.equal(await readGuard(),null);
  await ac.query(readFileSync(new URL('./qualify_native_guard.TEST_ONLY.sql',import.meta.url),'utf8'));
  assert.equal(await countV1(),1);
  assert.equal(await scalar(ac,'select count(*)::int from '+guardUsers),1);
  assert.equal(await scalar(ac,'select enabled from '+guardPolicy),false);
 });
 await nativeTest('02 effective ACL and guard eligibility under independent login',async()=>{
  await denied(()=>native.query('select * from '+ns+'industrial_dossiers'));
  await denied(()=>native.query('update '+guardPolicy+' set enabled=true'));
  const c=await aclConnect();
  await denied(()=>c.query('select * from auth.users'));
  await denied(()=>c.query('update '+guardSessions+' set active_v1_count=0'));
  await denied(()=>c.query('update '+guardPolicy+' set lock_slot=false'));
  // TEST_ONLY enabling in the disposable fixture, never in the candidate.
  await ac.query("update "+guardPolicy+" set enabled=true,qualified_until=clock_timestamp()+interval '10 minutes'");
  const v=await readGuard();assert(v);assert.equal(v.userId,nu);assert.equal(v.sessionId,nss);assert.equal(v.aal,'aal2');assert(v.validUntilMs>v.nowMs);
  assert.equal(await readGuard(nu,otherSession),null);assert.equal(await readGuard(aclActor,nss),null);
 });
 await nativeTest('03 rotation and rollback; native revocation before reader',async()=>{
  await native.query('BEGIN');
  try{await native.query('update auth.refresh_tokens set revoked=true where id=901');await native.query('insert into auth.refresh_tokens values(902,$1,false)',[nss]);}finally{await native.query('ROLLBACK');}
  assert.equal(await countV1(),1);assert(await readGuard());
  await native.query('BEGIN');await native.query('update auth.refresh_tokens set revoked=true where id=901');await native.query('insert into auth.refresh_tokens values(902,$1,false)',[nss]);await native.query('COMMIT');
  assert.equal(await countV1(),1);assert(await readGuard());
  await native.query('BEGIN');await native.query('update auth.refresh_tokens set revoked=true where id=902');
  const c=await aclConnect();await c.query('BEGIN');await c.query("set local lock_timeout='200ms'");
  try{await assert.rejects(()=>nativeGuard.lockCurrent(c,nu,nss),e=>e?.code==='55P03');}finally{await c.query('ROLLBACK');await native.query('COMMIT');}
  assert.equal(await countV1(),0);assert.equal(await readGuard(),null);
  await native.query('insert into auth.refresh_tokens values(903,$1,false)',[nss]);
 });
 await nativeTest('04 reader fences native session and user changes until commit',async()=>{
  const c=await aclConnect();await c.query('BEGIN');assert(await nativeGuard.lockCurrent(c,nu,nss));
  await native.query("set lock_timeout='200ms'");
  try{
   await assert.rejects(()=>native.query('update auth.refresh_tokens set revoked=true where id=903'),e=>e?.code==='55P03');
   await assert.rejects(()=>native.query("update auth.users set banned_until=clock_timestamp()+interval '1 hour' where id=$1",[nu]),e=>e?.code==='55P03');
   assert(await nativeGuard.lockCurrent(c,nu,nss));
  }finally{await native.query('reset lock_timeout');await c.query('COMMIT');}
  assert.equal(await countV1(),1);
  await native.query("update auth.users set banned_until=clock_timestamp()+interval '1 hour' where id=$1",[nu]);assert.equal(await readGuard(),null);
  await native.query('update auth.users set banned_until=null where id=$1',[nu]);assert(await readGuard());
 });
 await nativeTest('05 AAL, expiry, mixed and V2 modes fail closed unless fixture-qualified',async()=>{
  await native.query("update auth.sessions set aal='aal1' where id=$1",[nss]);assert.equal(await readGuard(),null);
  await native.query("update auth.sessions set aal='aal2',not_after=clock_timestamp()-interval '1 second' where id=$1",[nss]);assert.equal(await readGuard(),null);
  await native.query('update auth.sessions set not_after=null,refresh_token_counter=0 where id=$1',[nss]);assert.equal(await readGuard(),null);
  await native.query("update auth.sessions set refresh_token_hmac_key='TEST_ONLY_NON_SECRET' where id=$1",[nss]);assert.equal(await readGuard(),null);
  await native.query('update auth.refresh_tokens set revoked=true where id=903');assert.equal(await readGuard(),null);
  await ac.query('update '+guardPolicy+' set allow_v2=true');
  assert(await readGuard());
  await native.query('delete from auth.sessions where id=$1',[nss]);assert.equal(await readGuard(),null);
  await ac.query('update '+guardPolicy+' set allow_v2=false');
  await native.query("insert into auth.sessions(id,user_id,aal) values($1,$2,'aal2')",[otherSession,nu]);
  await native.query('insert into auth.refresh_tokens values(904,$1,false)',[otherSession]);
 });
 await nativeTest('06 AUTH-01 composition and real industrial write/replay; native logout denies',async()=>{
  const f='test-only-native-guard';
  await ac.query('insert into '+ns+'industrial_dossiers(format_id) values($1)',[f]);
  await ac.query('insert into '+ns+"industrial_assignments(format_id,actor_id,responsibility,capabilities) values($1,$2,'contributor',ARRAY['replace_technical','replace_commercial','replace_evidence'])",[f,nu]);
  const fixtureClaims={...claims,sub:nu,session_id:otherSession,aal:'aal2',iat:now()-5,exp:now()+600};
  const g=createIndustrialTransactionSession(issuer,{async verifyAccessToken(){return {...fixtureClaims};}},{async getUser(){return {data:{user:{id:nu}},error:null};}},nativeGuard);
  const pool={async connect(){const c=await aclConnect();return {query:(q,a)=>c.query(q,a),async release(){await c.end();clients.splice(clients.indexOf(c),1);}};}};
  const port=createIndustrialPgDraftPort(pool,g);
  const raw=JSON.stringify({commandId:'TEST_NATIVE_GUARD_01',formatId:f,expectedSequence:0,action:'edit',draft:{legacy:{labelFr:'TEST_ONLY'}}});
  const got=await port.execute(token,raw);assert.deepEqual(got,{ok:true,receipt:{formatId:f,sequence:1,revision:1,state:'draft',orderable:false},replayed:false});
  assert.deepEqual(await port.execute(token,raw),{...got,replayed:true});
  await native.query('delete from auth.sessions where id=$1',[otherSession]);assert.deepEqual(await port.execute(token,raw),{ok:false,reason:'denied'});
  assert.equal(await scalar(ac,'select count(*)::int from '+ns+'industrial_receipts where format_id=$1',[f]),1);
 });
 await nativeTest('07 deletion cascades and TRUNCATE disables policy',async()=>{
  await native.query("insert into auth.sessions(id,user_id,aal) values($1,$2,'aal2')",[otherSession,nu]);
  await native.query('insert into auth.refresh_tokens values(905,$1,false)',[otherSession]);
  assert(await readGuard(nu,otherSession));
  await native.query('delete from auth.users where id=$1',[nu]);assert.equal(await readGuard(nu,otherSession),null);
  assert.equal(await scalar(ac,'select count(*)::int from '+guardUsers),0);assert.equal(await scalar(ac,'select count(*)::int from '+guardSessions),0);
  await native.query('truncate auth.refresh_tokens');
  assert.equal(await scalar(ac,'select enabled from '+guardPolicy),false);
  assert.equal(await scalar(ac,'select qualified_until from '+guardPolicy),null);
 });
 assert.equal(nativePassed,7);console.log('DEV_AUTH_NATIVE_RESULT '+JSON.stringify({passed:nativePassed,failed:0,notRun:0,hostedAuth:false,storage:false}));




}finally{for(const c of clients)await c.end();if(started||attempted){if(started)await pg.stop();}rmSync(dir,{recursive:true,force:true});assert(!started||attempted);console.log('J03_C_CLEANUP PASS')}
