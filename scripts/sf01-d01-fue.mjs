// CANDIDAT NON EXÉCUTÉ. Recette du vrai /studio compilé à partir du main épinglé.
// Pas de modification d'application. À exécuter via runner autorisé uniquement.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '/tmp/panokit-playwright/node_modules/playwright/index.mjs';
const origin='http://127.0.0.1:3000', out=process.env.SF01_EVIDENCE;
assert.ok(out); mkdirSync(out,{recursive:true});
const report={sourceBase:'6f528d593d37623cff80f6ba329d51d70cf834e6',head:process.env.GITHUB_SHA,checks:[],errors:[],captures:[]};
const check=(id,pass,details)=>report.checks.push({id,pass:!!pass,details});
const model='DENT-D01-v1';
const cases=[['A','A',''],['AM','AM',''],['WWWW','WWWW',''],['medium','Cabinet Nour Test',''],['long32','W'.repeat(32),''],['ar-short','','نور'],['ar-long','','مركز تجريبي لطب الأسنان'],['bilingual','Dr NOUR TEST','الدكتور نور']];
const views=['plat','jour','nuit'];
const browser=await chromium.launch({headless:true});
try{
 for(const lang of ['fr','ar'])for(const width of [390,1440]){
  const key=`${lang}-${width}`; const page=await browser.newPage({viewport:{width,height:width===1440?1000:844},hasTouch:width<500,isMobile:width<500});
  const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('data:'))external.push(r.url());});
  try{
   const response=await page.goto(`${origin}/studio?lang=${lang}`,{waitUntil:'networkidle'});check(key+'/http',response?.ok());
   await page.locator('.studio-dental-switch button').nth(1).click();await page.locator(`[data-dental-choice="${model}"]`).click();
   const preview=page.locator('.studio-main-sign-scroll svg'),frInput=page.locator('#studio-dental-fr'),arInput=page.locator('#studio-dental-ar'),symbol=page.locator('.studio-dental-symbol input');
   check(key+'/locale',await page.locator('main').getAttribute('dir')===(lang==='ar'?'rtl':'ltr'));
   check(key+'/four-models',await page.locator('[data-dental-choice]').count()===4);
   check(key+'/locked-controls',await page.locator('.studio-palette,#studio-info-panel,#studio-colors-panel,#studio-price-review').count()===0);
   const panel=page.locator('#studio-logo-panel');if(await panel.getAttribute('open')===null)await panel.locator('summary').click();
   const png=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=96;c.height=48;const x=c.getContext('2d');x.fillStyle='#164583';x.fillRect(0,0,96,48);return c.toDataURL('image/png').split(',')[1];}),'base64');
   for(const mark of ['symbol','none','logo']){
    if(await preview.locator('[data-studio-logo]').count())await panel.locator('.studio-text-button').click();
    await symbol.setChecked(mark==='symbol');
    if(mark==='logo'){await page.locator('#studio-logo').setInputFiles({name:'sf01-test.png',mimeType:'image/png',buffer:png});await preview.locator('[data-studio-logo]').waitFor({state:'attached'});}
    for(const [name,fr,ar] of cases){
     await frInput.fill(fr);await arInput.fill(ar);
     for(const [i,view] of views.entries()){
      const id=`${key}/${mark}/${name}/${view}`;await page.locator('.studio-views button').nth(i).click();await page.evaluate(()=>document.fonts.ready);
      check(id+'/selected',await preview.getAttribute('data-dental-model')===model&&await preview.getAttribute('data-dental-view')===view);
      const geometry=await preview.locator('[data-studio-name="line"],[data-studio-secondary="title"]').evaluateAll(nodes=>nodes.map(n=>{const b=n.getBBox();return {x:b.x,y:b.y,w:b.width,h:b.height,text:n.textContent,name:n.getAttribute('data-studio-name')==='line'};}));
      const names=geometry.filter(n=>n.name).map(n=>n.text).sort();check(id+'/exact-names',JSON.stringify(names)===JSON.stringify([fr,ar].filter(Boolean).sort()),geometry);
      check(id+'/bounds',geometry.length>0&&geometry.every(b=>b.w>0&&b.h>0&&b.x>=2&&b.y>=2&&b.x+b.w<=998&&b.y+b.h<=248),geometry);
      check(id+'/no-collision',geometry.every((a,i)=>geometry.slice(i+1).every(b=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)<=1||Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)<=1)),geometry);
      check(id+'/mark',await preview.locator('[data-dental-symbol]').count()===(mark==='none'?0:1)&&await preview.locator('[data-studio-logo]').count()===(mark==='logo'?1:0));
      if(mark==='logo')check(id+'/logo-ratio',await preview.locator('[data-studio-logo]').getAttribute('preserveAspectRatio')==='xMidYMid meet'&&await symbol.isDisabled());
      check(id+'/scene',await preview.locator('[data-dental-scene]').count()===(view==='plat'?0:1));
      check(id+'/no-warning',await page.locator('.studio-preview [role=alert]').count()===0);
      check(id+'/input-preserved',await frInput.inputValue()===fr&&await arInput.inputValue()===ar);
      check(id+'/gate',await page.locator('.studio-gate button').isDisabled()&&await page.locator('[data-dental-hold]').isVisible());
      check(id+'/reflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      const file=id.replaceAll('/','-')+'.png';await preview.screenshot({path:join(out,file),animations:'disabled'});report.captures.push(file);
     }
    }
   }
   await panel.locator('.studio-text-button').click();await symbol.uncheck();
   check(key+'/logo-removed',await preview.locator('[data-studio-logo]').count()===0&&await preview.locator('[data-dental-symbol]').count()===0);
   await page.locator('#studio-logo').setInputFiles({name:'sf01-test.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')});
   check(key+'/reject-svg',await panel.locator('[role=alert]').isVisible()&&await preview.locator('[data-studio-logo]').count()===0);
   for(const [field,fr,ar] of [['fr','W'.repeat(33),''],['ar','','ن'.repeat(33)]]){
    await frInput.fill(fr);await arInput.fill(ar);
    for(const [i,view] of views.entries()){
     await page.locator('.studio-views button').nth(i).click();const id=`${key}/overlong-${field}/${view}`;
     check(id+'/warning',await page.locator('.studio-preview [role=alert]').isVisible());check(id+'/original',await frInput.inputValue()===fr&&await arInput.inputValue()===ar);
     check(id+'/adaptation',await preview.locator('[data-studio-name="adapt"]').count()>=1&&await preview.locator('[data-studio-name="line"]').count()===0);
     check(id+'/gate',await page.locator('.studio-gate button').isDisabled());
     const file=id.replaceAll('/','-')+'.png';await preview.screenshot({path:join(out,file),animations:'disabled'});report.captures.push(file);
    }
   }
   check(key+'/page-errors',!errors.length,errors);check(key+'/external',!external.length,external);
  }catch(e){report.errors.push({key,message:String(e)});}finally{await page.close();}
 }
}finally{await browser.close();writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks.length,passed:report.checks.filter(x=>x.pass).length,failed:report.checks.filter(x=>!x.pass),errors:report.errors,captures:report.captures.length}));}
assert.equal(report.errors.length,0);assert.equal(report.checks.filter(x=>!x.pass).length,0);assert.equal(new Set(report.captures).size,report.captures.length);assert.equal(report.captures.length,4*(3*8*3+2*3));
