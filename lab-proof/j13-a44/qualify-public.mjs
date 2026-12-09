// Candidate only. Existing authorized product CI, no LAB context or server creation.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from '/tmp/panokit-playwright/node_modules/playwright/index.mjs';
import {scenario,allowedDocument,BASELINE,ORIGIN} from './boundary.mjs';
assert.equal(process.env.CI,'true');
assert.equal(process.env.J13_BASELINE,BASELINE);
assert(process.env.J13_EVIDENCE);
const out=process.env.J13_EVIDENCE;mkdirSync(out,{recursive:true});
const report={scope:'PUBLIC_SEGMENTS_ONLY; deliberate discontinuity at industrial gate; no LAB or transaction',baseline:BASELINE,sha:process.env.GITHUB_SHA,checks:[],captures:[],errors:[]};
const check=(id,ok)=>{report.checks.push({id,pass:Boolean(ok)});assert(ok,id);};
const browser=await chromium.launch({headless:true});
try {
 for(const lang of ['fr','ar']) for(const width of [390,1440]) {
  const s=scenario(lang,width),key=`${lang}-${width}`;
  const ctx=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});
  try {
   const p=await ctx.newPage(),errors=[],denials=[];
   p.on('pageerror',e=>errors.push(e.name));
   await ctx.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url());
    if(u.origin!==ORIGIN || !['GET','HEAD'].includes(req.method()) || (req.isNavigationRequest()&&!allowedDocument(req.url()))) {denials.push({method:req.method(),path:u.pathname});return r.abort();}
    return r.continue();
   });
   async function shot(name){await p.evaluate(()=>document.fonts.ready);const file=`${key}-${name}.png`;await p.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});report.captures.push(file);}
   check(key+'/catalogue HTTP',(await p.goto(s.catalogue,{waitUntil:'domcontentloaded'})).ok());
   await p.locator('.j03-main').waitFor();
   check(key+'/catalogue language',await p.locator('.j03-main').getAttribute('lang')===lang && await p.locator('.j03-main').getAttribute('dir')===s.dir);
   await p.locator('input[value="liberal"]').check();await p.locator('.j03-activity-select').selectOption('chirurgien-dentiste');await p.locator('.j03-action').click();
   await p.locator('.j03-no-format').waitFor();
   check(key+'/format remains blocked',await p.locator('.j03-form-panel a[href*="studio"],.j03-form-panel a[href*="devis"]').count()===0);
   await shot('catalogue-gate');
   // Independent, explicitly labelled entry. Never presented as a catalogue transition.
   check(key+'/independent Studio HTTP',(await p.goto(s.studio,{waitUntil:'domcontentloaded'})).ok());
   await p.locator('#studio-name').fill(s.name);await p.locator('.studio-views button').nth(2).click();
   const original=await p.locator('.studio-main-sign-scroll svg').evaluate(n=>n.outerHTML);await shot('studio');
   await p.locator('#studio-price-review').click();
   const view=p.getByTestId('price-review');await view.waitFor();
   check(key+'/price language',await view.getAttribute('lang')===lang&&await view.getAttribute('dir')===s.dir);
   check(key+'/price closed',await p.getByTestId('price-total').textContent()===s.unavailable);
   check(key+'/both actions disabled',await p.getByTestId('price-action-mobile').isDisabled()&&await p.getByTestId('price-action-desktop').isDisabled());
   check(key+'/SVG preserved',await p.getByTestId('price-preview').locator('svg').evaluate(n=>n.outerHTML)===original);await shot('price-gate');
   await view.locator('a[href^="/studio"]').first().click();await p.locator('#studio-name').waitFor();
   check(key+'/draft preserved',await p.locator('#studio-name').inputValue()===s.name);
   check(key+'/Studio gate closed',await p.locator('.studio-gate button').isDisabled());
   check(key+'/no page errors',errors.length===0);check(key+'/no denied requests',denials.length===0);
  }catch(e){report.errors.push({key,error:String(e)});throw e;}finally{await ctx.close();}
 }
}finally{await browser.close();writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2));}
assert.equal(report.captures.length,12);assert.equal(report.errors.length,0);
