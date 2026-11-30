import assert from 'node:assert/strict';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {startAdmBroker} from './adm-lab-broker.mjs';
const sha=v=>createHash('sha256').update(v).digest('hex');
export async function qualifyIntegrated({admin,boot,connect,close,scalar,denied,runtime,outsider,pickupReceipt,deliveryReceipt,sessionHash,wrongSessionHash,archiveDigest,expectedMinor}){
 assert.equal(process.env.CI,'true');assert.equal(process.env.J10_DISPOSABLE_PG17,'YES');assert.equal(process.env.J10_COMPOSE_J07,'YES');
 const checks=[],captures=[],out=process.env.J10_UI_EVIDENCE;
 const test=async(name,fn)=>{await fn();checks.push({name,pass:true});console.log('J10_D1E '+JSON.stringify({name,status:'PASS'}))};
 const invalid=fn=>assert.rejects(fn,e=>e?.code==='22023');
 const roles=['j04_probe','j10_probe','j10_outsider','j10_writer'],creds={};
 await boot.query('create role j10_owner nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls');
 for(const role of roles){creds[role]=randomBytes(32).toString('hex');await boot.query("create role "+role+" login password '"+creds[role]+"' nosuperuser nocreatedb nocreaterole noreplication nobypassrls");}
 await admin.query('grant connect on database panokit_j03_industrial_lab to '+roles.join(','));
 for(const file of ['commercial-security-lab.sql','commercial-ledger-lab.sql','commercial-projection-lab.sql','commercial-integrated-lab.sql'])await admin.query(readFileSync(new URL('./'+file,import.meta.url),'utf8'));
 const tokens={},actors={};
 for(const kind of ['admin','auditor','factory','sales']){const actor=randomUUID(),token=randomBytes(32).toString('hex');tokens[kind]=token;actors[kind]=actor;await admin.query('insert into j10_private.memberships values($1,$2,true,true,$3)',[actor,kind,kind==='admin']);await admin.query("insert into j10_private.sessions values($1,$2,clock_timestamp()+interval '1 hour',false,true)",[sha(token),actor]);}
 const w=await connect('j10_writer',creds.j10_writer),w2=await connect('j10_writer',creds.j10_writer),reader=await connect('j10_probe',creds.j10_probe);
 const register=(c=w,receipt=pickupReceipt,session=sessionHash,kind='admin')=>scalar(c,'select j10_private.register_j07_order($1,$2,$3)',[sha(tokens[kind]),receipt,session]);
 const count=table=>scalar(admin,'select count(*)::int from j10_private.'+table);
 const empty=async()=>{for(const table of ['web_intake','j07_provenance','commercial_orders','commercial_audit'])assert.equal(await count(table),0)};
 let oid,svc,broker,browser;
 try{
 await test('E01 source is existing J07 transaction, no synthetic intake',async()=>{await empty();assert.equal(await scalar(admin,'select count(*)::int from j06_private.guest_visual_archive where receipt_id=$1',[pickupReceipt]),1);assert.equal(await scalar(admin,'select count(*)::int from j06_private.guest_visual_archive where receipt_id=$1',[deliveryReceipt]),0)});
 await test('E02 unknown receipt, wrong session, unarchived receipt fail closed',async()=>{await invalid(()=>register(w,randomUUID()));await invalid(()=>register(w,pickupReceipt,wrongSessionHash));await invalid(()=>register(w,deliveryReceipt));await empty()});
 await test('E03 factory sales auditor and direct registration denied',async()=>{for(const kind of ['factory','sales','auditor'])await denied(()=>register(w,pickupReceipt,sessionHash,kind));await denied(()=>scalar(w,'select j10_private.register_web_order($1,$2)',[sha(tokens.admin),pickupReceipt]));for(const c of [reader,runtime,outsider])await denied(()=>register(c));await empty()});
 await test('E04 no direct price or origin injection / no cross-schema reader',async()=>{await denied(()=>w.query("insert into j10_private.web_intake values($1,1,'MAD',$2)",[pickupReceipt,archiveDigest]));await denied(()=>w.query('select * from j06_private.guest_visual_archive'));await denied(()=>reader.query('select * from j10_private.j07_provenance'));await denied(()=>w.query('select * from j10_private.commercial_orders'));await empty()});
 await test('E05 transaction rollback removes intake, provenance, order, audit',async()=>{await w.query('begin');try{assert.ok(await register());}finally{await w.query('rollback')}await empty()});
 await test('E06 concurrent replay registers one exact source and audit',async()=>{const ids=await Promise.all([register(w),register(w2)]);assert.equal(ids[0],ids[1]);oid=ids[0];assert.equal(await register(),oid);for(const table of ['web_intake','j07_provenance','commercial_orders','commercial_audit'])assert.equal(await count(table),1);const row=(await admin.query('select receipt,origin,accepted_minor,currency,visual_hash from j10_private.commercial_orders where id=$1',[oid])).rows[0];assert.deepEqual(row,{receipt:pickupReceipt,origin:'PANOKIT_WEB',accepted_minor:expectedMinor,currency:'MAD',visual_hash:archiveDigest});const proof=(await admin.query('select p.fingerprint,p.visual_digest,p.consent_at,v.recorded_at from j10_private.j07_provenance p join j06_private.guest_visual_consents v on p.receipt=v.receipt_id')).rows[0];assert.equal(proof.visual_digest,archiveDigest);assert.equal(+proof.consent_at,+proof.recorded_at);assert.equal(proof.fingerprint,await scalar(admin,'select fingerprint from j06_private.guest_admissions where receipt_id=$1',[pickupReceipt]));});
 await test('E07 provenance append-only and revoked admin fails closed',async()=>{await denied(()=>admin.query('update j10_private.j07_provenance set visual_digest=visual_digest'));await admin.query('update j10_private.memberships set active=false where actor=$1',[actors.admin]);try{await denied(()=>register())}finally{await admin.query('update j10_private.memberships set active=true where actor=$1',[actors.admin])}assert.equal(await count('commercial_audit'),1)});
 const {qualifyD2Security,qualifyD2Browser}=await import('./commercial-d2-tests.mjs');
 const security=await qualifyD2Security({admin,scalar,denied,w,reader,runtime,register,pickupReceipt,deliveryReceipt,expectedMinor,oid,actors});
 const {startCommercialHttpLab}=createRequire(import.meta.url)(process.env.J10_HTTP);
 const port=async()=>{const c=await connect('j10_probe',creds.j10_probe);return {query:(q,a)=>c.query(q,a),close:()=>close(c)}};
 svc=await startCommercialHttpLab(port);
 const date=(await admin.query("select (now() at time zone 'UTC')::date::text as f,((now() at time zone 'UTC')::date+1)::text as t")).rows[0];
 const q='from='+date.f+'&to='+date.t,detail='/lab/commercial/orders/'+oid;
 const call=async(path,kind='admin',method='GET')=>{const r=await fetch(svc.baseUrl+path,{method,headers:{authorization:'Bearer '+tokens[kind]}});const text=await r.text();assert.ok(!text.includes(sessionHash)&&!text.includes(archiveDigest)&&!text.includes(pickupReceipt)&&!text.includes(tokens.admin));return {status:r.status,body:JSON.parse(text)}};
 await test('E08 real Nest projection exact amount, no contact, no manufacture',async()=>{const r=await call(detail);assert.equal(r.status,200);assert.deepEqual(r.body,{status:'ok',scope:'LAB',manufacturable:false,data:{id:oid,origin:'PANOKIT_WEB',acceptedMinor:expectedMinor,simulatedPaidMinor:'0',currency:'MAD',contact:null,manufacturable:false}});assert.deepEqual(await call(detail,'auditor'),r);const s=await call('/lab/commercial/summary?'+q);assert.equal(s.status,200);assert.equal(s.body.data.registeredOrders,1);assert.equal(s.body.data.invoicedHtMinor,null);assert.equal(s.body.data.confirmedOrders,null);assert.equal(s.body.data.receivedTtcMinor,null);assert.equal(s.body.data.simulatedReceivedTtcMinor,'0')});
 await test('E09 HTTP denies injection, writes, factory and sales',async()=>{for(const k of ['factory','sales'])assert.equal((await call(detail,k)).status,403);assert.equal((await call('/lab/commercial/orders?'+q+'&price=1')).status,400);assert.equal((await call('/lab/commercial/orders','admin','POST')).status,404);assert.equal(await count('commercial_orders'),1)});
 broker=await startAdmBroker(svc.baseUrl,process.env.J10_UI_ORIGIN);
 const {chromium}=createRequire(process.env.J10_PLAYWRIGHT+'/package.json')('playwright');browser=await chromium.launch({headless:true});
 for(const lang of ['fr','ar'])for(const [width,height] of [[1440,900],[390,844]]){
  await test('E10 '+lang+' '+width+' actual Chromium shows J07-derived order',async()=>{
   const ctx=await browser.newContext({viewport:{width,height},hasTouch:width===390,isMobile:width===390}),s=broker.issue(tokens.admin);
   try{await ctx.addCookies([{name:'panokit_j10_lab',value:s.id,domain:'127.0.0.1',path:'/adm-lab/',httpOnly:true,sameSite:'Strict',expires:Math.floor(Date.now()/1000)+300}]);
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===broker.baseUrl?r.continue():r.abort());
    const p=await ctx.newPage();await p.goto(broker.baseUrl+'/adm-lab/proof');await p.getByTestId('adm01').waitFor();if(lang==='ar')await p.getByRole('button',{name:'AR',exact:true}).filter({visible:true}).click();
    await p.locator('[data-testid=adm01][data-stage=ready]').waitFor();
    const row=p.locator(width===390?'.adm-ordercard':'.adm-table tbody tr');assert.equal(await row.count(),1);assert.ok((await row.innerText()).includes((BigInt(expectedMinor)/100n).toString()+','+(BigInt(expectedMinor)%100n).toString().padStart(2,'0')+' MAD'));
    assert.ok(!(await p.content()).includes(tokens.admin));assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    const detailTrigger=row.locator('button');await detailTrigger.click();await p.locator('.adm-detail').waitFor();assert.ok((await p.locator('.adm-detail').innerText()).includes(oid));await p.waitForFunction(()=>document.activeElement===document.querySelector('.adm-detail'));await p.keyboard.press('Escape');await p.locator('.adm-detail').waitFor({state:'detached'});await p.waitForFunction(()=>document.activeElement?.matches('.adm-ordercard button,.adm-table tbody button'));assert.equal(await detailTrigger.evaluate(el=>document.activeElement===el),true);
    const deniedWrites=await p.evaluate(async(q)=>[(await fetch('/adm-lab/data/orders?'+q,{method:'POST'})).status,(await fetch('/adm-lab/data/export?'+q)).status,(await fetch('/adm-lab/data/orders?'+q,{headers:{authorization:'Bearer '+'0'.repeat(64)}})).status],q);assert.deepEqual(deniedWrites,[404,400,403]);
    const file='integrated-'+lang+'-'+width+'.png';await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:join(out,file),animations:'disabled'});captures.push(file);
   }finally{broker.revoke(s.id);await ctx.close()}
  });
 }
 await qualifyD2Browser({browser,broker,tokens,oid,out,security});
 await test('E11 fresh DB denial and unavailable service; no writes from UI',async()=>{await admin.query('update j10_private.memberships set active=false where actor=$1',[actors.admin]);try{assert.equal((await call(detail)).status,403)}finally{await admin.query('update j10_private.memberships set active=true where actor=$1',[actors.admin])}const broken=await startCommercialHttpLab(async()=>{throw Error('fixture database unavailable')});try{const r=await fetch(broken.baseUrl+detail,{headers:{authorization:'Bearer '+tokens.admin}});assert.equal(r.status,503);assert.deepEqual(await r.json(),{status:'unavailable',scope:'LAB',manufacturable:false})}finally{await broken.close()}assert.equal(await count('commercial_orders'),1);assert.equal(await count('commercial_audit'),1);assert.equal(await count('simulated_payments'),0);assert.equal(await count('export_audit'),0)});
 assert.equal(checks.length,14);assert.equal(captures.length,4);console.log('J10_D1E_RESULT '+JSON.stringify({passed:checks.length,total:14,captures:captures.length}));
 }finally{if(browser)await browser.close();if(broker)await broker.close();if(svc)await svc.close();for(const c of [w,w2,reader])await close(c);writeFileSync(join(out,'d1e-report.json'),JSON.stringify({sha:process.env.GITHUB_SHA,checks,captures},null,2));console.log('J10_D1E_CLEANUP PASS')}
}
