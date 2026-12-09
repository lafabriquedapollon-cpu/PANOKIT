import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from '/tmp/panokit-playwright/node_modules/playwright/index.mjs';
// Browser bridge is test-only, forwards a fixed harness capability out of band.
// No token is sent to Chromium and no live frontend route is installed.
export async function runWorkshopV5({post,tokenA,tokenB,revoke,expectedCaseId}){
 const origin=process.env.J08_D2_REACT_ORIGIN,out=process.env.J08_D2_EVIDENCE;
 assert.equal(origin,'http://127.0.0.1:39178');assert(out);
 const browser=await chromium.launch({headless:true}),checks=[],captures=[],audit=[],r2=[],r2Captures=[],r3=[],r3Captures=[],r4=[],r4Captures=[],r5=[],r5Captures=[],r6=[],r6Captures=[];
 const check=(name,value)=>{checks.push({name,pass:!!value});assert.ok(value,name);};
 const a4=(name,value)=>{audit.push({name,pass:!!value});assert.ok(value,name);};
 const a4r2=(name,value)=>{r2.push({name,pass:!!value});assert.ok(value,name);};
 const a4r3=(name,value)=>{r3.push({name,pass:!!value});assert.ok(value,name);};
 const a4r4=(name,value)=>{r4.push({name,pass:!!value});assert.ok(value,name);};
 const a4r5=(name,value)=>{r5.push({name,pass:!!value});assert.ok(value,name);};
 const a4r6=(name,value)=>{r6.push({name,pass:!!value});assert.ok(value,name);};
 async function setup(lang,width,token,malformed=false,mutate=null,presentation="r6"){
  const ctx=await browser.newContext({viewport:{width,height:844}}),p=await ctx.newPage();
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route(origin+'/workshop/queue',async route=>{
   const req=route.request();assert.equal(req.method(),'POST');assert.equal(req.postData(),null);assert.equal(req.headers().authorization,undefined);
   const r=await post(token);
   await route.fulfill({status:r.status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'},body:JSON.stringify(malformed?{...r.value,manufacturable:true}:mutate?mutate(r.value):r.value)});
  });
  await p.goto(origin+'/workshop/react-proof?lang='+lang+'&presentation='+presentation,{waitUntil:'domcontentloaded'});
  return {ctx,p,errors};
 }
 const state=(p,s)=>p.locator('[data-testid=j09-v5][data-state="'+s+'"]').waitFor();
 const capture=async(p,name)=>{await p.evaluate(()=>document.fonts.ready);const file='j09-v5-'+name+'.png';await p.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});captures.push(file);};
 try{
  for(const lang of ['fr','ar'])for(const width of [320,390,768,1440]){
   const {ctx,p,errors}=await setup(lang,width,tokenA);
   try{
    await state(p,'ready');const k=lang+'-'+width;
    check(k+'/layout',await p.evaluate(l=>{const r=document.querySelector('[data-testid=j09-v5]');return r.lang===l&&r.dir===(l==='ar'?'rtl':'ltr')&&document.documentElement.scrollWidth<=innerWidth+1&&r.querySelectorAll('h1').length===1&&localStorage.length===0&&sessionStorage.length===0;},lang));
    check(k+'/data',await p.getByTestId('j09-case').count()===1&&await p.getByTestId('j09-count-0').innerText()==='1'&&await p.getByTestId('j09-count-3').innerText()==='0'&&errors.length===0);
    a4(k+'/document language',await p.evaluate(l=>document.documentElement.lang===l&&document.documentElement.dir===(l==='ar'?'rtl':'ltr'),lang));
    a4(k+'/touch and names',await p.evaluate(()=>[...document.querySelectorAll('.workshop-v5 button,.workshop-v5 select,.workshop-v5 nav a')].filter(x=>x.getBoundingClientRect().width>0).every(x=>x.getBoundingClientRect().height>=44&&!!(x.getAttribute('aria-label')||x.textContent?.trim()))));
    a4(k+'/status contrast',await p.evaluate(()=>{const lum=c=>{const n=c.match(/\d+(?:\.\d+)?/g).slice(0,3).map(x=>Number(x)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*n[0]+.7152*n[1]+.0722*n[2];};return [...document.querySelectorAll('.v5-pill')].every(el=>{const s=getComputedStyle(el),a=lum(s.color),b=lum(s.backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5&&el.querySelector('svg')&&s.fontSize!=='11px';});}));
    a4(k+'/no invalid nested controls',await p.locator('.v5-row button,.v5-row a,.v5-row div').count()===0);
    if(width===390)a4(k+'/queue visible in first viewport',await p.locator('#v5-queue').evaluate(e=>e.getBoundingClientRect().top<innerHeight-100));
    await capture(p,k);
    await p.locator('.v5-filter select').selectOption('approved');check(k+'/filter',await p.getByTestId('j09-case').count()===0);
    await p.locator('.v5-filter select').selectOption('all');await p.getByTestId('j09-case').focus();await p.keyboard.press('Enter');check(k+'/keyboard',await p.getByTestId('j09-selected').isVisible()&&await p.getByTestId('j09-selected').innerText()===expectedCaseId);
    if(width<=390){await p.locator('.v5-menu').click();await p.locator('#v5-nav a[href="#v5-queue"]').focus();await p.keyboard.press('Escape');a4(k+'/menu escape',await p.locator('.v5-menu').evaluate(e=>document.activeElement===e&&e.getAttribute('aria-expanded')==='false'));}
    await p.locator('.v5-header button.v5-button').click();await p.waitForFunction(l=>document.documentElement.lang!==l,lang);a4(k+'/language switch',await p.locator('[data-testid=j09-v5]').getAttribute('lang')===(lang==='fr'?'ar':'fr'));
   }finally{await ctx.close();}
  }
  {const {ctx,p}=await setup('fr',390,tokenB);try{await state(p,'ready');check('other workshop empty',await p.getByTestId('j09-case').count()===0&&await p.getByTestId('j09-count-0').innerText()==='0');await capture(p,'empty');}finally{await ctx.close();}}
  {const {ctx,p}=await setup('ar',390,tokenA,true);try{await state(p,'unavailable');check('malformed projection denied',await p.getByTestId('j09-case').count()===0&&await p.getByTestId('j09-count-0').innerText()==='—');}finally{await ctx.close();}}
  for(const [name,mutate] of [['extra field',v=>({...v,price:999})],['released',v=>({...v,cases:v.cases.map(c=>({...c,production:'released'}))})],['duplicate',v=>({...v,cases:[...v.cases,...v.cases]})],['PII',v=>({...v,cases:v.cases.map(c=>({...c,customer:'SYNTHETIC'}))})]]){
   const {ctx,p}=await setup('fr',390,tokenA,false,mutate);try{await state(p,'unavailable');a4('adversarial/'+name,await p.getByTestId('j09-case').count()===0&&await p.getByTestId('j09-count-0').innerText()==='—');}finally{await ctx.close();}
  }
  // Explicit UI-only fixture layered on the authorized A2 response; not PG17 rows.
  const uiFixture=v=>({...v,cases:[
   {caseId:'11111111-1111-4111-8111-111111111111',version:2,technical:'feasible',bat:'approved'},
   {caseId:'11111111-2222-4222-8222-222222111111',version:3,technical:'feasible',bat:'awaiting'},
   {caseId:'22222222-2222-4222-8222-222222222222',version:4,technical:'feasible',bat:'refused'},
   {caseId:'33333333-3333-4333-8333-333333333333',version:0,technical:'review',bat:'draft'},
   {caseId:'44444444-4444-4444-8444-444444444444',version:1,technical:'correction',bat:'replaced'}
  ].map(c=>({...c,production:'not-released',manufacturable:false}))});
  for(const lang of ['fr','ar'])for(const width of [390,1440]){
   const {ctx,p,errors}=await setup(lang,width,tokenA,false,uiFixture);
   try{
    const k=lang+'-'+width;await state(p,'ready');
    a4r2(k+'/fixture counts',await p.getByTestId('j09-case').count()===5&&await p.getByTestId('j09-count-0').innerText()==='5'&&await p.getByTestId('j09-count-1').innerText()==='3'&&await p.getByTestId('j09-count-2').innerText()==='1'&&await p.getByTestId('j09-count-3').innerText()==='0');
    const refs=await p.getByTestId('j09-ref').allTextContents();
    a4r2(k+'/collision fallback',new Set(refs).size===5&&refs[0]==='11111111-1111-4111-8111-111111111111'&&refs[1]==='11111111-2222-4222-8222-222222111111'&&refs[2]==='22222222…222222');
    const file='j09-v5-synthetic-multicase-'+k+'.png';await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});r2Captures.push(file);
    await p.getByTestId('j09-case').nth(2).focus();await p.keyboard.press('Enter');await p.waitForFunction(()=>document.activeElement?.id==='v5-detail');
    a4r2(k+'/exact selection and focus',await p.getByTestId('j09-selected').innerText()==='22222222-2222-4222-8222-222222222222');
    await p.getByTestId('j09-back').click();await p.waitForFunction(()=>document.activeElement?.getAttribute('data-testid')==='j09-case');
    await p.locator('.v5-filter select').selectOption('approved');
    a4r2(k+'/filter and exact reference',await p.getByTestId('j09-case').count()===1&&await p.getByTestId('j09-selected').innerText()==='11111111-1111-4111-8111-111111111111'&&errors.length===0);
    a4r2(k+'/no overflow',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   }finally{await ctx.close();}
  }
  // UI-only bounded 12-case fixture; server ACL proof remains separate.
  const longFixture=v=>({...v,cases:Array.from({length:12},(_,i)=>({caseId:String(i+1).padStart(8,'0')+'-1111-4111-8111-'+String(i+1).padStart(12,'0'),version:i%3===0?0:1,technical:i%3===0?'review':'feasible',bat:i%3===0?'draft':i%3===1?'awaiting':'approved',production:'not-released',manufacturable:false}))});
  for(const lang of ['fr','ar'])for(const width of [390,1440]){
   const {ctx,p,errors}=await setup(lang,width,tokenA,false,longFixture);
   try{
    const k=lang+'-'+width;await state(p,'ready');
    a4r3(k+'/bounded queue',await p.getByTestId('j09-case').count()===5&&await p.getByTestId('j09-count-0').innerText()==='12'&&await p.getByTestId('j09-page').innerText()==='1/3');
    a4r3(k+'/derived work views',await p.getByTestId('j09-view-technical').locator('bdi').innerText()==='4'&&await p.getByTestId('j09-view-bat').locator('bdi').innerText()==='4'&&await p.getByTestId('j09-view-approved').locator('bdi').innerText()==='4');
    const file='j09-v5-r3-synthetic-'+k+'.png';await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});r3Captures.push(file);
    await p.getByTestId('j09-next').click();a4r3(k+'/page two',await p.getByTestId('j09-page').innerText()==='2/3'&&await p.getByTestId('j09-case').count()===5);
    await p.getByTestId('j09-next').click();a4r3(k+'/last page',await p.getByTestId('j09-page').innerText()==='3/3'&&await p.getByTestId('j09-case').count()===2&&await p.getByTestId('j09-next').isDisabled());
    await p.getByTestId('j09-search').fill('00000012-1111-4111-8111-000000000012');a4r3(k+'/exact local search',await p.getByTestId('j09-case').count()===1&&await p.getByTestId('j09-selected').innerText()==='00000012-1111-4111-8111-000000000012'&&await p.getByTestId('j09-page').count()===0);
    await p.getByTestId('j09-case').click();await p.waitForFunction(()=>document.activeElement?.id==='v5-detail');await p.getByTestId('j09-back').click();await p.waitForFunction(()=>document.activeElement?.getAttribute('data-testid')==='j09-case');a4r3(k+'/return focus',await p.getByTestId('j09-case').evaluate(el=>document.activeElement===el));
    await p.getByTestId('j09-reset').click();await p.getByTestId('j09-view-technical').click();a4r3(k+'/technical work view',await p.getByTestId('j09-case').count()===4&&await p.getByTestId('j09-view-technical').getAttribute('aria-pressed')==='true');
    await p.locator('.v5-filter select').selectOption('approved');a4r3(k+'/combined filter empty',await p.getByTestId('j09-case').count()===0&&await p.getByTestId('j09-selected').count()===0);
    await p.getByTestId('j09-reset').click();a4r3(k+'/reset and no storage',await p.getByTestId('j09-case').count()===5&&await p.getByTestId('j09-search').inputValue()===''&&await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&localStorage.length===0&&sessionStorage.length===0)&&errors.length===0);
   }finally{await ctx.close();}
  }
  // Separate mobile views: no repeated dashboard panels on the main work surface.
  for(const lang of ['fr','ar'])for(const width of [320,390]){
   let shrink=false;
   const {ctx,p,errors}=await setup(lang,width,tokenA,false,v=>{const a=longFixture(v);return shrink?{...a,cases:a.cases.slice(1)}:a;});
   try{
    const k=lang+'-'+width;await state(p,'ready');
    a4r4(k+'/queue only',await p.locator('#v5-queue').isVisible()&&!await p.locator('#v5-detail').isVisible()&&!await p.getByTestId('j09-summary').isVisible());
    await p.getByTestId('j09-case').first().click();await p.waitForFunction(()=>document.activeElement?.id==='v5-detail');
    a4r4(k+'/focused detail',await p.locator('#v5-detail').isVisible()&&!await p.locator('#v5-queue').isVisible()&&await p.getByTestId('j09-selected').innerText()==='00000001-1111-4111-8111-000000000001'&&await p.locator('#v5-controls').isVisible());
    const file='j09-v5-r4-detail-'+k+'.png';await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});r4Captures.push(file);
    await p.getByTestId('j09-back').click();await p.waitForFunction(()=>document.activeElement?.getAttribute('data-testid')==='j09-case');
    a4r4(k+'/return same exact row',await p.locator('#v5-queue').isVisible()&&!await p.locator('#v5-detail').isVisible()&&await p.getByTestId('j09-case').first().evaluate(el=>document.activeElement===el));
    await p.locator('.v5-menu').click();await p.locator('#v5-nav a[href="#v5-notifications"]').click();await p.waitForFunction(()=>document.activeElement?.id==='v5-notifications');
    a4r4(k+'/notifications independent',await p.locator('#v5-notifications').isVisible()&&!await p.locator('#v5-queue').isVisible()&&!await p.locator('#v5-detail').isVisible());
    await p.locator('#v5-notifications button').click();await p.waitForFunction(()=>document.activeElement?.getAttribute('data-testid')==='j09-case');
    await p.getByTestId('j09-case').first().click();await p.waitForFunction(()=>document.activeElement?.id==='v5-detail');
    shrink=true;await p.getByTestId('j09-refresh').click();await state(p,'ready');
    a4r4(k+'/removed selection not replaced',await p.getByTestId('j09-selected').count()===0&&await p.getByTestId('j09-back').isVisible()&&await p.locator('#v5-detail').isVisible());
    await p.getByTestId('j09-back').click();await p.waitForFunction(()=>document.activeElement?.id==='v5-queue');
    a4r4(k+'/safe recovery and no overflow',await p.locator('#v5-queue').isVisible()&&await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)&&errors.length===0);
   }finally{await ctx.close();}
  }
  // R5 checks measurable viewport density and contextual navigation, not an automatic UX score.
  for(const lang of ['fr','ar'])for(const width of [390,1440]){
   const {ctx,p,errors}=await setup(lang,width,tokenA,false,longFixture);
   try{
    const k=lang+'-'+width;await state(p,'ready');
    a4r5(k+'/queue counts and no duplicate summary',await p.getByTestId('j09-count-0').innerText()==='12'&&await p.getByTestId('j09-summary').count()===0&&await p.locator('.v5-view-note').isVisible());
    if(width===1440){
     const geometry=await p.evaluate(()=>{const rect=id=>{const r=document.querySelector(id).getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height};};return {q:rect('#v5-queue'),d:rect('#v5-detail'),n:rect('#v5-notifications'),a:rect('#v5-about'),height:document.documentElement.scrollHeight};});
     console.log('J09_A4_R5_GEOMETRY '+JSON.stringify({k,...geometry}));
     const {q,d,n,a,height}=geometry;
     a4r5(k+'/balanced desktop',Math.abs(q.top-d.top)<4&&Math.abs(n.top-a.top)<4&&n.top>=Math.max(q.bottom,d.bottom)&&height<=1250);
    }else{
     a4r5(k+'/queue context',await p.locator('.v5-stats').isVisible()&&await p.locator('#v5-queue').isVisible());
    }
    const firstFold=await p.evaluate(()=>{const r=document.querySelector('[data-testid=j09-case]').getBoundingClientRect(),s=document.querySelector('.v5-stats').getBoundingClientRect(),lock=document.querySelector('#v5-controls').getBoundingClientRect();return {top:r.top,bottom:r.bottom,rowHeight:r.height,metricsHeight:s.height,warningBottom:lock.bottom,viewport:innerHeight};});
    console.log('J09_A4_R6_FOLD '+JSON.stringify({k,...firstFold}));
    a4r6(k+'/first complete case above fold',firstFold.top>=0&&firstFold.bottom<=firstFold.viewport&&firstFold.rowHeight>=44);
    a4r6(k+'/compact metrics with visible warning',firstFold.warningBottom<=firstFold.top&&firstFold.metricsHeight<=(width===390?140:90)&&await p.locator('.v5-lab').isVisible()&&await p.locator('#v5-controls').isVisible()&&await p.locator('.v5-stat strong').count()===4);
    a4r6(k+'/visible search and three case statuses',await p.getByTestId('j09-search').isVisible()&&await p.getByTestId('j09-case').first().locator('.v5-pill').count()===3&&await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const foldFile='j09-v5-r6-fold-'+k+'.png';await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:join(out,foldFile),fullPage:false,animations:'disabled'});r6Captures.push(foldFile);
    const queueFile='j09-v5-r5-queue-'+k+'.png';await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:join(out,queueFile),fullPage:true,animations:'disabled'});r5Captures.push(queueFile);
    await p.getByTestId('j09-case').nth(2).click();await p.waitForFunction(()=>document.activeElement?.id==='v5-detail');
    a4r5(k+'/exact detail and lock',await p.getByTestId('j09-selected').innerText()==='00000003-1111-4111-8111-000000000003'&&await p.locator('#v5-controls').isVisible()&&await p.locator('.v5-lab').isVisible());
    if(width===390){
     a4r5(k+'/mobile detail first viewport',!await p.locator('.v5-stats').isVisible()&&await p.locator('#v5-detail').evaluate(el=>el.getBoundingClientRect().top<360)&&await p.getByTestId('j09-back').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight)&&await p.locator('h1 .v5-title-mobile').isVisible());
     const file='j09-v5-r5-detail-'+k+'.png';await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});r5Captures.push(file);
    }else{
     a4r5(k+'/desktop retains queue and KPI',await p.locator('.v5-stats').isVisible()&&await p.locator('#v5-queue').isVisible());
    }
    await p.getByTestId('j09-back').click();await p.waitForFunction(()=>document.activeElement?.getAttribute('data-testid')==='j09-case');
    a4r5(k+'/exact return and no overflow',await p.getByTestId('j09-case').nth(2).evaluate(el=>document.activeElement===el)&&await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)&&errors.length===0);
   }finally{await ctx.close();}
  }
  // R7 is the same data-owning React component, with independently selected presentation.
  const r7Checks=[],r7Captures=[];
  for(const lang of ['fr','ar'])for(const width of [390,1440]){
   const {ctx,p,errors}=await setup(lang,width,tokenA,false,longFixture,'r7');
   try{
    const k=lang+'-'+width;await state(p,'ready');
    const verify=(name,value)=>{r7Checks.push({name:k+'/'+name,pass:!!value});assert.ok(value,k+'/'+name);};
    verify('presentation and projection',await p.locator('[data-presentation=r7]').count()===1&&await p.getByTestId('j09-count-0').innerText()==='12'&&await p.getByTestId('j09-count-3').innerText()==='0'&&await p.getByTestId('j09-case').count()===5);
    verify('artwork and persistent lock',await p.locator('#v5-controls').isVisible()&&await p.locator('.v5-lab').isVisible()&&await p.locator('.r7-detail-art').isVisible()&&await p.locator('#r7-alerts').isVisible()&&await p.locator('.v5-heading').evaluate(e=>getComputedStyle(e,':before').backgroundImage.includes('r7-hero.webp')));
    verify('stack, direction, width and targets',await p.locator('#v5-queue').isVisible()&&await p.locator('#v5-detail').isVisible()&&await p.evaluate(l=>document.documentElement.lang===l&&document.documentElement.dir===(l==='ar'?'rtl':'ltr')&&document.documentElement.scrollWidth<=innerWidth+1&&[...document.querySelectorAll('.workshop-v5 button,.workshop-v5 select,.workshop-v5 nav a')].filter(e=>e.getBoundingClientRect().width>0).every(e=>e.getBoundingClientRect().height>=44),lang));
    const geometry=await p.evaluate(()=>{const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height};};return {q:rect('#v5-queue'),d:rect('#v5-detail'),n:rect('#v5-notifications'),a:rect('#r7-alerts'),about:rect('#v5-about'),hero:rect('.v5-heading'),copy:rect('.v5-heading>div'),refresh:rect('[data-testid=j09-refresh]'),row:rect('[data-testid=j09-case]'),height:document.documentElement.scrollHeight};});
    console.log('J09_A4_R7_D2_GEOMETRY '+JSON.stringify({k,...geometry}));
    verify('D3 independent contextual stacks',width===1440?Math.abs(geometry.q.top-geometry.d.top)<4&&(lang==='ar'?geometry.d.right<=geometry.q.left-8:geometry.q.right<=geometry.d.left-8)&&geometry.q.width>geometry.d.width&&Math.abs(geometry.n.left-geometry.d.left)<4&&Math.abs(geometry.a.left-geometry.d.left)<4&&geometry.n.top>=geometry.d.bottom&&geometry.n.top-geometry.d.bottom<=16&&geometry.a.top>=geometry.n.bottom&&geometry.a.top-geometry.n.bottom<=16:geometry.d.top>=geometry.q.bottom&&geometry.n.top>=geometry.d.bottom&&geometry.a.top>=geometry.n.bottom);
    verify('D3 contextual detail and first fold',await p.locator('#v5-detail').count()===1&&geometry.row.bottom<=844&&(width===1440?geometry.d.bottom<=844&&Math.abs(geometry.q.bottom-geometry.about.bottom)<=240:geometry.d.top>=geometry.q.bottom));
    verify('D3 full detail identity and status',await p.getByTestId('j09-selected').innerText()==='00000001-1111-4111-8111-000000000001'&&await p.locator('#v5-detail .v5-pill').count()===3&&await p.locator('#v5-detail .v5-detail').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    verify('D2 separated hero and density',geometry.copy.width<=geometry.hero.width*.61&&geometry.refresh.top>=geometry.hero.bottom&&geometry.row.height>=44&&geometry.height<=(width===390?2000:1350));
    verify('D2 readable status',await p.evaluate(()=>{const lum=c=>{const n=c.match(/\d+(?:\.\d+)?/g).slice(0,3).map(x=>Number(x)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*n[0]+.7152*n[1]+.0722*n[2];};return [...document.querySelectorAll('.v5-pill')].every(el=>{const s=getComputedStyle(el),a=lum(s.color),b=lum(s.backgroundColor);return parseFloat(s.fontSize)>=12&&(Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5&&el.scrollWidth<=el.clientWidth+1;});}));
    verify('D2-R2 whole status words',await p.evaluate(()=>[...document.querySelectorAll('.v5-row .r7-status-text')].every(el=>{const text=el.firstChild;if(!text||text.nodeType!==Node.TEXT_NODE)return false;const style=getComputedStyle(el);if(parseFloat(style.fontSize)<12||style.overflowWrap!=='normal'||style.wordBreak!=='normal')return false;for(const m of text.textContent.matchAll(/\S+/gu)){const range=document.createRange();range.setStart(text,m.index);range.setEnd(text,m.index+m[0].length);const rects=[...range.getClientRects()].filter(r=>r.width>0);if(rects.length!==1||rects[0].left<el.closest('.v5-pill').getBoundingClientRect().left-1||rects[0].right>el.closest('.v5-pill').getBoundingClientRect().right+1)return false;}return true;})));
    const file='j09-v5-r7-'+k+'.png';await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});r7Captures.push(file);
    await p.getByTestId('j09-case').nth(2).click();await p.waitForFunction(()=>document.activeElement?.id==='v5-detail');
    verify('exact selection',await p.getByTestId('j09-selected').innerText()==='00000003-1111-4111-8111-000000000003');
    await p.getByTestId('j09-back').click();await p.waitForFunction(()=>document.activeElement?.getAttribute('data-testid')==='j09-case');
    verify('exact return',await p.getByTestId('j09-case').nth(2).evaluate(el=>document.activeElement===el));
    await p.getByTestId('j09-search').fill('00000012-1111-4111-8111-000000000012');
    verify('search and no client storage',await p.getByTestId('j09-case').count()===1&&await p.getByTestId('j09-selected').innerText()==='00000012-1111-4111-8111-000000000012'&&await p.evaluate(()=>localStorage.length===0&&sessionStorage.length===0)&&errors.length===0);
   }finally{await ctx.close();writeFileSync(join(out,'j09-v5-a4-r7-report.json'),JSON.stringify({sha:process.env.GITHUB_SHA,source:'UI-only synthetic 12-case fixture, shared R6 engine',checks:r7Checks,captures:r7Captures},null,2));}
  }
  assert.equal(r7Checks.length,48);assert.equal(r7Captures.length,4);console.log('J09_A4_R7_RESULT '+JSON.stringify({passed:r7Checks.filter(x=>x.pass).length,total:r7Checks.length}));
  {const {ctx,p}=await setup('fr',390,tokenA);try{await state(p,'ready');const exact=await p.getByTestId('j09-selected').textContent();await p.getByTestId('j09-search').fill(exact);revoke(tokenA);await p.getByTestId('j09-refresh').click();await state(p,'unavailable');check('revoked clears previous data',await p.getByTestId('j09-case').count()===0&&await p.getByTestId('j09-selected').count()===0);a4r5('revocation clears search and filters',await p.getByTestId('j09-search').inputValue()===''&&await p.locator('.v5-filter select').inputValue()==='all'&&await p.getByTestId('j09-view-all').getAttribute('aria-pressed')==='true');await capture(p,'revoked');}finally{await ctx.close();}}
  assert.equal(checks.length,35);assert.equal(captures.length,10);assert.equal(audit.length,50);assert.equal(r2.length,20);assert.equal(r2Captures.length,4);assert.equal(r3.length,36);assert.equal(r3Captures.length,4);assert.equal(r4.length,24);assert.equal(r4Captures.length,4);assert.equal(r5.length,21);assert.equal(r5Captures.length,6);assert.equal(r6.length,12);assert.equal(r6Captures.length,4);
 }finally{await browser.close();writeFileSync(join(out,'j09-v5-report.json'),JSON.stringify({sha:process.env.GITHUB_SHA,checks,captures},null,2));console.log('J09_A3_RESULT '+JSON.stringify({passed:checks.filter(x=>x.pass).length,total:checks.length,captures:captures.length}));writeFileSync(join(out,'j09-v5-a4-report.json'),JSON.stringify({sha:process.env.GITHUB_SHA,checks:audit,captures},null,2));console.log('J09_A4_RESULT '+JSON.stringify({passed:audit.filter(x=>x.pass).length,total:audit.length}));writeFileSync(join(out,'j09-v5-a4-r2-report.json'),JSON.stringify({sha:process.env.GITHUB_SHA,source:'UI-only synthetic multi-case fixture, not PG17 data',checks:r2,captures:r2Captures},null,2));console.log('J09_A4_R2_RESULT '+JSON.stringify({passed:r2.filter(x=>x.pass).length,total:r2.length,captures:r2Captures.length}));writeFileSync(join(out,'j09-v5-a4-r3-report.json'),JSON.stringify({sha:process.env.GITHUB_SHA,source:'UI-only synthetic 12-case fixture, not PG17 population',checks:r3,captures:r3Captures},null,2));console.log('J09_A4_R3_RESULT '+JSON.stringify({passed:r3.filter(x=>x.pass).length,total:r3.length,captures:r3Captures.length}));writeFileSync(join(out,'j09-v5-a4-r4-report.json'),JSON.stringify({sha:process.env.GITHUB_SHA,source:'UI-only synthetic mobile fixture, not PG17 population',checks:r4,captures:r4Captures},null,2));console.log('J09_A4_R4_RESULT '+JSON.stringify({passed:r4.filter(x=>x.pass).length,total:r4.length,captures:r4Captures.length}));writeFileSync(join(out,'j09-v5-a4-r5-report.json'),JSON.stringify({sha:process.env.GITHUB_SHA,source:'UI-only synthetic 12-case fixture and actual revoked A2 session',checks:r5,captures:r5Captures},null,2));console.log('J09_A4_R5_RESULT '+JSON.stringify({passed:r5.filter(x=>x.pass).length,total:r5.length,captures:r5Captures.length}));writeFileSync(join(out,'j09-v5-a4-r6-report.json'),JSON.stringify({sha:process.env.GITHUB_SHA,source:'UI-only synthetic 12-case fixture, first viewport FR/AR',checks:r6,captures:r6Captures},null,2));console.log('J09_A4_R6_RESULT '+JSON.stringify({passed:r6.filter(x=>x.pass).length,total:r6.length,captures:r6Captures.length}));}
}
