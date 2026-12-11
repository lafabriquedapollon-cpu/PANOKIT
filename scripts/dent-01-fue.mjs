// Real application acceptance, not a separate demo. Run against the built Next.js Studio.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { chromium } from '/tmp/panokit-playwright/node_modules/playwright/index.mjs';
const origin='http://127.0.0.1:3000',out=process.env.DENT_EVIDENCE;
assert.ok(out);mkdirSync(out,{recursive:true});
const report={head:process.env.GITHUB_SHA,checks:[],errors:[],captures:[]};
const check=(id,pass,details)=>report.checks.push({id,pass:!!pass,details});
const models=['DENT-D01-v1','DENT-D02-v1','DENT-D03-v1','DENT-D04-v1'];
const layouts=['marble-editorial','royal-monumental','black-triptych','medical-asymmetric'];
const sceneHashes=['ae3f071f344a1b9704ae1c2850c71c29bedca28d1fb7c66c9151b632c8b8a689','79fdfb5c65608842e1469b96167cd2f0f24016700208fddc06f16e48ef3a436e','7ca1a54381a8668644a3461fdcc76531bef497a90cd6fa75d821a93ac55ae01b','ab723953aa8bc93a16ab2f94c64d764645d6b49f5510cc34a33be85656690f15'];
const sceneFiles=models.map((_,i)=>`/visuals/studio/dent-d0${i+1}-scene.webp`);
for(const [i,scene] of sceneFiles.entries()){
 const response=await fetch(origin+scene);
 const bytes=Buffer.from(await response.arrayBuffer());
 check(`scene-asset/${i+1}/integrity`,response.ok&&response.headers.get('content-type')?.includes('image/webp')&&createHash('sha256').update(bytes).digest('hex')===sceneHashes[i]);
}
const browser=await chromium.launch({headless:true});
const fr='Dr NOUR TEST',ar='الدكتور نور';
try{
 for(const lang of ['fr','ar'])for(const width of [320,390,1440]){
  const key=`${lang}-${width}`,page=await browser.newPage({viewport:{width,height:width===1440?1000:844},hasTouch:width<500,isMobile:width<500});
  const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('data:'))external.push(r.url());});
  try{
   const response=await page.goto(`${origin}/studio?lang=${lang}`,{waitUntil:'networkidle'});
   check(`${key}/http`,response?.ok());check(`${key}/locale`,await page.locator('main').getAttribute('dir')===(lang==='ar'?'rtl':'ltr'));
   check(`${key}/generic-unchanged`,await page.locator('.studio-template').count()===4);
   await page.locator('#studio-name').fill('GENERIC TEST');
   await page.locator('.studio-dental-switch button').nth(1).click();
   check(`${key}/choices`,await page.locator('[data-dental-choice]').count()===4);
   check(`${key}/no-generic-controls`,await page.locator('.studio-template,.studio-palette,#studio-info-panel,#studio-colors-panel,#studio-price-review').count()===0);
   await page.locator('#studio-dental-fr').fill(fr);await page.locator('#studio-dental-ar').fill(ar);
   for(const model of models){
    await page.locator(`[data-dental-choice="${model}"]`).click();
    const preview=page.locator('.studio-main-sign-scroll svg');
    const scene=sceneFiles[models.indexOf(model)];
    check(`${key}/${model}/scene-decodes`,await page.evaluate(async src=>{try{const image=new Image();image.src=src;await image.decode();return image.naturalWidth===1000&&image.naturalHeight===517;}catch{return false;}},scene));
    for(const [index,mode] of ['plat','jour','nuit'].entries()){
     await page.locator('.studio-views button').nth(index).click();
     const k=`${key}/${model}/${mode}`;
     check(`${k}/identity`,await preview.getAttribute('data-dental-model')===model&&await preview.getAttribute('data-dental-view')===mode);
     const sceneLayer=preview.locator('[data-dental-scene]');
     check(`${k}/scene-mode`,mode==='plat'?await sceneLayer.count()===0:await sceneLayer.count()===1&&await sceneLayer.getAttribute('href')===scene);
     check(`${k}/distinct-composition`,await preview.locator('[data-dental-layout]').count()===1&&await preview.locator('[data-dental-layout]').getAttribute('data-dental-layout')===layouts[models.indexOf(model)]);
     const geometry=await preview.locator('[data-studio-name="line"],[data-studio-secondary="title"]').evaluateAll(nodes=>nodes.map(n=>{const b=n.getBBox();return {x:b.x,y:b.y,w:b.width,h:b.height,text:n.textContent}}));
     check(`${k}/names`,geometry.some(n=>n.text===fr)&&geometry.some(n=>n.text===ar),geometry);
     const placement=await preview.locator('[data-dental-symbol]').evaluate(node=>{
       const face=node.closest('[data-studio-content]'),box=node.getBBox(),matrix=face.getCTM().inverse().multiply(node.getCTM());
       const center=new DOMPoint(box.x+box.width/2,box.y+box.height/2).matrixTransform(matrix);
       return {x:center.x,y:center.y};
     });
     const fn=geometry.find(n=>n.text===fr),an=geometry.find(n=>n.text===ar),ft=geometry.find(n=>n.text==='CHIRURGIEN-DENTISTE'),at=geometry.find(n=>n.text==='طبيب الأسنان');
     const cx=n=>n.x+n.w/2,cy=n=>n.y+n.h/2;
     const expectedLayout=fn&&an&&ft&&at&&(model===models[2]
       ?cx(fn)<placement.x&&cx(ft)<placement.x&&cx(an)>placement.x&&cx(at)>placement.x&&placement.x>450&&placement.x<550
       :model===models[3]?placement.x<200&&cx(fn)>250&&cx(an)>650&&cy(at)>cy(ft)&&cy(an)>cy(fn)
       :placement.x>800&&cx(fn)<cx(an)&&cy(ft)<cy(fn)&&cy(ft)<cy(at));
     check(`${k}/layout-geometry`,expectedLayout,{placement,geometry});
     check(`${k}/bounds`,geometry.every(b=>b.x>=2&&b.y>=2&&b.x+b.w<=998&&b.y+b.h<=248),geometry);
     check(`${k}/no-text-collision`,geometry.every((a,i)=>geometry.slice(i+1).every(b=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)<=1||Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)<=1)),geometry);
     check(`${k}/unique-ids`,await page.evaluate(()=>{const ids=[...document.querySelectorAll('.studio-dental-sign [id]')].map(e=>e.id);return ids.length===new Set(ids).size;}));
     check(`${k}/gate`,await page.locator('.studio-gate button').isDisabled()&&await page.locator('[data-dental-hold]').isVisible());
     check(`${k}/reflow`,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
     const file=`${key}-${model}-${mode}.png`;await page.evaluate(()=>document.fonts.ready);await preview.screenshot({path:join(out,file),animations:'disabled'});report.captures.push(file);
    }
    // Extra matched-identity evidence for direct comparison with the owner-approved mockup.
    // The historical longer fixture and all 744 checks above remain unchanged.
    if(lang==='fr'&&width===1440){
     await page.locator('#studio-dental-fr').fill('DR NOUR');
     for(const [index,mode] of ['plat','jour','nuit'].entries()){
      await page.locator('.studio-views button').nth(index).click();
      const k=`reference-${model}-${mode}`;
      const geometry=await preview.locator('[data-studio-name="line"],[data-studio-secondary="title"]').evaluateAll(nodes=>nodes.map(n=>{const b=n.getBBox();return {x:b.x,y:b.y,w:b.width,h:b.height,text:n.textContent}}));
      check(`${k}/names`,geometry.some(n=>n.text==='DR NOUR')&&geometry.some(n=>n.text===ar),geometry);
      check(`${k}/bounds`,geometry.every(b=>b.x>=2&&b.y>=2&&b.x+b.w<=998&&b.y+b.h<=248),geometry);
      check(`${k}/no-text-collision`,geometry.every((a,i)=>geometry.slice(i+1).every(b=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)<=1||Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)<=1)),geometry);
      const file=`${k}.png`;await page.evaluate(()=>document.fonts.ready);await preview.screenshot({path:join(out,file),animations:'disabled'});report.captures.push(file);
     }
     await page.locator('#studio-dental-fr').fill(fr);
    }
   }
   await page.locator('#studio-dental-ar').fill('');await page.locator('.studio-views button').nth(0).click();
   check(`${key}/single-language`,await page.locator('.studio-main-sign-scroll [data-studio-name="line"]').count()===1);
   await page.locator('#studio-dental-fr').fill('W'.repeat(33));check(`${key}/long-warning`,await page.locator('.studio-preview [role=alert]').isVisible());check(`${key}/long-preserved`,await page.locator('#studio-dental-fr').inputValue()==='W'.repeat(33));
   await page.locator('#studio-dental-fr').fill(fr);await page.locator('#studio-dental-ar').fill(ar);
   await page.locator('.studio-language button').nth(lang==='fr'?1:0).click();check(`${key}/locale-retains-names`,await page.locator('#studio-dental-fr').inputValue()===fr&&await page.locator('#studio-dental-ar').inputValue()===ar);
   await page.locator('.studio-dental-symbol input').uncheck();check(`${key}/symbol-off`,await page.locator('.studio-main-sign-scroll [data-dental-symbol]').count()===0);
   await page.locator('#studio-logo-panel summary').click();
   const png=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=64;c.height=64;const x=c.getContext('2d');x.fillStyle='#164583';x.fillRect(0,0,64,64);return c.toDataURL('image/png').split(',')[1];}),'base64');
   await page.locator('#studio-logo').setInputFiles({name:'test-only.png',mimeType:'image/png',buffer:png});await page.locator('.studio-main-sign-scroll [data-studio-logo]').waitFor({state:'attached'});
   check(`${key}/logo`,await page.locator('.studio-main-sign-scroll [data-studio-logo]').count()===1);
   await page.locator('.studio-text-button').click();await page.locator('#studio-logo').setInputFiles({name:'test-only.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')});
   check(`${key}/reject-svg`,await page.locator('#studio-logo-panel [role=alert]').isVisible()&&await page.locator('.studio-main-sign-scroll [data-studio-logo]').count()===0);
   await page.locator('.studio-dental-switch button').nth(0).click();check(`${key}/return-generic`,await page.locator('#studio-name').inputValue()==='GENERIC TEST'&&await page.locator('.studio-template').count()===4);
   await page.locator('.studio-dental-switch button').nth(1).click();check(`${key}/return-dental`,await page.locator('#studio-dental-fr').inputValue()===fr&&await page.locator('#studio-dental-ar').inputValue()===ar);
   check(`${key}/page-errors`,!errors.length,errors);check(`${key}/external`,!external.length,external);
   const full=`${key}-studio.png`;await page.screenshot({path:join(out,full),fullPage:true,animations:'disabled'});report.captures.push(full);
  }catch(e){report.errors.push({key,message:String(e)});}finally{await page.close();}
 }
}finally{await browser.close();writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks.length,passed:report.checks.filter(c=>c.pass).length,failed:report.checks.filter(c=>!c.pass),errors:report.errors,captures:report.captures.length}));}
assert.equal(report.errors.length,0);assert.equal(report.checks.filter(c=>!c.pass).length,0);assert.equal(report.captures.length,90);
