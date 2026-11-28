import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from '/tmp/panokit-playwright/node_modules/playwright/index.mjs';
// Browser bridge is test-only, forwards a fixed harness capability out of band.
// No token is sent to Chromium and no live frontend route is installed.
export async function runWorkshopV5({post,tokenA,tokenB,revoke}){
 const origin=process.env.J08_D2_REACT_ORIGIN,out=process.env.J08_D2_EVIDENCE;
 assert.equal(origin,'http://127.0.0.1:39178');assert(out);
 const browser=await chromium.launch({headless:true}),checks=[],captures=[],audit=[];
 const check=(name,value)=>{checks.push({name,pass:!!value});assert.ok(value,name);};
 const a4=(name,value)=>{audit.push({name,pass:!!value});assert.ok(value,name);};
 async function setup(lang,width,token,malformed=false,mutate=null){
  const ctx=await browser.newContext({viewport:{width,height:844}}),p=await ctx.newPage();
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route(origin+'/workshop/queue',async route=>{
   const req=route.request();assert.equal(req.method(),'POST');assert.equal(req.postData(),null);assert.equal(req.headers().authorization,undefined);
   const r=await post(token);
   await route.fulfill({status:r.status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'},body:JSON.stringify(malformed?{...r.value,manufacturable:true}:mutate?mutate(r.value):r.value)});
  });
  await p.goto(origin+'/workshop/react-proof?lang='+lang,{waitUntil:'domcontentloaded'});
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
    await p.locator('.v5-filter select').selectOption('all');await p.getByTestId('j09-case').focus();await p.keyboard.press('Enter');check(k+'/keyboard',await p.getByTestId('j09-selected').isVisible());
    if(width<=390){await p.locator('.v5-menu').click();await p.locator('#v5-nav a[href="#v5-queue"]').focus();await p.keyboard.press('Escape');a4(k+'/menu escape',await p.locator('.v5-menu').evaluate(e=>document.activeElement===e&&e.getAttribute('aria-expanded')==='false'));}
    await p.locator('.v5-header button.v5-button').click();await p.waitForFunction(l=>document.documentElement.lang!==l,lang);a4(k+'/language switch',await p.locator('[data-testid=j09-v5]').getAttribute('lang')===(lang==='fr'?'ar':'fr'));
   }finally{await ctx.close();}
  }
  {const {ctx,p}=await setup('fr',390,tokenB);try{await state(p,'ready');check('other workshop empty',await p.getByTestId('j09-case').count()===0&&await p.getByTestId('j09-count-0').innerText()==='0');await capture(p,'empty');}finally{await ctx.close();}}
  {const {ctx,p}=await setup('ar',390,tokenA,true);try{await state(p,'unavailable');check('malformed projection denied',await p.getByTestId('j09-case').count()===0&&await p.getByTestId('j09-count-0').innerText()==='—');}finally{await ctx.close();}}
  for(const [name,mutate] of [['extra field',v=>({...v,price:999})],['released',v=>({...v,cases:v.cases.map(c=>({...c,production:'released'}))})],['duplicate',v=>({...v,cases:[...v.cases,...v.cases]})],['PII',v=>({...v,cases:v.cases.map(c=>({...c,customer:'SYNTHETIC'}))})]]){
   const {ctx,p}=await setup('fr',390,tokenA,false,mutate);try{await state(p,'unavailable');a4('adversarial/'+name,await p.getByTestId('j09-case').count()===0&&await p.getByTestId('j09-count-0').innerText()==='—');}finally{await ctx.close();}
  }
  {const {ctx,p}=await setup('fr',390,tokenA);try{await state(p,'ready');revoke(tokenA);await p.getByTestId('j09-refresh').click();await state(p,'unavailable');check('revoked clears previous data',await p.getByTestId('j09-case').count()===0&&await p.getByTestId('j09-selected').count()===0);await capture(p,'revoked');}finally{await ctx.close();}}
  assert.equal(checks.length,35);assert.equal(captures.length,10);assert.equal(audit.length,50);
 }finally{await browser.close();writeFileSync(join(out,'j09-v5-report.json'),JSON.stringify({sha:process.env.GITHUB_SHA,checks,captures},null,2));console.log('J09_A3_RESULT '+JSON.stringify({passed:checks.filter(x=>x.pass).length,total:checks.length,captures:captures.length}));writeFileSync(join(out,'j09-v5-a4-report.json'),JSON.stringify({sha:process.env.GITHUB_SHA,checks:audit,captures},null,2));console.log('J09_A4_RESULT '+JSON.stringify({passed:audit.filter(x=>x.pass).length,total:audit.length}));}
}
