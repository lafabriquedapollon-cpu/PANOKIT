import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// Extension of the existing J06 PG17 runner, not a second database/listener or live migration.
// The existing runner must provision j06_met13_fixture in its disposable DB, then call this
// exported function explicitly. Nothing runs when this module is imported or executed alone.
// All extra roles/grants/policies below are temporary test fixtures, NOT the activation design.
const db='panokit_j03_industrial_lab',role='j06_met13_fixture';
const ns='panokit_quote_private';
const hash=s=>createHash('sha256').update('panokit:j06:qualification-session:v1:').update(s).digest('hex');
const no=reason=>({status:'unavailable',reason});
export async function runMet13PgChecks({admin,login,close}) {
  assert.deepEqual(process.argv.slice(2),['--disposable-lab']);
  assert.notEqual(process.getuid(),0);
  const guard=(await admin.query("select current_database() as db,current_user as role,current_setting('server_version_num') as version,current_setting('listen_addresses') as listen")).rows;
  assert.deepEqual(guard,[{db,role:'postgres',version:'170012',listen:'127.0.0.1'}]);
  const require=createRequire(import.meta.url);
  assert.match(process.env.J06_PORT??'',/quote-pg-lab\.js$/);
  const from=filename=>require(process.env.J06_PORT.replace(/quote-pg-lab\.js$/,filename));
  const {createQualificationPgRepository}=from('quote-pg-qualification.js');
  const {persistQualificationQuote:persist,revalidateStoredQualificationQuote:revalidate}=from('quote-persistence.js');
  const {quotePolicyDigest}=from('quote-policy.js');
  const {PILOT_MODEL,REQUIRED_EVIDENCE,industrialDigest}=require(process.env.J03_ADMISSION);
  const sessionA=randomBytes(32).toString('hex'),sessionB=randomBytes(32).toString('hex'),ownerA=hash(sessionA),ownerB=hash(sessionB);
  const industrial={modelId:PILOT_MODEL,formatId:'test-met13',revision:1,widthMm:100,heightMm:200,depthMm:20,labelFr:'TEST ONLY',labelAr:'اختبار',evidence:REQUIRED_EVIDENCE.map(kind=>({kind,privateRef:'synthetic-evidence-'+kind,sha256:'a'.repeat(64)}))};
  const digest=industrialDigest(industrial),industrialApproval={modelId:PILOT_MODEL,formatId:industrial.formatId,revision:1,digest,status:'approved'};
  const policy={scope:'qualification',modelId:PILOT_MODEL,formatId:industrial.formatId,industrialRevision:1,industrialDigest:digest,revision:1,currency:'MAD',base:{categoryId:'kit',netMinor:800},options:[],fulfillment:{depots:[{id:'a',active:true,priority:1,products:[PILOT_MODEL],zones:['zone']}],deliveryRules:[{depotId:'a',productId:null,zoneId:null,charge:{kind:'fixed',netMinor:80}}],pickupConfigs:[{depotId:'a',enabled:true,label:'Test',address:'Test only',hours:'Test only',conditions:'Test only',charge:{kind:'included'}}]},fulfillmentCategories:{pickup:'service',delivery:'service'},tax:{revision:1,currency:'MAD',rounding:'category-half-up',rates:[{categoryId:'kit',vatBps:1250},{categoryId:'service',vatBps:2500}]}};
  const snapshot={industrial,industrialApproval,policy,policyApproval:{scope:'qualification',status:'approved',revision:1,digest:quotePolicyDigest(policy)},routing:null};
  const request={modelId:PILOT_MODEL,formatId:industrial.formatId,industrialRevision:1,policyRevision:1,taxRevision:1,options:[],fulfillment:{mode:'pickup',depotId:'a'}};
  const rowCount=async()=>Number((await admin.query(`select count(*) as n from ${ns}.qualification_quotes`)).rows[0].n);
  let passed=0;
  const test=async(name,fn)=>{await fn();passed++;console.log('J06_MET13_PG '+JSON.stringify({name,status:'PASS'}));};
  const denied=async fn=>assert.rejects(fn,e=>e?.code==='42501');
  const withRole=async fn=>{const c=await login(role);try{return await fn(c);}finally{await close(c);}};
  const connect=async()=>{const c=await login(role);return {query:(sql,args)=>c.query(sql,args),close:()=>close(c)};};
  // This test-only authority reads synthetic session+snapshot rows using the same real
  // transaction. It proves adapter integration, NOT actual guest auth or industrial approval.
  const authority={
    async lockVerifiedSession(c,owner){const rows=(await c.query(`select active from ${ns}.met13_fixture_sessions where session_hash=$1 for share`,[owner])).rows;if(rows.length!==1||rows[0].active!==true)return false;await c.query("select set_config('panokit.met13_fixture_owner',$1,true)",[owner]);return true;},
    async checkVerifiedSession(c,owner){const rows=(await c.query(`select active from ${ns}.met13_fixture_sessions where session_hash=$1`,[owner])).rows;return rows.length===1&&rows[0].active===true;},
    async readOwnedSnapshot(c,owner,selection){if(selection.formatId!==industrial.formatId||selection.fulfillment.mode!=='pickup')throw Error('fixture selection denied');const rows=(await c.query(`select snapshot from ${ns}.met13_fixture_sessions where session_hash=$1 and active`,[owner])).rows;if(rows.length!==1)throw Error('fixture snapshot unavailable');return rows[0].snapshot;}
  };
  const repo=(auth=authority)=>createQualificationPgRepository(connect,{database:db,role},auth);
  const save=(session=sessionA,auth=authority)=>persist(request,session,repo(auth));
  const check=(fingerprint,session=sessionA)=>revalidate({fingerprint},session,repo());
  let quote;
  await admin.query(readFileSync(new URL('./quote-qualification-schema-candidate.sql',import.meta.url),'utf8'));
  await test('candidate denies direct runtime access before fixture grants',async()=>{await withRole(c=>denied(()=>c.query(`select * from ${ns}.qualification_quotes`)));});
  // Fixture-only SQL, deliberately kept OUT of schema candidate. No access design approved.
  await admin.query(`create table ${ns}.met13_fixture_sessions(session_hash text primary key,active boolean not null,snapshot jsonb not null)`);
  for(const owner of [ownerA,ownerB])await admin.query(`insert into ${ns}.met13_fixture_sessions values($1,true,$2::jsonb)`,[owner,JSON.stringify(snapshot)]);
  await admin.query(`grant usage on schema ${ns} to ${role}; grant select,insert on ${ns}.qualification_quotes to ${role}; grant select,update(active) on ${ns}.met13_fixture_sessions to ${role}; create policy met13_fixture_owner on ${ns}.qualification_quotes for all to ${role} using(session_hash=current_setting('panokit.met13_fixture_owner',true)) with check(session_hash=current_setting('panokit.met13_fixture_owner',true))`);
  await test('actual PG insert, read-back and commit',async()=>{const a=await save();assert.equal(a.status,'stored');quote=a.quote;assert.equal(quote.orderable,false);assert.equal(quote.tax.totalMinor,900);assert.equal(await rowCount(),1);});
  await test('sequential replay and revalidation preserve one immutable row',async()=>{assert.deepEqual((await save()).quote,quote);assert.equal((await check(quote.fingerprint)).status,'revalidated');assert.equal(await rowCount(),1);});
  await test('cross-session query fails and same fingerprint can be stored independently',async()=>{assert.deepEqual(await check(quote.fingerprint,sessionB),no('stored_quote_unavailable'));assert.deepEqual((await save(sessionB)).quote,quote);assert.equal(await rowCount(),2);});
  await test('runtime cannot update or delete and trigger blocks privileged row mutation',async()=>{await withRole(async c=>{await denied(()=>c.query(`update ${ns}.qualification_quotes set document='{}'`));await denied(()=>c.query(`delete from ${ns}.qualification_quotes`));});await assert.rejects(()=>admin.query(`update ${ns}.qualification_quotes set document=document`),e=>e?.code==='55000');assert.equal(await rowCount(),2);});
  await test('schema refuses orderable record',async()=>{const invalid={schemaVersion:1,sessionHash:ownerA,quote:{...quote,orderable:true,fingerprint:'f'.repeat(64)}};await assert.rejects(()=>admin.query(`insert into ${ns}.qualification_quotes(session_hash,fingerprint,document) values($1,$2,$3::jsonb)`,[ownerA,'f'.repeat(64),JSON.stringify(invalid)]),e=>e?.code==='23514');});
  await test('current approval withdrawal rejects historical quote without modifying it',async()=>{await admin.query(`update ${ns}.met13_fixture_sessions set snapshot=$2::jsonb where session_hash=$1`,[ownerA,JSON.stringify({...snapshot,industrialApproval:{...industrialApproval,status:'withdrawn'}})]);assert.deepEqual(await check(quote.fingerprint),no('industrial_unavailable'));assert.equal(await rowCount(),2);await admin.query(`update ${ns}.met13_fixture_sessions set snapshot=$2::jsonb where session_hash=$1`,[ownerA,JSON.stringify(snapshot)]);});
  await test('failed pre-commit session check rolls back new quote',async()=>{const s=randomBytes(32).toString('hex');await admin.query(`insert into ${ns}.met13_fixture_sessions values($1,true,$2::jsonb)`,[hash(s),JSON.stringify(snapshot)]);assert.deepEqual(await save(s,{...authority,checkVerifiedSession:async()=>false}),no('storage_unavailable'));assert.equal(await rowCount(),2);});
  await test('concurrent insertion never creates duplicate and explicit replay converges',async()=>{const s=randomBytes(32).toString('hex');await admin.query(`insert into ${ns}.met13_fixture_sessions values($1,true,$2::jsonb)`,[hash(s),JSON.stringify(snapshot)]);const results=await Promise.all([save(s),save(s)]);assert.ok(results.some(r=>r.status==='stored'));for(const r of results)assert.ok(r.status==='stored'||r.reason==='storage_unavailable');assert.equal((await save(s)).status,'stored');assert.equal(await rowCount(),3);});
  await test('revoked session cannot read or store',async()=>{await admin.query(`update ${ns}.met13_fixture_sessions set active=false where session_hash=$1`,[ownerA]);assert.deepEqual(await check(quote.fingerprint),no('storage_unavailable'));assert.deepEqual(await save(),no('storage_unavailable'));assert.equal(await rowCount(),3);});
  assert.equal(passed,10);console.log('J06_MET13_PG_RESULT '+JSON.stringify({passed,total:10,failed:0}));
}
