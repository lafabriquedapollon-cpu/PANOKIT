// Execute only against the real, built Studio on loopback. No deployment or customer data.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from '/tmp/panokit-playwright/node_modules/playwright/index.mjs';
const origin='http://127.0.0.1:3000',out=process.env.BOU03_EVIDENCE;
assert.ok(out);mkdirSync(out,{recursive:true});
const report={head:process.env.GITHUB_SHA,checks:[],errors:[],captures:[]};
const check=(id,pass,details)=>report.checks.push({id,pass:!!pass,details});
const browser=await chromium.launch({headless:true});
try{
 for(const lang of ['fr','ar'])for(const width of [390,1440]){
  const key=`${lang}-${width}`,page=await browser.newPage({viewport:{width,height:width===390?844:1000},isMobile:width===390,hasTouch:width===390});
  const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('data:'))external.push(r.url());});
  try{
   const res=await page.goto(`${origin}/studio?lang=${lang}`,{waitUntil:'networkidle'});check(key+'/http',res?.ok());
   await page.locator('.studio-dental-switch button').nth(3).click();
   check(key+'/library',JSON.stringify(await page.locator('[data-bakery-choice]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-bakery-choice'))))===JSON.stringify(['BOU-01-v1','BOU-02-v1','BOU-03-v1']));
   await page.locator('[data-bakery-choice="BOU-03-v1"]').click();
   const preview=page.locator('.studio-main-sign-scroll > svg'),fr=page.locator('#studio-bakery-fr'),ar=page.locator('#studio-bakery-ar'),symbol=page.locator('#studio-bakery-symbol'),mention=page.locator('#studio-bakery-mention'),panel=page.locator('#studio-logo-panel');
   const measured=()=>page.locator('.studio-main-sign-scroll[data-patisserie-measured="true"]').waitFor();
   await measured();check(key+'/rtl',await page.locator('main').getAttribute('dir')===(lang==='ar'?'rtl':'ltr'));
   await panel.locator('summary').click();
   const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=96;c.height=48;const ctx=c.getContext('2d');ctx.fillStyle='#741C30';ctx.fillRect(0,0,96,48);return c.toDataURL('image/png').split(',')[1];});
   const fixtures=[['fr','NOUR',''],['ar','','نور'],['bilingual','NOUR','نور'],['long','W'.repeat(33),''],['ar-long','','ن'.repeat(33)],['wide','W'.repeat(32),''],['empty','','']];
   for(const mark of ['symbol','none','logo']){
    if(await preview.locator('[data-studio-logo]').count())await panel.locator('.studio-text-button').click();
    await symbol.setChecked(mark==='symbol');
    if(mark==='logo'){await page.locator('#studio-logo').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});await preview.locator('[data-studio-logo]').waitFor({state:'attached'});}
    for(const m of ['both','bakery','pastry','none']){
     await mention.selectOption(m);
     for(const [id,f,a] of fixtures){
      await fr.fill(f);await ar.fill(a);await measured();let master;
      for(const [i,view] of ['catalogue','plat','jour','nuit'].entries()){
       const k=[key,mark,m,id,view].join('/');await page.locator('.studio-views button').nth(i).click();await page.evaluate(()=>document.fonts.ready);await measured();
       const state=await preview.evaluate(svg=>{const g=svg.querySelector('[data-studio-content]'),nodes=[...g.querySelectorAll('[data-studio-name],[data-studio-secondary]')];return {face:g.innerHTML,model:svg.dataset.bakeryModel,view:svg.dataset.bakeryView,geometry:nodes.map(n=>{const c=document.createElement('canvas').getContext('2d'),s=getComputedStyle(n);c.font=`${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;c.direction=n.getAttribute('direction');c.textAlign='center';const m=c.measureText(n.textContent),x=Number(n.getAttribute('x')),y=Number(n.getAttribute('y')),matrix=n.getScreenCTM(),projected=svg.dataset.bakeryView!=='plat',scale=projected?svg.getBoundingClientRect().width/1200*(0.6904761904761905/(1+0.0002455357142857143*1200)):Math.abs(matrix.d);return {text:n.textContent,kind:n.getAttribute('data-studio-name')??'title',l:x-m.actualBoundingBoxLeft,r:x+m.actualBoundingBoxRight,t:y-m.actualBoundingBoxAscent,b:y+m.actualBoundingBoxDescent,ink:(m.actualBoundingBoxAscent+m.actualBoundingBoxDescent)*scale};})};});
       if(i===0)master=state.face;
       check(k+'/model-view',state.model==='BOU-03-v1'&&state.view===view);check(k+'/same-master',master===state.face);
       if(view!=='plat'){const bounds=await preview.evaluate(svg=>{const r=svg.getBoundingClientRect(),f=svg.querySelector('[data-bakery-projection] div')?.getBoundingClientRect(),s=r.width/1200;return !!f&&Math.abs(f.x-r.x-243*s)<1&&Math.abs(f.y-r.y-46*s)<1&&Math.abs(f.width-821*s)<1&&Math.abs(f.height-369*s)<1;});check(k+'/perspective-corners',bounds);}
       const g=state.geometry,adapt=g.some(n=>n.kind==='adapt'),empty=!f&&!a;
       check(k+'/identity',adapt?!g.some(n=>n.kind==='line'):empty?g.some(n=>n.kind==='placeholder'):JSON.stringify(g.filter(n=>n.kind==='line').map(n=>n.text).sort())===JSON.stringify([f,a].filter(Boolean).sort()));
       if(['long','ar-long','wide'].includes(id))check(k+'/adapt-required',adapt);
       if(['fr','ar','bilingual'].includes(id))check(k+'/ordinary',!adapt,g);
       check(k+'/warning',await page.locator('.studio-preview [role=alert]').count()===(adapt?1:0));
       check(k+'/mention',g.filter(n=>n.kind==='title').length===(m==='none'?0:1));
       check(k+'/mark',await preview.locator('[data-bakery-symbol]').count()===(mark==='none'?0:1)&&await preview.locator('[data-studio-logo]').count()===(mark==='logo'?1:0));
       if(mark==='logo')check(k+'/ratio',await preview.locator('[data-studio-logo]').getAttribute('preserveAspectRatio')==='xMidYMid meet'&&await symbol.isDisabled());
       if(!adapt&&!empty){check(k+'/ink-bounds',g.every(n=>n.l>=0&&n.r<=1200&&n.t>=0&&n.b<=420),g);check(k+'/no-ink-collision',g.every((a,j)=>g.slice(j+1).every(b=>Math.min(a.r,b.r)-Math.max(a.l,b.l)<=1||Math.min(a.b,b.b)-Math.max(a.t,b.t)<=1)),g);check(k+'/readable',g.every(n=>n.ink>=(n.kind==='title'?9:12)),g);}
       check(k+'/original',await fr.inputValue()===f&&await ar.inputValue()===a);check(k+'/gate',await page.locator('.studio-gate button').isDisabled()&&await page.locator('[data-bakery-hold]').isVisible()&&await page.locator('#studio-price-review').count()===0);check(k+'/reflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
       if(mark==='symbol'&&m==='both'&&['fr','ar','bilingual','long'].includes(id)){const file=k.replaceAll('/','-')+'.png';await preview.screenshot({path:join(out,file),animations:'disabled'});report.captures.push(file);}
      }
     }
    }
   }
   await panel.locator('.studio-text-button').click();
   for(const [name,mime,buffer] of [['bad.svg','image/svg+xml',Buffer.from('<svg/>')],['bad.png','image/png',Buffer.from('bad')],['big.png','image/png',Buffer.alloc(2097153)]]){await page.locator('#studio-logo').setInputFiles({name,mimeType:mime,buffer});await panel.locator('[role=alert]').waitFor();check(key+'/reject/'+name,await preview.locator('[data-studio-logo]').count()===0);}
   await fr.fill('NOUR');await ar.fill('نور');await measured();
   await page.locator('[data-bakery-choice="BOU-01-v1"]').click();check(key+'/bou01',await preview.getAttribute('data-bakery-model')==='BOU-01-v1');
   await page.locator('[data-bakery-choice="BOU-02-v1"]').click();check(key+'/bou02',await preview.getAttribute('data-bakery-model')==='BOU-02-v1');
   await page.locator('[data-bakery-choice="BOU-03-v1"]').click();await measured();check(key+'/preserved',await fr.inputValue()==='NOUR'&&await ar.inputValue()==='نور');
   await page.locator('.studio-dental-switch button').nth(1).click();check(key+'/dent',await page.locator('[data-dental-choice]').count()===4);await page.locator('.studio-dental-switch button').nth(2).click();check(key+'/med',await page.locator('[data-medical-choice]').count()===4);
   check(key+'/page-errors',!errors.length,errors);check(key+'/external',!external.length,external);
  }catch(e){report.errors.push({key,message:String(e)});}finally{await page.close();}
 }
}finally{await browser.close();writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks.length,passed:report.checks.filter(x=>x.pass).length,failed:report.checks.filter(x=>!x.pass).slice(0,12),errors:report.errors,captures:report.captures.length}));}
assert.equal(report.errors.length,0);assert.equal(report.checks.filter(x=>!x.pass).length,0);
