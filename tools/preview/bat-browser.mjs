import assert from 'node:assert/strict';
import {chromium} from '/tmp/panokit-playwright/node_modules/playwright/index.mjs';
const origin='http://127.0.0.1:39178';
const browser=await chromium.launch({headless:true});
let checks=0;const check=(v,label)=>{assert.ok(v,label);checks++;};
const state=async(p,s)=>p.locator('[data-testid=j08-r2][data-state="'+s+'"]').waitFor({state:'visible'});
const reset=async(p)=>{await p.getByTestId('preview-reset').click();await state(p,'review');await p.locator('img.verified-image').waitFor();};
try{
 for(const lang of ['fr','ar'])for(const width of [320,390,768,1440]){
 const ctx=await browser.newContext({viewport:{width,height:844}}),p=await ctx.newPage();
 await p.goto(origin+'/preview/bat?lang='+lang);await state(p,'review');await p.locator('img.verified-image').waitFor();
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
