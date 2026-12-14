// Acceptance of BOU-01 in the existing built Studio, synthetic identities only.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from '/tmp/panokit-playwright/node_modules/playwright/index.mjs';
const origin='http://127.0.0.1:3000',out=process.env.BOU_EVIDENCE;
assert.ok(out);mkdirSync(out,{recursive:true});
const report={head:process.env.GITHUB_SHA,checks:[],errors:[],captures:[],accepted:0,adapted:0};
const check=(id,pass,details)=>report.checks.push({id,pass:!!pass,details});
const asset=await fetch(origin+'/visuals/studio/bou-common-scene.webp');
check('scene/integrity',asset.ok&&asset.headers.get('content-type')?.includes('image/webp')&&createHash('sha256').update(Buffer.from(await asset.arrayBuffer())).digest('hex')==='9d61ca42303df9d8c5ace7858d98ccf77188c3f688a33d497b4458d5cb5879d9');
const hdPath='/visuals/studio/bou-catalogue-hd.webp';
const hdAsset=await fetch(origin+hdPath);
check('catalogue-hd/integrity',hdAsset.ok&&hdAsset.headers.get('content-type')?.includes('image/webp')&&createHash('sha256').update(Buffer.from(await hdAsset.arrayBuffer())).digest('hex')==='8cb7217c171bb6d6e51dcfe052d6f3fbcedf823be42a4807df82b18c09d7d7bf');
const identities=[['empty','',''],['A','A',''],['AM','AM',''],['WWWW','WWWW',''],['medium','Le Fournil',''],['long32','W'.repeat(32),''],['ar','','مخبزة النور'],['both','NOUR','نور'],['over33','W'.repeat(33),''],['ar33','','ن'.repeat(33)]];
const views=['catalogue','plat','jour','nuit'];
const browser=await chromium.launch({headless:true});
try{
 for(const lang of ['fr','ar'])for(const width of [390,1440]){
  const key=lang+'-'+width,page=await browser.newPage({viewport:{width,height:width===1440?1000:844},hasTouch:width<500,isMobile:width<500});
  const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('data:'))external.push(r.url());});
  try{
   const response=await page.goto(origin+'/studio?lang='+lang,{waitUntil:'networkidle'});
   check(key+'/http',response?.ok());check(key+'/direction',await page.locator('main').getAttribute('dir')===(lang==='ar'?'rtl':'ltr'));
   await page.locator('.studio-dental-switch button').nth(3).click();
   check(key+'/catalogue-hd/decode',await page.evaluate(async path=>{const img=new Image();img.src=path;try{await img.decode();return img.naturalWidth===1574&&img.naturalHeight===971;}catch{return false;}},hdPath));
   const preview=page.locator('.studio-main-sign-scroll > svg'),frInput=page.locator('#studio-bakery-fr'),arInput=page.locator('#studio-bakery-ar'),symbol=page.locator('#studio-bakery-symbol'),mention=page.locator('#studio-bakery-mention'),panel=page.locator('#studio-logo-panel');
   check(key+'/one-model',await page.locator('[data-bakery-choice="BOU-01-v1"]').count()===1);
   check(key+'/locked-controls',await page.locator('.studio-palette,#studio-info-panel,#studio-colors-panel,#studio-price-review').count()===0);
   check(key+'/empty-required',await frInput.getAttribute('aria-required')==='true'&&await arInput.getAttribute('aria-required')==='true');
   await panel.locator('summary').click();
   const logos=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=96;c.height=48;const ctx=c.getContext('2d');ctx.fillStyle='#164583';ctx.fillRect(0,0,96,48);return {png:c.toDataURL('image/png').split(',')[1],jpeg:c.toDataURL('image/jpeg').split(',')[1]};});
   for(const mode of ['symbol','none','logo']){
    if(await preview.locator('[data-studio-logo]').count())await panel.locator('.studio-text-button').click();
    await symbol.setChecked(mode==='symbol');
    if(mode==='logo'){await page.locator('#studio-logo').setInputFiles({name:'sf04-test.png',mimeType:'image/png',buffer:Buffer.from(logos.png,'base64')});await preview.locator('[data-studio-logo]').waitFor({state:'attached'});}
    for(const m of ['both','bakery','pastry','none']){
     await mention.selectOption(m);
     for(const [name,fr,ar] of identities){
      await frInput.fill(fr);await arInput.fill(ar);
      let first;
      for(const [i,view] of views.entries()){
       const id=[key,mode,m,name,view].join('/');await page.locator('.studio-views button').nth(i).click();await page.evaluate(()=>document.fonts.ready);
       check(id+'/view',await preview.getAttribute('data-bakery-model')==='BOU-01-v1'&&await preview.getAttribute('data-bakery-view')===view);
       const state=await preview.evaluate(svg=>{const g=svg.querySelector('[data-studio-content]');const nodes=[...g.querySelectorAll('[data-studio-name],[data-studio-secondary]')];return {face:g.innerHTML,geometry:nodes.map(n=>{const b=n.getBBox(),r=n.getBoundingClientRect(),c=document.createElement('canvas').getContext('2d'),st=getComputedStyle(n);c.font=[st.fontStyle,st.fontWeight,st.fontSize,st.fontFamily].join(' ');const mt=c.measureText(n.textContent);return {x:b.x,y:b.y,w:b.width,h:b.height,ink:(mt.actualBoundingBoxAscent+mt.actualBoundingBoxDescent)*Math.min(r.height/Math.max(b.height,1),Math.abs(n.getScreenCTM().d)),text:n.textContent,kind:n.getAttribute('data-studio-name')??'title'};})};});
       if(i===0)first=state.face;check(id+'/same-master',state.face===first);
       const g=state.geometry,names=g.filter(n=>n.kind==='line').map(n=>n.text).sort(),adapt=g.some(n=>n.kind==='adapt'),empty=!fr&&!ar;
       if(adapt)report.adapted++;else if(!empty)report.accepted++;
       check(id+'/identity',adapt?names.length===0:empty?g.some(n=>n.kind==='placeholder'):JSON.stringify(names)===JSON.stringify([fr,ar].filter(Boolean).sort()),g);
       if(name==='over33'||name==='ar33')check(id+'/must-adapt',adapt);
       if(['A','AM','WWWW','medium','ar','both'].includes(name))check(id+'/ordinary-name',!adapt);
       check(id+'/warning',await page.locator('.studio-preview [role=alert]').count()===(adapt?1:0));
       check(id+'/bounds',g.length>0&&g.every(b=>b.w>0&&b.h>0&&b.x>=0&&b.y>=0&&b.x+b.w<=1200.5&&b.y+b.h<=300.5),g);
       check(id+'/no-collision',g.every((a,j)=>g.slice(j+1).every(b=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)<=1||Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)<=1)),g);
       if(!adapt&&!empty)check(id+'/readable',g.every(b=>b.ink>=(b.kind==='title'?9:12)),g);
       check(id+'/mention',g.filter(n=>n.kind==='title').length===(m==='none'?0:1));
       check(id+'/mark',await preview.locator('[data-bakery-symbol]').count()===(mode==='none'?0:1)&&await preview.locator('[data-studio-logo]').count()===(mode==='logo'?1:0));
       if(mode==='logo')check(id+'/logo-ratio',await preview.locator('[data-studio-logo]').getAttribute('preserveAspectRatio')==='xMidYMid meet'&&await symbol.isDisabled());
       check(id+'/scene',await preview.locator('[data-bakery-scene]').count()===(view==='plat'?0:1)&&await preview.locator('[data-bakery-scene="common"]').count()===(view==='jour'||view==='nuit'?1:0)&&await preview.locator('[data-bakery-scene="catalogue-hd-r8"]').count()===(view==='catalogue'?1:0)&&await preview.locator('[data-bakery-projection="three-quarter"] > g > [data-studio-content]').count()===(view==='catalogue'?1:0)&&await preview.locator('[data-studio-content]').count()===1);
       if(view==='catalogue')check(id+'/projection',await preview.evaluate(svg=>{const p=svg.querySelector('[data-bakery-projection="three-quarter"]'),scene=svg.querySelector('[data-bakery-scene="catalogue-hd-r8"]'),m=p?.transform.baseVal.consolidate()?.matrix;return !!m&&m.a===1&&Math.abs(m.b-.085)<1e-6&&m.c===0&&m.d===1&&m.e===275&&m.f===96&&!!scene&&scene.localName==='image'&&scene.getAttribute('href')==='/visuals/studio/bou-catalogue-hd.webp'&&scene.getAttribute('x')==='100'&&scene.getAttribute('y')==='45'&&scene.getAttribute('width')==='1574'&&scene.getAttribute('height')==='971'&&scene.getAttribute('preserveAspectRatio')==='none'&&scene.getAttribute('aria-hidden')==='true'&&scene.nextElementSibling===p&&scene.childElementCount===0&&!scene.closest('[data-studio-content]');}));
       check(id+'/original',await frInput.inputValue()===fr&&await arInput.inputValue()===ar);
       check(id+'/gate',await page.locator('.studio-gate button').isDisabled()&&await page.locator('[data-bakery-hold]').isVisible());
       check(id+'/reflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
       if(m==='both'&&['medium','both','over33'].includes(name)){const file=id.replaceAll('/','-')+'.png';await preview.screenshot({path:join(out,file),animations:'disabled'});report.captures.push(file);}
      }
     }
    }
   }
   await panel.locator('.studio-text-button').click();
   check(key+'/logo-removed',await preview.locator('[data-studio-logo]').count()===0);
   await page.locator('#studio-logo').setInputFiles({name:'test.jpg',mimeType:'image/jpeg',buffer:Buffer.from(logos.jpeg,'base64')});await preview.locator('[data-studio-logo]').waitFor({state:'attached'});check(key+'/jpeg',await preview.locator('[data-studio-logo]').count()===1);
   await panel.locator('.studio-text-button').click();
   for(const [name,mime,buffer] of [['bad.svg','image/svg+xml',Buffer.from('<svg/>')],['bad.png','image/png',Buffer.from('bad')],['big.png','image/png',Buffer.alloc(2097153)]]){
    await page.locator('#studio-logo').setInputFiles({name,mimeType:mime,buffer});await panel.locator('[role=alert]').waitFor({state:'visible'});check(key+'/reject/'+name,await preview.locator('[data-studio-logo]').count()===0);
   }
   await frInput.fill('NOUR TEST');await arInput.fill('نور');
   await page.locator('.studio-dental-switch button').nth(1).click();check(key+'/dental',await page.locator('[data-dental-choice]').count()===4&&await page.locator('.studio-views button').count()===3);
   await page.locator('.studio-dental-switch button').nth(2).click();check(key+'/medical',await page.locator('[data-medical-choice]').count()===4&&await page.locator('.studio-views button').count()===3);
   await page.locator('.studio-dental-switch button').nth(0).click();check(key+'/generic',await page.locator('.studio-template').count()===4);
   await page.locator('.studio-dental-switch button').nth(3).click();check(key+'/preserved',await frInput.inputValue()==='NOUR TEST'&&await arInput.inputValue()==='نور');
   check(key+'/page-errors',!errors.length,errors);check(key+'/external',!external.length,external);
  }catch(e){report.errors.push({key,message:String(e)});}finally{await page.close();}
 }
}finally{await browser.close();writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks.length,passed:report.checks.filter(x=>x.pass).length,failed:report.checks.filter(x=>!x.pass).slice(0,15),errors:report.errors,captures:report.captures.length,accepted:report.accepted,adapted:report.adapted}));}
assert.equal(report.errors.length,0);assert.equal(report.checks.filter(x=>!x.pass).length,0);assert.equal(new Set(report.captures).size,report.captures.length);assert.equal(report.captures.length,4*3*3*4);
