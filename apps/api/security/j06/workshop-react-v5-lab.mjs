import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from '/tmp/panokit-playwright/node_modules/playwright/index.mjs';
// Browser bridge is test-only, forwards a fixed harness capability out of band.
// No token is sent to Chromium and no live frontend route is installed.
export async function runWorkshopV5({post,tokenA,tokenB,revoke}){
 const origin=process.env.J08_D2_REACT_ORIGIN,out=process.env.J08_D2_EVIDENCE;
 assert.equal(origin,'http://127.0.0.1:39178');assert(out);
 const browser=await chromium.launch({headless:true}),checks=[],captures=[];
 const check=(name,value)=>{checks.push({name,pass:!!value});assert.ok(value,name);};
 async function setup(lang,width,token,malformed=false){
  const ctx=await browser.newContext({viewport:{width,height:844}}),p=await ctx.newPage();
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route(origin+'/workshop/queue',async route=>{
   const req=route.request();assert.equal(req.method(),'POST');assert.equal(req.postData(),null);assert.equal(req.headers().authorization,undefined);
   const r=await post(token);
   await route.fulfill({status:r.status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'},body:JSON.stringify(malformed?{...r.value,manufacturable:true}:r.value)});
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
    await capture(p,k);
    await p.locator('.v5-filter select').selectOption('approved');check(k+'/filter',await p.getByTestId('j09-case').count()===0);
    await p.locator('.v5-filter select').selectOption('all');await p.getByTestId('j09-case').focus();await p.keyboard.press('Enter');check(k+'/keyboard',await p.getByTestId('j09-selected').isVisible());
   }finally{await ctx.close();}
  }
  {const {ctx,p}=await setup('fr',390,tokenB);try{await state(p,'ready');check('other workshop empty',await p.getByTestId('j09-case').count()===0&&await p.getByTestId('j09-count-0').innerText()==='0');await capture(p,'empty');}finally{await ctx.close();}}
  {const {ctx,p}=await setup('ar',390,tokenA,true);try{await state(p,'unavailable');check('malformed projection denied',await p.getByTestId('j09-case').count()===0&&await p.getByTestId('j09-count-0').innerText()==='—');}finally{await ctx.close();}}
  {const {ctx,p}=await setup('fr',390,tokenA);try{await state(p,'ready');revoke(tokenA);await p.getByTestId('j09-refresh').click();await state(p,'unavailable');check('revoked clears previous data',await p.getByTestId('j09-case').count()===0&&await p.getByTestId('j09-selected').count()===0);await capture(p,'revoked');}finally{await ctx.close();}}
  assert.equal(checks.length,35);assert.equal(captures.length,10);
 }finally{await browser.close();writeFileSync(join(out,'j09-v5-report.json'),JSON.stringify({sha:process.env.GITHUB_SHA,checks,captures},null,2));console.log('J09_A3_RESULT '+JSON.stringify({passed:checks.filter(x=>x.pass).length,total:checks.length,captures:captures.length}));}
}
