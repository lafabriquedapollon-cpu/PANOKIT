import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from '/tmp/panokit-playwright/node_modules/playwright/index.mjs';

// Browser proof against the actual loopback broker and disposable PG17.
export async function runM5({broker,next,provision,latestOtp,otpCount,decisionRow,count,expectedCaseId}){
 const origin=process.env.J08_D2_REACT_ORIGIN,out=process.env.J08_D2_EVIDENCE;
 assert.equal(origin,'http://127.0.0.1:39178');assert(out);
 const browser=await chromium.launch({headless:true}),contexts=[],checks=[],captures=[];
 const check=(name,ok)=>{checks.push({name,pass:!!ok});assert.ok(ok,name);};
 const capture=async(p,name)=>{await p.evaluate(()=>document.fonts.ready);const file='m5-'+name+'.png';await p.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});captures.push(file);};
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
 const focus=async(p,selector)=>{await p.waitForFunction(s=>document.activeElement?.matches(s),selector);return true;};
 const layout=async(p,lang)=>p.evaluate(l=>{
  const root=document.querySelector('[data-testid=j08-r2]'),targets=[...root.querySelectorAll('button:not([disabled]),input:not([disabled])')];
  return root.lang===l&&root.dir===(l==='ar'?'rtl':'ltr')&&document.documentElement.scrollWidth<=innerWidth+1&&root.querySelectorAll('h1').length===1&&targets.every(x=>x.getBoundingClientRect().height>=48)&&document.cookie===''&&localStorage.length===0&&sessionStorage.length===0;
 },lang);
 try{
  for(const lang of ['fr','ar'])for(const width of [320,390,768,1440]){
   const key=lang+'-'+width;
   {
    const b=await next(),s=provision(b),n=otpCount(),{p,ctx,mutations}=await setup(lang,width,s);
    await state(p,'review');await p.getByTestId('bat-start').waitFor();check(key+'/review',await layout(p,lang)&&mutations.length===0);
    if(width<=390){
     const compact=await p.evaluate(()=>{const toolbar=document.querySelector('[data-testid=j08-runtime-toolbar]'),refresh=toolbar.querySelector('button'),cta=document.querySelector('[data-testid=bat-start]');return {toolbar:toolbar.getBoundingClientRect().height,width:refresh.getBoundingClientRect().width,height:refresh.getBoundingClientRect().height,label:refresh.getAttribute('aria-label'),ctaTop:cta.getBoundingClientRect().top,viewport:innerHeight};});
     check(key+'/compact-toolbar',compact.toolbar<=120&&compact.width>=48&&compact.height>=48&&!!compact.label&&compact.ctaTop<=compact.viewport+80);
    }
    await capture(p,key+'-review');
    await p.getByTestId('bat-start').focus();await p.keyboard.press('Enter');await p.getByTestId('bat-otp').waitFor();
    check(key+'/otp-focus',await focus(p,'[data-testid=bat-otp]'));check(key+'/otp-layout',await layout(p,lang)&&otpCount()===n+1&&mutations.length===1&&await p.getByTestId('bat-confirm').isDisabled());
    await capture(p,key+'-otp');
    const m=latestOtp(),entry=lang==='ar'?m.code.replace(/[0-9]/g,c=>String.fromCharCode(0x660+Number(c))):m.code;
    await p.getByTestId('bat-otp').fill(entry);check(key+'/normalized',await p.getByTestId('bat-otp').inputValue()===m.code);
    await p.getByTestId('bat-confirm').focus();await p.keyboard.press('Enter');await state(p,'approved');
    check(key+'/approved-focus',await focus(p,'main h1'));check(key+'/focus-style',await p.locator('main h1').evaluate(el=>getComputedStyle(el).outlineColor==='rgb(28, 110, 158)'&&getComputedStyle(el).outlineWidth==='3px'));check(key+'/approved-pg',(await decisionRow()).decision==='approved'&&b.caseId===expectedCaseId&&(await decisionRow()).digest===b.expectedDigest&&(await decisionRow()).locale===lang&&await count()===1&&mutations.length===2);
    check(key+'/approved-version',(await p.getByTestId('bat-decision-version').innerText()).includes('V'+String(b.version).padStart(2,'0'))&&await p.locator('img.verified-image').count()===0&&await layout(p,lang));
    await capture(p,key+'-approved');await ctx.close();
   }
   {
    const b=await next(),s=provision(b),n=otpCount(),{p,ctx,mutations}=await setup(lang,width,s);
    await state(p,'review');await p.getByTestId('bat-refuse').click();await p.getByTestId('bat-confirm-refusal').waitFor();
    check(key+'/refuse-focus',await focus(p,'main h1'));check(key+'/refuse-layout',await layout(p,lang)&&mutations.length===0&&await count()===0);
    await capture(p,key+'-confirm-refusal');
    await p.getByTestId('bat-confirm-refusal').click();await state(p,'refused');
    check(key+'/refused-focus',await focus(p,'main h1'));check(key+'/refused-pg',(await decisionRow()).decision==='refused'&&b.caseId===expectedCaseId&&(await decisionRow()).digest===b.expectedDigest&&(await decisionRow()).locale===lang&&await count()===1&&mutations.length===1&&otpCount()===n);
    check(key+'/refused-version',(await p.getByTestId('bat-decision-version').innerText()).includes('V'+String(b.version).padStart(2,'0'))&&await p.locator('img.verified-image').count()===0&&await layout(p,lang));
    await capture(p,key+'-refused');await ctx.close();
   }
  }
  {
   const b=await next(),s=provision(b),{p,ctx,mutations}=await setup('fr',390,s);
   await state(p,'review');await p.getByTestId('bat-start').click();await p.getByTestId('bat-otp').waitFor();
   const m=latestOtp(),wrong=m.code==='000000'?'000001':'000000';
   for(let i=1;i<=5;i++){
    await p.getByTestId('bat-otp').fill(wrong);await p.getByTestId('bat-confirm').click();
    if(i<5){await p.getByTestId('bat-decision-message').waitFor();await p.getByTestId('bat-otp').waitFor();await p.waitForFunction(()=>document.querySelector('[data-testid=bat-otp]')?.value==='');}
   }
   await state(p,'locked');check('lock/no-consent',await count()===0&&mutations.length===6&&await p.getByTestId('bat-confirm').count()===0);await capture(p,'fr-locked');await ctx.close();
  }
  {
   const b=await next(),s=provision(b),{p,ctx,mutations}=await setup('ar',390,s);
   await state(p,'review');await p.getByTestId('bat-start').click();await p.getByTestId('bat-otp').waitFor();
   const m=latestOtp();s.revoke();await p.getByTestId('bat-otp').fill(m.code);await p.getByTestId('bat-confirm').click();await state(p,'unavailable');
   check('revoked/no-consent',await count()===0&&mutations.length===2&&await p.getByTestId('bat-confirm').count()===0&&await p.locator('img.verified-image').count()===0);
   await capture(p,'ar-revoked');await ctx.close();
  }
  check('capture-count',captures.length===42);assert.equal(checks.length,111);
 }finally{
  for(const ctx of contexts)await ctx.close().catch(()=>{});await browser.close();
  writeFileSync(join(out,'j08-m5-report.json'),JSON.stringify({sha:process.env.GITHUB_SHA,checks,captures},null,2));
  console.log('J08_M5_RESULT '+JSON.stringify({passed:checks.filter(x=>x.pass).length,total:checks.length,captures:captures.length}));
 }
}
