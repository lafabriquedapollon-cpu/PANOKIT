// MED-01 acceptance against the actual built Studio, with synthetic identities only.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '/tmp/panokit-playwright/node_modules/playwright/index.mjs';
const origin='http://127.0.0.1:3000',out=process.env.MED_EVIDENCE;
assert.ok(out);mkdirSync(out,{recursive:true});
const report={head:process.env.GITHUB_SHA,checks:[],errors:[],captures:[]};
const check=(id,pass,details)=>report.checks.push({id,pass:!!pass,details});
const models=['MED-A-v1','MED-B-v1','MED-C-v1','MED-D-v1'],fr='DR NOUR',ar='الدكتور نور';
const browser=await chromium.launch({headless:true});
try{
 for(const lang of ['fr','ar'])for(const width of [320,390,1440]){
  const key=lang+'-'+width,page=await browser.newPage({viewport:{width,height:width===1440?1000:844},hasTouch:width<500,isMobile:width<500});
  const errors=[],external=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('data:'))external.push(r.url());});
  try{
   const response=await page.goto(origin+'/studio?lang='+lang,{waitUntil:'networkidle'});
   check(key+'/http',response?.ok());
   check(key+'/locale',await page.locator('main').getAttribute('dir')===(lang==='ar'?'rtl':'ltr'));
   check(key+'/generic',await page.locator('.studio-template').count()===4);
   await page.locator('#studio-name').fill('GENERIC TEST');
   await page.locator('.studio-dental-switch button').nth(2).click();
   check(key+'/choices',await page.locator('[data-medical-choice]').count()===4);
   check(key+'/no-generic-controls',await page.locator('.studio-template,.studio-palette,#studio-info-panel,#studio-colors-panel,#studio-price-review').count()===0);
   await page.locator('#studio-dental-fr').fill(fr);
   await page.locator('#studio-dental-ar').fill(ar);
   const preview=page.locator('.studio-main-sign-scroll svg');
   check(key+'/scene-decodes',await page.evaluate(async()=>{try{const im=new Image();im.src='/visuals/studio/dent-d02-scene.webp';await im.decode();return im.naturalWidth===1000&&im.naturalHeight===517;}catch{return false;}}));
   for(const model of models){
    await page.locator('[data-medical-choice="'+model+'"]').click();
    for(const [index,mode] of ['plat','jour','nuit'].entries()){
     await page.locator('.studio-views button').nth(index).click();
     const k=key+'/'+model+'/'+mode;
     check(k+'/identity',await preview.getAttribute('data-medical-model')===model&&await preview.getAttribute('data-medical-view')===mode);
     await page.evaluate(()=>document.fonts.ready);
     const scene=preview.locator('[data-medical-scene]');
     check(k+'/scene-mode',mode==='plat'?await scene.count()===0:await scene.count()===1&&await scene.getAttribute('href')==='/visuals/studio/dent-d02-scene.webp');
     const geometry=await preview.locator('[data-studio-name="line"],[data-studio-secondary="title"]').evaluateAll(nodes=>nodes.map(n=>{const b=n.getBBox();return {x:b.x,y:b.y,w:b.width,h:b.height,text:n.textContent}}));
     const fn=geometry.find(n=>n.text===fr),an=geometry.find(n=>n.text===ar);
     check(k+'/names',!!fn&&!!an,geometry);
     if(model===models[1])check(k+'/central-name-prominence',!!fn&&!!an&&fn.w>=255&&an.w>=235,geometry);
     if(model===models[3])check(k+'/bilingual-optical-balance',!!fn&&!!an&&an.w/fn.w>=0.8&&an.w/fn.w<=1.25,geometry);
     check(k+'/bounds',geometry.every(b=>b.x>=5&&b.y>=5&&b.x+b.w<=995&&b.y+b.h<=245),geometry);
     check(k+'/no-text-collision',geometry.every((a,i)=>geometry.slice(i+1).every(b=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)<=1||Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)<=1)),geometry);
     const cx=n=>n.x+n.w/2,cy=n=>n.y+n.h/2;
     check(k+'/layout',!!fn&&!!an&&(model===models[0]?cx(fn)>500&&cx(an)>500&&cy(an)<cy(fn):model===models[1]?Math.abs(cx(fn)-500)<15&&Math.abs(cx(an)-500)<15&&cy(fn)<cy(an):model===models[2]?cx(fn)>500&&cx(an)>500&&cy(fn)<cy(an):cx(fn)<450&&cx(an)>550&&Math.abs(cy(fn)-cy(an))<20),geometry);
     check(k+'/unique-ids',await page.evaluate(()=>{const ids=[...document.querySelectorAll('.studio-dental-sign [id]')].map(e=>e.id);return ids.length===new Set(ids).size;}));
     check(k+'/gate',await page.locator('.studio-gate button').isDisabled()&&await page.locator('[data-medical-hold]').isVisible()&&await page.locator('#studio-price-review').count()===0);
     check(k+'/reflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
     const file=key+'-'+model+'-'+mode+'.png';await preview.screenshot({path:join(out,file),animations:'disabled'});report.captures.push(file);
    }
    // Exercise real browser geometry for wider identities, not only the reference fixture.
    if(model===models[1]||model===models[3]){
     const longFr='DR ALEXANDRE MAXIMILIEN',longAr='الدكتور عبد الرحمن محمد';
     await page.locator('#studio-dental-fr').fill(longFr);await page.locator('#studio-dental-ar').fill(longAr);
     await page.locator('.studio-views button').nth(0).click();
     const wide=await preview.locator('[data-studio-name="line"],[data-studio-secondary="title"]').evaluateAll(nodes=>nodes.map(n=>{const b=n.getBBox();return {x:b.x,y:b.y,w:b.width,h:b.height,text:n.textContent}}));
     check(key+'/'+model+'/wide-identity-bounds',wide.some(n=>n.text===longFr)&&wide.some(n=>n.text===longAr)&&wide.every(n=>n.x>=5&&n.y>=5&&n.x+n.w<=995&&n.y+n.h<=245),wide);
     check(key+'/'+model+'/wide-identity-collision',wide.every((a,i)=>wide.slice(i+1).every(b=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)<=1||Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)<=1)),wide);
     await page.locator('#studio-dental-fr').fill(fr);await page.locator('#studio-dental-ar').fill(ar);
    }
    await page.locator('#studio-dental-ar').fill('');
    check(key+'/'+model+'/latin-only',await preview.locator('[data-studio-name="line"]').count()===1&&await preview.locator('[data-studio-name="line"]').textContent()===fr);
    await page.locator('#studio-dental-fr').fill('');await page.locator('#studio-dental-ar').fill(ar);
    check(key+'/'+model+'/arabic-only',await preview.locator('[data-studio-name="line"]').count()===1&&await preview.locator('[data-studio-name="line"]').textContent()===ar);
    await page.locator('#studio-dental-fr').fill('W'.repeat(33));
    check(key+'/'+model+'/long-warning',await page.locator('.studio-preview [role=alert]').isVisible()&&await page.locator('#studio-dental-fr').inputValue()==='W'.repeat(33));
    await page.locator('#studio-dental-fr').fill(fr);
   }
   await page.locator('.studio-language button').nth(lang==='fr'?1:0).click();
   check(key+'/locale-retains-names',await page.locator('#studio-dental-fr').inputValue()===fr&&await page.locator('#studio-dental-ar').inputValue()===ar);
   await page.locator('.studio-dental-symbol input').uncheck();
   check(key+'/symbol-toggle',!await page.locator('.studio-dental-symbol input').isChecked());
   await page.locator('#studio-logo-panel summary').click();
   const png=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=64;c.height=64;const x=c.getContext('2d');x.fillStyle='#164583';x.fillRect(0,0,64,64);return c.toDataURL('image/png').split(',')[1];}),'base64');
   await page.locator('#studio-logo').setInputFiles({name:'test-only.png',mimeType:'image/png',buffer:png});
   await preview.locator('[data-studio-logo]').waitFor({state:'attached'});
   for(const model of models){await page.locator('[data-medical-choice="'+model+'"]').click();check(key+'/'+model+'/logo',await preview.locator('[data-studio-logo]').count()===1);}
   await page.locator('.studio-text-button').click();
   await page.locator('#studio-logo').setInputFiles({name:'test-only.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')});
   check(key+'/reject-svg',await page.locator('#studio-logo-panel [role=alert]').isVisible()&&await preview.locator('[data-studio-logo]').count()===0);
   await page.locator('.studio-dental-switch button').nth(1).click();
   check(key+'/dental-preserved',await page.locator('[data-dental-choice]').count()===4&&await preview.getAttribute('data-dental-model')==='DENT-D01-v1'&&await page.locator('[data-dental-hold]').isVisible());
   await page.locator('.studio-dental-switch button').nth(0).click();
   check(key+'/generic-preserved',await page.locator('#studio-name').inputValue()==='GENERIC TEST'&&await page.locator('.studio-template').count()===4);
   await page.locator('.studio-dental-switch button').nth(2).click();
   check(key+'/return-med',await page.locator('#studio-dental-fr').inputValue()===fr&&await page.locator('#studio-dental-ar').inputValue()===ar);
   check(key+'/page-errors',!errors.length,errors);check(key+'/external',!external.length,external);
   const full=key+'-studio.png';await page.screenshot({path:join(out,full),fullPage:true,animations:'disabled'});report.captures.push(full);
  }catch(e){report.errors.push({key,message:String(e)});}finally{await page.close();}
 }
}finally{await browser.close();writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks.length,passed:report.checks.filter(c=>c.pass).length,failed:report.checks.filter(c=>!c.pass),errors:report.errors,captures:report.captures.length}));}
assert.equal(report.errors.length,0);assert.equal(report.checks.filter(c=>!c.pass).length,0);assert.equal(report.captures.length,78);
