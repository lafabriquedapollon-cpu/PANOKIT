import assert from 'node:assert/strict';
import {chromium} from '/tmp/panokit-playwright/node_modules/playwright/index.mjs';
const origin='http://127.0.0.1:39178';
const browser=await chromium.launch({headless:true});
let checks=0;const check=(v,label)=>{assert.ok(v,label);checks++;};
const state=async(p,s)=>{try{await p.locator('[data-testid=j08-r2][data-state="'+s+'"]').waitFor({state:'visible',timeout:10000});}catch(e){console.error('STATE_DIAGNOSTIC',s,await p.locator('[data-testid=j08-r2]').getAttribute('data-state').catch(()=>null),await p.locator('body').innerText().then(s=>s.slice(0,1500)).catch(()=>''));throw e;}};
const reset=async(p)=>{await p.getByTestId('preview-reset').click();await state(p,'review');await p.locator('img.verified-image').waitFor();};
try{
 for(const lang of ['fr','ar'])for(const width of [320,390,768,1440]){
 const ctx=await browser.newContext({viewport:{width,height:844}}),p=await ctx.newPage();
 p.on('pageerror',e=>console.error('PAGE_ERROR',e.message));
 p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.error('BROWSER_CONSOLE',m.text());});
 p.on('response',async r=>{if(r.url().endsWith('/preview/bat/fixture')){const h=await r.allHeaders();console.log('FIXTURE_RESPONSE',r.status(),JSON.stringify(Object.fromEntries(Object.entries(h).filter(([k])=>['content-type','content-length','x-bat-fixture-length','cache-control','x-content-type-options','x-bat-source-sha256','x-bat-preview-sha256','content-encoding'].includes(k)))));}});
 p.on('requestfailed',r=>console.error('REQUEST_FAILED',r.url(),r.failure()?.errorText));
 await p.goto(origin+'/preview/bat?lang='+lang);await state(p,'review');await p.locator('img.verified-image').waitFor();
 await p.waitForFunction(()=>{const i=document.querySelector('img.verified-image');return i?.complete&&i.naturalWidth===600&&i.naturalHeight===260;});
 check(await p.getByTestId('j08-r2').getAttribute('dir')===(lang==='ar'?'rtl':'ltr'),'direction');
 check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow');
 await p.getByTestId('bat-start').click();await p.getByTestId('bat-otp').waitFor();
 await p.getByTestId('bat-otp').fill('000000');await p.getByTestId('bat-confirm').click();await p.getByTestId('bat-decision-message').waitFor();
 await p.getByTestId('bat-otp').fill('123456');await p.getByTestId('bat-confirm').click();await state(p,'approved');check(await p.locator('img.verified-image').count()===0,'approved no preview');
 await reset(p);await p.getByTestId('bat-refuse').click();await p.getByTestId('bat-confirm-refusal').click();await state(p,'refused');check(await p.locator('img.verified-image').count()===0,'refused no preview');
 for(const s of ['waiting','expired','replaced','locked','unavailable']){await p.getByTestId('preview-scenario').selectOption(s);await state(p,s);check(await p.locator('img.verified-image').count()===0,'closed '+s);}
 await ctx.close();
 }
 console.log('PREVIEW_BROWSER_CHECKS='+checks);
}finally{await browser.close();}
