import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {startNotificationBroker} from './notification-ui-broker.mjs';
import {qualifyBrokerHardening} from './notification-broker-hardening-tests.mjs';
import {renderView} from './notification-ui-lab.mjs';
export async function qualifyUi({admin,connect,close,scalar,denied,creds,actor,a,caseA,pickupReceipt,sessionHash,archiveBytes,archiveDigest,worker,pay,fault,claimFor,consent,invite,tx,drain}){
 assert.equal(process.env.J11_UI_LAB,'YES');
 const {chromium}=createRequire(process.env.J11_PLAYWRIGHT+'/package.json')('playwright');
 const out=join(dirname(process.env.J11_EVIDENCE),'ui');mkdirSync(out,{recursive:true});
 const checks=[],captures=[],matrix=[];
 const check=(name,ok)=>{checks.push({name,pass:!!ok});assert.ok(ok,name);};
 // Focused presentation regressions: no invented BAT version or inapplicable fallback copy.
 for(const lang of ['fr','ar']){
  const bat=lang==='fr'?'BAT':'التصميم',sms=lang==='fr'?'SMS de secours':'رسالة نصية بديلة';
  const event={ref:'NTF-0123456789AB',type:'payment.simulated.v1',recipient:'admin',state:'DELIVERY_UNKNOWN',channel:'INTERNAL',version:0,occurredAt:'2026-01-01T00:00:00Z',lastAttempt:null,correlation:'COR-0123456789AB'};
  const render=patch=>renderView('adm',lang,{rows:[{...event,...patch}]}).html;
  for(const channel of ['INTERNAL','SMS_FAKE','WHATSAPP_FAKE']){
   const html=render({channel});
   check('r1-'+lang+'-'+channel+'-payment-no-bat',!html.includes(bat+' v0'));
   check('r1-'+lang+'-'+channel+'-unknown-copy',html.includes(sms)===(channel==='WHATSAPP_FAKE'));
  }
  check('r1-'+lang+'-payment-nonzero-no-bat',!render({version:9}).includes(bat+' v9'));
  check('r1-'+lang+'-bat-version',render({type:'bat.action.required.v1',version:3}).includes(bat+' v3'));
  check('r1-'+lang+'-bat-zero-omitted',!render({type:'bat.action.required.v1'}).includes(bat+' v0'));
  check('r1-'+lang+'-workshop-zero-omitted',!renderView('workshop',lang,{rows:[{ref:'DOS-0123456789AB',state:'review',version:0,decision:null,manufacturable:false}]}).html.includes(bat+' v0'));
 }
 const bindings={adm:{sqlRole:'j11_reader_admin',args:[null,null,null,actor]},client:{sqlRole:'j11_reader_a',args:[pickupReceipt,sessionHash,null,null]},workshop:{sqlRole:'j11_reader_workshop',args:[null,null,null,null]}};
 const bindVersion=v=>({...bindings.client,args:[pickupReceipt,sessionHash,v,null]});
 const read=async(b,signal)=>{
  if(b.broken)throw Error('fixture unavailable');
  signal?.throwIfAborted();
  const c=await connect(b.sqlRole,creds[b.sqlRole]);
  let closing;
  const end=()=>closing??=Promise.resolve().then(()=>close(c));
  const abort=()=>{void end().catch(()=>{});};
  signal?.addEventListener('abort',abort,{once:true});
  try{
   signal?.throwIfAborted();
   // Linux PG17 LAB: detect a disconnected client even while waiting for a lock.
   // This changes only the ephemeral scoped reader connection, not server configuration.
   if(signal)await c.query("set client_connection_check_interval='100ms'");
   signal?.throwIfAborted();
   return await scalar(c,'select j11_private.ui_read($1,$2,$3,$4)',b.args);
  }
  finally{signal?.removeEventListener('abort',abort);await end();}
 };
 let hold=null;
 const brokerRead=async(b,signal)=>{
  const v=await read(b,signal);
  if(hold&&hold.role===b.sqlRole){
   const h=hold;hold=null;h.enter();
   let stop;
   try{await Promise.race([h.wait,new Promise((_,reject)=>{stop=()=>reject(Error('stopped'));signal.addEventListener('abort',stop,{once:true});if(signal.aborted)stop();})]);}
   finally{signal.removeEventListener('abort',stop);}
  }
  return v;
 };
 const rules=[['OUTPUT','-o','lo','-p','tcp','-d','127.0.0.1','--dport','39191','-j','ACCEPT'],['OUTPUT','-o','lo','-p','tcp','-s','127.0.0.1','--sport','39191','-m','conntrack','--ctstate','ESTABLISHED','-j','ACCEPT']];
 const rule=(op,r)=>execFileSync('sudo',['-n','iptables',op,...r],{stdio:'pipe'});
 let broker,browser,installed=0;
 const membership=active=>admin.query('update j10_private.memberships set active=$1 where actor=$2',[active,actor]);
 const ref=id=>'NTF-'+id.slice(0,12).toUpperCase();
 const workshopAssign=value=>admin.query("update j11_private.consent_fixtures set workshop=$1 where role_kind='workshop'",[value]);
 const request=async(role,id,path='/j11-lab/data/'+role,extra={})=>fetch(broker.baseUrl+path,{headers:{...(id?{cookie:'panokit_j11_lab='+id}:{}),...extra},redirect:'error',signal:AbortSignal.timeout(6000)});
 const stage=(p,s)=>p.locator('body[data-state='+s+']').waitFor({timeout:10000});
 async function setup(role,lang,binding=bindings[role],cookieRole=role){
  const ctx=await browser.newContext({viewport:{width:390,height:844},locale:lang});
  const sid=broker.issue(cookieRole,binding);
  await ctx.addCookies([{name:'panokit_j11_lab',value:sid,domain:'127.0.0.1',path:'/j11-lab/',httpOnly:true,sameSite:'Strict'}]);
  const requests=[],external=[];await ctx.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===broker.baseUrl){requests.push(url);return r.continue();}external.push(url);return r.abort();});
  const p=await ctx.newPage();return {p,ctx,sid,requests,external,url:broker.baseUrl+'/j11-lab/'+role+'/'+lang};
 }
 async function dispose(s){broker.revoke(s.sid);await s.ctx.close();}
 async function layout(s,role,lang,expected){
  const {p}=s;
  await stage(p,expected);
  for(const width of [320,390,768,1440]){
   await p.setViewportSize({width,height:width<800?844:1000});await p.evaluate(()=>document.fonts.ready);
   const m=await p.evaluate(()=>{
    const q=s=>[...document.querySelectorAll(s)],body=document.body,detail=q('.detail')[0],selected=q('.item.selected')[0];
    return {state:body.dataset.state,width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth+1,lang:document.documentElement.lang,dir:document.documentElement.dir,h1:q('h1').length,guard:q('.guard').length,
     closed:!q('.kpis,.rows,.detail,.timeline,nav,.ref').length,selected:!detail||(!!selected&&selected.textContent.includes(detail.dataset.detail)),
     mobileDetail:innerWidth>760||!detail||detail.getBoundingClientRect().top<q('.rows')[0].getBoundingClientRect().top,
     mobileJournal:innerWidth>760||q('.rows').every(e=>{const last=e.lastElementChild;return getComputedStyle(e).overflowY==='visible'&&e.scrollHeight<=e.clientHeight+1&&(!last||last.getBoundingClientRect().bottom<=e.getBoundingClientRect().bottom+1);}),
     buttons:q('button,select').filter(e=>e.getBoundingClientRect().width>0).every(e=>e.getBoundingClientRect().height>=44),
     disabled:q('button:disabled').length,body:body.innerText,storage:localStorage.length+sessionStorage.length,cookie:document.cookie};
   });
   const key=role+'-'+expected+'-'+lang+'-'+width;
   const closed=['denied','loading','unavailable'].includes(expected);
   check(key+'/layout',!m.overflow&&m.lang===lang&&m.dir===(lang==='ar'?'rtl':'ltr')&&m.h1===1&&m.guard===1&&m.selected&&m.mobileDetail&&m.mobileJournal&&m.buttons);
   check(key+'/privacy',m.storage===0&&!m.cookie.includes('panokit_j11_lab')&&(!closed||m.closed)&&(!closed||!/(NTF|DOS|COR)-[A-F0-9]{12}/.test(m.body))&&(role!=='client'||!/NTF-|COR-|WhatsApp|واتساب|réconciliation|المطابقة/.test(m.body))&&(role!=='workshop'||!/Registre commercial|السجل التجاري|WhatsApp|واتساب|MAD|NTF-|COR-/.test(m.body)));
   check(key+'/guard',!['adm','workshop'].includes(role)||closed||expected==='empty'||m.disabled>=1);
   matrix.push({key,width,lang,role,state:expected,passed:true});
   if(width===390||width===1440){const file=key+'.png';await p.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});captures.push(file);}
  }
  check(role+'-'+expected+'-'+lang+'/requests',s.external.length===0&&!s.requests.some(u=>u.includes(sessionHash)||u.includes(s.sid)));
 }
 async function capture(role,expected,binding=bindings[role],prepare=null,cookieRole=role){
  for(const lang of ['fr','ar']){
   const s=await setup(role,lang,binding,cookieRole);try{
    if(expected==='loading'){
     let release;const gate=new Promise(r=>release=r);await s.p.route('**/j11-lab/data/'+role,async r=>{await gate;await r.continue().catch(()=>{});});
     try{await s.p.goto(s.url,{waitUntil:'domcontentloaded'});await layout(s,role,lang,expected);}finally{release();}
    }else{
     await s.p.goto(s.url,{waitUntil:'domcontentloaded'});
     if(prepare)await prepare(s.p);
     await layout(s,role,lang,expected);
    }
   }finally{await dispose(s);}
  }
 }
 try{
  await admin.query(readFileSync(new URL('./notification-ui-projection-lab.sql',import.meta.url),'utf8'));
  for(const r of rules){rule('-I',r);installed++;}
  await qualifyBrokerHardening(check);
  broker=await startNotificationBroker(brokerRead);
  browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking']});
  // Fresh state sources are real J08/J10 functions plus the existing D1C worker.
  await consent(true,false,false);const suppressed=await invite();await consent(true,true,true);await drain();
  const unknown=await pay();await fault(unknown,1,'UNKNOWN');assert.equal(await worker.finish(await claimFor(unknown)),'DELIVERY_UNKNOWN');
  const failed=await pay();await fault(failed,1,'DEFINITE_PERMANENT');assert.equal(await worker.finish(await claimFor(failed)),'FAILED_FINAL');
  const accepted=await pay();assert.equal(await worker.finish(await claimFor(accepted)),'SIMULATED_ACCEPTED');
  const stale=await pay();await admin.query("update j11_private.intents set expires_at=clock_timestamp()-interval '1 second' where intent_id=$1",[stale]);assert.deepEqual(await worker.claim(),{status:'swept',state:'CANCELLED_STALE'});
  const retry=await pay();await fault(retry,1,'DEFINITE_TRANSIENT');assert.equal(await worker.finish(await claimFor(retry)),'RETRY_WAIT');
  const claimed=await pay();const claim=await claimFor(claimed);
  const pending=await pay();
  const admData=await read(bindings.adm);
  check('admin-real-states',Object.keys({unknown,failed,accepted,stale,retry,claimed,pending}).length===7&&[unknown,failed,accepted,stale,retry,claimed,pending,suppressed.id].every(id=>admData.rows.some(r=>r.ref===ref(id))));
  // Prove actual SQL cancellation, not just a delay after the database read.
  // Keep the fixture lock held until the reader backend has disappeared.
  const waitFor=async(fn,ms)=>{
   const deadline=performance.now()+ms;
   do{const result=await fn();if(result)return result;await new Promise(r=>setTimeout(r,20));}while(performance.now()<deadline);
   return null;
  };
  for(const mode of ['revoke','deadline']){
   const sid=broker.issue('adm',bindings.adm);
   const blocker=await scalar(admin,'select pg_backend_pid()');
   let pending,transaction=false,pid=null;
   try{
    await admin.query('begin');transaction=true;
    await admin.query('lock table j10_private.memberships in access exclusive mode');
    const started=performance.now();
    pending=request('adm',sid);void pending.catch(()=>{});
    pid=await waitFor(async()=>{
     await admin.query('select pg_stat_clear_snapshot()');
     const r=await admin.query("select pid from pg_stat_activity where usename='j11_reader_admin' and state='active' and wait_event_type='Lock' and query like 'select j11_private.ui_read(%' and $1::int=any(pg_blocking_pids(pid))",[blocker]);
     return r.rows.length===1?r.rows[0].pid:null;
    },2500);
    check('d2-pg-'+mode+'-actual-query-blocked',Number.isInteger(pid));
    if(mode==='revoke')broker.revoke(sid);
    const response=await pending,elapsed=Math.round(performance.now()-started);
    const body=await response.json();
    check('d2-pg-'+mode+'-fail-closed',response.status===(mode==='revoke'?403:503)&&Object.keys(body).sort().join('|')==='manufacturable|scope|status'&&body.manufacturable===false);
    const gone=await waitFor(async()=>{
     await admin.query('select pg_stat_clear_snapshot()');
     return await scalar(admin,'select not exists(select 1 from pg_stat_activity where pid=$1)',[pid]);
    },2500);
    check('d2-pg-'+mode+'-backend-gone-before-unlock',gone===true);
    console.log('J11_D2_PG_CANCEL '+JSON.stringify({mode,blocked:true,backendGoneBeforeUnlock:true,status:response.status,elapsedMs:elapsed,scope:'LAB'}));
   }finally{
    broker.revoke(sid);
    if(transaction)await admin.query('rollback');
    if(pending)await Promise.allSettled([pending]);
   }
   const fresh=broker.issue('adm',bindings.adm);
   try{const response=await request('adm',fresh);check('d2-pg-'+mode+'-recovery',response.status===200&&(await response.json()).status==='ok');}
   finally{broker.revoke(fresh);}
  }
  // R2 real fixture pagination: visit every reference, preserve order and fail-closed state.
  for(const lang of ['fr','ar']){
   const view=await setup('adm',lang);
   try{
    const p=view.p;
    await p.goto(view.url,{waitUntil:'domcontentloaded'});await stage(p,'normal');
    check('r2-'+lang+'-100-real-rows',admData.rows.length===100);
    const refs=admData.rows.map(r=>r.ref);
    const dataRequests=()=>view.requests.filter(u=>u.endsWith('/j11-lab/data/adm')).length;
    for(const [width,size] of [[390,5],[1440,10]]){
     await p.setViewportSize({width,height:844});
     await p.waitForFunction(n=>document.querySelectorAll('.rows [data-select]').length===n,size);
     const label='r2-'+lang+'-'+width;
     const before=dataRequests(),seen=[];
     for(let i=0;i<Math.ceil(refs.length/size);i++){
      const pageRefs=await p.locator('.rows [data-select]').evaluateAll(a=>a.map(e=>e.dataset.select));
      seen.push(...pageRefs);
      check(label+'-page-'+i, pageRefs.length===size&&await p.locator('.pager').getAttribute('data-page')===String(i)&&await p.locator('.detail').getAttribute('data-detail')===pageRefs[0]);
      if(i===0){
       check(label+'-first-prev-disabled',await p.locator('#prev').isDisabled());
       await p.locator('.rows [data-select]').nth(1).click();
       check(label+'-selection-stable',await p.locator('.detail').getAttribute('data-detail')===pageRefs[1]&&JSON.stringify(await p.locator('.rows [data-select]').evaluateAll(a=>a.map(e=>e.dataset.select)))===JSON.stringify(pageRefs));
      }
      if(i+1<Math.ceil(refs.length/size))await p.locator('#next').click();
     }
     check(label+'-all-unique',seen.length===refs.length&&new Set(seen).size===refs.length&&refs.every(r=>seen.includes(r)));
     check(label+'-last-next-disabled-focus',await p.locator('#next').isDisabled()&&await p.evaluate(()=>document.activeElement.id)==='prev');
     await p.locator('#prev').click();
     check(label+'-previous',await p.locator('.pager').getAttribute('data-page')===String(Math.ceil(refs.length/size)-2));
     check(label+'-local-only',dataRequests()===before&&view.external.length===0&&await p.evaluate(()=>localStorage.length+sessionStorage.length)===0);
     const height=await p.evaluate(()=>document.documentElement.scrollHeight);
     check(label+'-height',width>760||height<2000);
     console.log('J11_R2_PAGINATION '+JSON.stringify({lang,width,size,rows:seen.length,height}));
     await p.locator('#filter').selectOption('DELIVERY_UNKNOWN');
     check(label+'-filter-reset',await p.locator('.pager').getAttribute('data-page')==='0'&&await p.locator('#prev').isDisabled());
     await p.locator('#filter').selectOption('');
    }
   }finally{await dispose(view);}
  }
  await capture('adm','normal');
  for(const [expected,status] of [['pending','PENDING'],['claimed','CLAIMED'],['accepted','SIMULATED_ACCEPTED'],['retry','RETRY_WAIT'],['failed','FAILED_FINAL'],['suppressed','SUPPRESSED'],['stale','CANCELLED_STALE']]){
   await capture('adm',expected,bindings.adm,async p=>{await p.locator('#filter').selectOption(status);});
  }
  await capture('adm','empty',bindings.adm,async p=>{await p.locator('#filter').selectOption('CLAIMED');await p.locator('#type').selectOption('order.registered.v1');});
  for(const role of ['adm','client','workshop']){
   await capture(role,'loading');
   await capture(role,'denied',bindings.adm, null,role==='adm'?'client':'adm');
   await capture(role,'unavailable',{...bindings[role],broken:true});
  }
  // Browser selection and keyboard; then a real revoke while read is held.
  const selection=await setup('adm','fr');try{
   await selection.p.goto(selection.url,{waitUntil:'domcontentloaded'});await stage(selection.p,'normal');
   const row=selection.p.locator('[data-select]').nth(1);const chosen=await row.getAttribute('data-select');await row.focus();await selection.p.keyboard.press('Enter');
   check('keyboard-selection',await selection.p.locator('.detail').getAttribute('data-detail')===chosen&&await selection.p.evaluate(()=>document.activeElement.dataset.select)===chosen);
   let entered,release;const gate=new Promise(r=>entered=r),wait=new Promise(r=>release=r);
   hold={role:'j11_reader_admin',enter:entered,wait};
   await selection.p.locator('#refresh').click();await gate;await stage(selection.p,'loading');
   check('refresh-clears-data',await selection.p.locator('.rows,.kpis,.detail').count()===0);
   await membership(false);release();await stage(selection.p,'denied');check('revoked-inflight-no-data',await selection.p.locator('.rows,.detail,.kpis').count()===0);
   await membership(true);
  }finally{hold=null;await membership(true);await dispose(selection);}
  // Pending and claimed rows are no longer needed; do not fake an acceptance to keep visual state.
  // A real pending BAT with current source/link, then a real refusal, replacement, expiry and approval.
  const initial=await invite();
  await capture('client','normal',bindVersion(initial.version));
  const sid=broker.issue('client',bindVersion(initial.version));try{
   const response=await request('client',sid);const json=await response.json();check('client-safe-fields',response.status===200&&Object.keys(json.data).sort().join('|')==='changedAt|issuedAt|openedAt|state'&&!JSON.stringify(json).includes(initial.link)&&!JSON.stringify(json).includes(sessionHash));
   for(const r of ['adm','workshop'])check('client-cross-role-'+r,(await request(r,sid)).status===403);
   check('no-browser-id',(await request('client',sid,'/j11-lab/data/client?receipt='+pickupReceipt)).status===403);
   check('bad-origin',(await request('client',sid,undefined,{origin:'http://invalid.local'})).status===403);
  }finally{broker.revoke(sid);}
  const bad=broker.issue('client',{...bindings.client,args:[pickupReceipt,'0'.repeat(64),null,null]});
  try{const r=await request('client',bad);check('wrong-source-session',r.status===403&&Object.keys(await r.json()).sort().join('|')==='manufacturable|scope|status');}finally{broker.revoke(bad);}
  const wrong=broker.issue('client',{...bindings.client,sqlRole:'j11_reader_b'});
  try{check('other-reader-denied',(await request('client',wrong)).status===403);}finally{broker.revoke(wrong);}
  assert.equal(await tx('j08_client','select j08_private.refuse_bat($1,$2,$3,$4,$5,$6,$7)',[caseA,initial.version,sessionHash,initial.link,archiveDigest,true,'fr']),true);
  await capture('client','refused',bindVersion(initial.version));
  const next=await invite();await capture('client','replaced',bindVersion(initial.version));
  assert.equal(await tx('j08_issuer','select j08_private.expire_bat($1,$2,$3)',[caseA,next.version,archiveDigest]),true);
  await capture('client','expired',bindVersion(next.version));
  const current=await invite(),otp='123456';
  const challenge=await tx('j08_otp_sender','select j08_private.issue_otp($1,$2,$3,$4,$5,$6)',[caseA,current.version,sessionHash,current.link,archiveDigest,otp]);assert.ok(challenge);
  assert.equal(await tx('j08_client','select j08_private.confirm_otp($1,$2,$3,$4,$5,$6,$7,$8,$9)',[caseA,current.version,sessionHash,current.link,archiveDigest,challenge,otp,'lab-bat-v1','fr']),'approved');
  await capture('client','approved',bindVersion(current.version));
  await workshopAssign('j08_workshop_a');
  await capture('workshop','normal');
  const workshopData=await read(bindings.workshop);check('workshop-no-commercial',workshopData.rows.every(r=>Object.keys(r).sort().join('|')==='decision|manufacturable|ref|state|version'&&r.manufacturable===false));
  const impossible=workshopData.rows.find(r=>r.state==='infeasible');assert.ok(impossible);
  await capture('workshop','infeasible',bindings.workshop,p=>p.locator('[data-select="'+impossible.ref+'"]').click());
  const version=Number(await tx('j08_issuer','select j08_private.issue($1,$2,$3)',[caseA,current.version,archiveBytes]));
  assert.equal(await tx('j08_workshop_a','select j08_private.decide($1,$2,$3,$4)',[caseA,version,archiveDigest,'correction']),true);
  const correction=(await read(bindings.workshop)).rows.find(r=>r.state==='correction');assert.ok(correction);
  await capture('workshop','correction',bindings.workshop,p=>p.locator('[data-select="'+correction.ref+'"]').click());
  await workshopAssign('j08_workshop_b');await capture('workshop','empty');await workshopAssign('j08_workshop_a');
  const workshopSid=broker.issue('workshop',bindings.workshop);try{
   check('workshop-cross-role',(await request('adm',workshopSid)).status===403);
   check('workshop-direct-route-denied',(await request('workshop',workshopSid,'/j11-lab/data/workshop/anything')).status===403);
  }finally{broker.revoke(workshopSid);}
  check('missing-cookie',(await request('adm',null)).status===403);
  const short=broker.issue('adm',bindings.adm,1);await new Promise(r=>setTimeout(r,5));try{check('expired-session',(await request('adm',short)).status===403);}finally{broker.revoke(short);}
  // UI read RPC does not confer worker or source mutation privileges.
  for(const sqlRole of ['j11_reader_a','j11_reader_admin','j11_reader_workshop']){
   const c=await connect(sqlRole,creds[sqlRole]);try{await denied(()=>c.query('select j11_private.claim_next()'));await denied(()=>c.query('select * from j11_private.events'));}finally{await close(c);}
  }
  check('matrix-216',matrix.length===216&&new Set(matrix.map(r=>r.key)).size===216);check('captures-108',captures.length===108&&new Set(captures).size===108);
  console.log('J11_D1D_RESULT '+JSON.stringify({passed:checks.length,total:checks.length,matrix:matrix.length,captures:captures.length,chromium:browser.version(),scope:'LAB'}));
 }finally{
  if(browser)await browser.close();if(broker)await broker.close();
  for(let i=installed-1;i>=0;i--)rule('-D',rules[i]);
  writeFileSync(join(out,'ui-report.json'),JSON.stringify({sha:process.env.GITHUB_SHA,checks,matrix,captures,scope:'LAB'},null,2));
  console.log('J11_D1D_CLEANUP PASS');
 }
}
