import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from '/tmp/panokit-playwright/node_modules/playwright/index.mjs';

// Actual Chromium clicks and broker requests, real disposable PG17 adapter.
export async function runM4B({broker,next,provision,latestOtp,otpCount,decisionRow,count}){
 const origin=process.env.J08_D2_REACT_ORIGIN,out=process.env.J08_D2_EVIDENCE;
 assert.equal(origin,'http://127.0.0.1:39178');assert(out);
 const browser=await chromium.launch({headless:true}),contexts=[],checks=[],captures=[];
 const check=(name,ok)=>{checks.push({name,pass:!!ok});assert.ok(ok,name);};
 const capture=async(p,name)=>{await p.evaluate(()=>document.fonts.ready);const file='m4b-'+name+'.png';await p.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});captures.push(file);};
 const state=(p,s)=>p.locator('[data-testid=j08-r2][data-state="'+s+'"]').waitFor({state:'visible'});
 async function setup(lang,width,s){
  const ctx=await browser.newContext({viewport:{width,height:844}});contexts.push(ctx);
  if(s){const pair=s.cookie.split(';')[0],i=pair.indexOf('=');await ctx.addCookies([{name:pair.slice(0,i),value:pair.slice(i+1),domain:'127.0.0.1',path:'/bat',httpOnly:true,sameSite:'Strict',secure:false}]);}
  const p=await ctx.newPage(),mutations=[];
  p.on('request',r=>{if(r.url()===broker.origin+'/bat/decision')mutations.push(true);});
  await p.route(u=>u.origin===broker.origin&&(u.pathname==='/bat/react-proof'||u.pathname.startsWith('/_next/')),async route=>{
   const u=new URL(route.request().url()),headers={...route.request().headers()};delete headers.cookie;delete headers.authorization;delete headers.host;
   const response=await route.fetch({url:origin+u.pathname+u.search,headers,maxRedirects:0});await route.fulfill({response});
  });
  await p.goto(broker.origin+'/bat/react-proof?active=1&lang='+lang,{waitUntil:'domcontentloaded'});return {p,ctx,mutations};
 }
 const layout=async(p,lang)=>p.evaluate(l=>{const root=document.querySelector('[data-testid=j08-r2]');return root.lang===l&&root.dir===(l==='ar'?'rtl':'ltr')&&document.documentElement.scrollWidth<=innerWidth+1&&document.cookie===''&&localStorage.length===0&&sessionStorage.length===0;},lang);
 try{
  {
   const b=await next(),s=provision(b),n=otpCount(),{p,ctx,mutations}=await setup('fr',390,s);
   await state(p,'review');await p.getByTestId('bat-start').waitFor();check('fr/no-automatic-mutation',mutations.length===0&&otpCount()===n);
   check('fr/layout-private',await layout(p,'fr'));await capture(p,'fr-review');
   await p.getByTestId('bat-start').click();await p.getByTestId('bat-otp').waitFor();check('fr/issued-once',otpCount()===n+1&&mutations.length===1);
   await capture(p,'fr-otp');
   await p.getByTestId('bat-back').click();await p.getByTestId('bat-start').click();await p.getByTestId('bat-otp').waitFor();check('fr/back-no-resend',mutations.length===1&&otpCount()===n+1);
   const m=latestOtp(),wrong=m.code==='000000'?'000001':'000000';await p.getByTestId('bat-otp').fill(wrong);await p.getByTestId('bat-confirm').click();
   await p.getByTestId('bat-decision-message').waitFor();await p.getByTestId('bat-otp').waitFor();check('fr/wrong-cleared',await p.getByTestId('bat-otp').inputValue()===''&&mutations.length===2);
   await p.getByTestId('bat-otp').fill(m.code);await p.getByTestId('bat-confirm').click();await state(p,'approved');
   check('fr/pg-approved',(await decisionRow()).decision==='approved'&&await count()===1&&mutations.length===3);
   check('fr/terminal-no-mutation',await p.locator('[data-testid^="bat-"]:is(button,input)').count()===0);
   await capture(p,'fr-approved');await ctx.close();
  }
  {
   const b=await next(),s=provision(b),n=otpCount(),{p,ctx,mutations}=await setup('ar',1440,s);
   await state(p,'review');check('ar/layout-private',await layout(p,'ar'));await p.getByTestId('bat-refuse').click();await p.getByTestId('bat-confirm-refusal').waitFor();
   check('ar/refusal-confirmation-no-mutation',mutations.length===0&&await count()===0&&await p.locator('textarea').count()===0);
   await capture(p,'ar-refuse');await p.getByTestId('bat-back').click();await p.getByTestId('bat-refuse').click();await p.getByTestId('bat-confirm-refusal').click();await state(p,'refused');
   check('ar/pg-refused',(await decisionRow()).decision==='refused'&&(await decisionRow()).locale==='ar'&&await count()===1&&mutations.length===1&&otpCount()===n);
   await capture(p,'ar-refused');await ctx.close();
  }
  {
   const {p,ctx,mutations}=await setup('fr',390);await state(p,'unavailable');check('no-cookie/no-actions',await p.getByTestId('bat-start').count()===0&&mutations.length===0);await ctx.close();
  }
  check('five-captures',captures.length===5);assert.equal(checks.length,12);
 }finally{
  for(const ctx of contexts)await ctx.close().catch(()=>{});await browser.close();
  writeFileSync(join(out,'j08-m4b-report.json'),JSON.stringify({sha:process.env.GITHUB_SHA,checks,captures},null,2));
  console.log('J08_M4B_RESULT '+JSON.stringify({passed:checks.filter(x=>x.pass).length,total:checks.length,captures:captures.length}));
 }
}
