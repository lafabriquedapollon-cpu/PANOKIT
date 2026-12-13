// LIB-ALL-01: real built Studio; synthetic names and logo only.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from '/tmp/panokit-playwright/node_modules/playwright/index.mjs';
const out=process.env.LIB_EVIDENCE;
assert(out);mkdirSync(out,{recursive:true});
const origin='http://127.0.0.1:3000';
const report={head:process.env.GITHUB_SHA,checks:[],errors:[],captures:[]};
const check=(id,pass,details)=>report.checks.push({id,pass:!!pass,details});
const browser=await chromium.launch({headless:true});
const professions=['PHA','KIN','AVO','NOT','ARC','EXP','CON','AUT'];
const fr='AMINE TEST',ar='أمين اختبار';
const mediumFr='EXEMPLE ALPHA TEST',mediumAr='اسم تجريبي للاختبار';
const fieldValue=id=>id.endsWith('phone')?'0600000000':id.endsWith('email')?'test@example.invalid':id.endsWith('website')?'example.invalid':id.endsWith('detail2')?'DETAIL BIS':'MENTION TEST';
// Measure all visible text and uploaded raster in the actual sign coordinate system,
// including nested fallback-logo transforms; CSS heights are retained as diagnostics.
async function premiumGeometry(preview){
 return preview.evaluate(svg=>{
  const content=svg.querySelector('[data-studio-content="true"]');
  if(!content||!content.getCTM())throw Error('Missing Studio content geometry');
  const inverse=content.getCTM().inverse();
  return [...content.querySelectorAll('text,[data-studio-logo]')].map(n=>{
   const b=n.getBBox(),m=inverse.multiply(n.getCTM());
   const points=[[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(m));
   const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
   return {x:Math.min(...xs),y:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys),text:n.textContent,name:n.getAttribute('data-studio-name'),field:n.getAttribute('data-studio-secondary'),logo:n.hasAttribute('data-studio-logo'),cssHeight:n.getBoundingClientRect().height};
  });
 });
}
function assessPremium(k,g,withLogo){
 const names=g.filter(n=>n.name==='line');
 check(k+'/medium-full-names',names.some(n=>n.text.includes(mediumFr))&&names.some(n=>n.text.includes(mediumAr)),g);
 check(k+'/all-visible-bounds',g.length>0&&g.every(n=>n.x>=-1&&n.y>=-1&&n.x+n.w<=1201&&n.y+n.h<=361),g);
 check(k+'/all-visible-nonoverlap',g.every((a,i)=>g.slice(i+1).every(b=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)<=2||Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)<=2)),g);
 check(k+'/medium-name-height-floor',names.length>=2&&names.every(n=>n.h>=36),g);
 check(k+'/logo-count',g.filter(n=>n.logo).length===(withLogo?1:0));
 // R14: margin is a separate visual acceptance criterion, not merely absence of collision.
 // All coordinates below are transformed into the sign's 1200×360 content units.
 if(/\/LIB-(?:ARC-0[12]|EXP-02)\//.test(k)){
  const titles=g.filter(n=>n.field==='title');
  const logos=g.filter(n=>n.logo);
  const nameLeft=Math.min(...names.map(n=>n.x));
  const nameRight=Math.max(...names.map(n=>n.x+n.w));
  const titleLeft=Math.min(...titles.map(n=>n.x));
  check(k+'/R14-identity-outer-margin',names.length>=2&&nameLeft>=40,g);
  check(k+'/R14-identity-title-gap',titles.length>0&&titleLeft-nameRight>=20,g);
  if(withLogo)check(k+'/R14-identity-logo-gap',logos.length===1&&nameLeft-(logos[0].x+logos[0].w)>=40,g);
  if(k.includes('/LIB-ARC-02/')){
   // ARC-02 source frame inner left edge: x=9+strokeWidth/2=13.5.
   // The existing fallback composition applies translate(198,30) scale(5/6).
   const frameInnerLeft=withLogo?198+13.5*.833333:13.5;
   check(k+'/R14-identity-frame-gap',nameLeft-frameInnerLeft>=28,g);
  }
 }
}

try {
 for(const lang of ['fr','ar'])for(const width of [390,1440]){
  const key=lang+'-'+width;
  const page=await browser.newPage({viewport:{width,height:width===390?844:1000},hasTouch:width===390,isMobile:width===390});
  const errors=[],external=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('data:'))external.push(r.url());});
  try {
   const response=await page.goto(origin+'/studio?lang='+lang,{waitUntil:'networkidle'});
   check(key+'/http',response?.ok());
   check(key+'/locale',await page.locator('main').getAttribute('dir')===(lang==='ar'?'rtl':'ltr'));
   check(key+'/generic',await page.locator('.studio-template').count()===4);
   await page.locator('#studio-name').fill('GENERIC TEST');
   const select=page.locator('#studio-liberal-profession'),preview=page.locator('.studio-main-sign-scroll svg');
   check(key+'/professions',(await select.locator('option').all()).length===9);
   const logo=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=96;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,96,96);x.fillStyle='#ea580c';x.fillRect(16,16,64,64);return c.toDataURL('image/png').split(',')[1];}),'base64');
   for(const profession of professions){
    await select.selectOption(profession);
    check(key+'/'+profession+'/choices',await page.locator('[data-liberal-choice]').count()===4);
    await page.locator('#studio-dental-fr').fill(fr);await page.locator('#studio-dental-ar').fill(ar);
    if(profession==='AUT'){
     check(key+'/AUT/activity-required',await page.locator('#studio-liberal-activity-fr').getAttribute('aria-required')==='true');
     await page.locator('#studio-liberal-activity-fr').fill('ACTIVITE TEST');
     await page.locator('#studio-liberal-activity-ar').fill('نشاط تجريبي');
    }
    for(const i of ['01','02','03','04']){
     const model='LIB-'+profession+'-'+i,k=key+'/'+model;
     await page.locator('[data-liberal-choice="'+model+'"]').click();
     check(k+'/selected',await page.locator('[data-liberal-choice="'+model+'"]').getAttribute('aria-pressed')==='true');
     for(const [index,mode] of ['plat','jour','nuit'].entries()){
      await page.locator('.studio-views button').nth(index).click();
      await page.evaluate(()=>document.fonts.ready);
      if(model==='LIB-ARC-01'||model==='LIB-ARC-02'){
       const fonts=await preview.evaluate(async(svg,model)=>{
        const family=model==='LIB-ARC-01'?'PANOKIT Raleway':'PANOKIT Heebo';
        const latin=[...svg.querySelectorAll('text')].filter(n=>n.getAttribute('xml:lang')==='fr'&&(n.getAttribute('data-studio-name')==='line'||n.getAttribute('data-studio-secondary')==='title'));
        const results=[];
        for(const n of latin){const expected=model==='LIB-ARC-01'?300:n.getAttribute('data-studio-name')==='line'?700:400;const style=getComputedStyle(n);const faces=await document.fonts.load(expected+' 36px "'+family+'"',n.textContent);results.push({name:n.getAttribute('data-studio-name'),text:n.textContent,expected,weight:Number(style.fontWeight),family:style.fontFamily,loaded:faces.length>0&&faces.every(f=>f.status==='loaded'&&f.family.replace(/["']/g,'')===family)});}
        return {family,results};
       },model);
       check(k+'/'+mode+'/FONT-03-loaded',fonts.results.some(n=>n.name==='line')&&fonts.results.every(n=>n.loaded&&n.weight===n.expected&&n.family.includes(fonts.family)),fonts);
      }
      check(k+'/'+mode+'/identity',await preview.getAttribute('data-liberal-model')===model&&await preview.getAttribute('data-liberal-view')===mode);
      const geometry=await preview.locator('[data-studio-name="line"],[data-studio-secondary]').evaluateAll(ns=>ns.map(n=>{const b=n.getBBox();return {x:b.x,y:b.y,w:b.width,h:b.height,text:n.textContent,name:n.getAttribute('data-studio-name')};}));
      check(k+'/'+mode+'/names',geometry.some(b=>b.name==='line'&&b.text.includes(fr))&&geometry.some(b=>b.name==='line'&&b.text.includes(ar)),geometry);
      check(k+'/'+mode+'/bounds',geometry.length>0&&geometry.every(b=>b.x>=-1&&b.y>=-1&&b.x+b.w<=1201&&b.y+b.h<=361),geometry);
      check(k+'/'+mode+'/no-text-overlap',geometry.every((a,i)=>geometry.slice(i+1).every(b=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)<=2||Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)<=2)),geometry);
      check(k+'/'+mode+'/gate',await page.locator('.studio-gate button').isDisabled()&&await page.locator('[data-liberal-hold]').isVisible()&&await page.locator('#studio-price-review').count()===0);
      check(k+'/'+mode+'/reflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      check(k+'/'+mode+'/short-name-no-adaptation',await preview.locator('rect[stroke-dasharray="8 6"]').count()===0);
      check(k+'/'+mode+'/unique-ids',await page.evaluate(()=>{const ids=[...document.querySelectorAll('.studio-dental-sign [id]')].map(e=>e.id);return ids.length===new Set(ids).size;}));
      const name=key+'-'+model+'-'+mode+'.png';
      await preview.screenshot({path:join(out,name),animations:'disabled'});report.captures.push(name);
     }
     // R17: exercise the actual interactive Studio with short Latin identities in every view.
     if(model==='LIB-ARC-01'||model==='LIB-ARC-02'){
      await page.locator('#studio-dental-ar').fill('');
      for(const value of ['A','AM','NKA','WWWW','Été','gypq']){
       await page.locator('#studio-dental-fr').fill(value);
       for(const [index,mode] of ['plat','jour','nuit'].entries()){
        await page.locator('.studio-views button').nth(index).click();
        await page.evaluate(()=>document.fonts.ready);
        const g=await premiumGeometry(preview),names=g.filter(n=>n.name==='line'),titles=g.filter(n=>n.field==='title');
        const n=names[0],id=k+'/FONT-05/'+value+'/'+mode;
        check(id+'/full-identity',names.length===1&&n?.text===value,g);
        check(id+'/dominance',!!n&&titles.length>0&&titles.every(t=>n.h>t.h),g);
        check(id+'/bounds',g.every(b=>b.x>=-1&&b.y>=-1&&b.x+b.w<=1201&&b.y+b.h<=361),g);
        check(id+'/safe-column',!!n&&n.x>=42&&titles.length>0&&titles.every(t=>t.x-(n.x+n.w)>=20),g);
        check(id+'/nonoverlap',g.every((a,i)=>g.slice(i+1).every(b=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)<=2||Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)<=2)),g);
        check(id+'/gate',await page.locator('.studio-gate button').isDisabled()&&await preview.locator('rect[stroke-dasharray="8 6"]').count()===0);
        check(id+'/reflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        const capture=key+'-'+model+'-R17-'+value+'-'+mode+'.png';
        await preview.screenshot({path:join(out,capture),animations:'disabled'});report.captures.push(capture);
       }
      }
      await page.locator('#studio-dental-fr').fill(fr);await page.locator('#studio-dental-ar').fill(ar);
     }
     const optional=page.locator('details.studio-liberal-fields');
     if(await optional.count()){
      if(await optional.getAttribute('open')===null)await optional.locator('summary').click();
      const fields=optional.locator('input');
      for(let j=0;j<await fields.count();j++){
       const f=fields.nth(j),id=await f.getAttribute('id');
       const val=id.endsWith('phone')?'0600000000':id.endsWith('email')?'test@example.invalid':id.endsWith('website')?'example.invalid':'TEST';
       await f.fill(val);
       check(k+'/optional/'+id,(await preview.textContent()).includes(val));
       await f.fill('');
      }
      await optional.locator('summary').click();
     }
     // New gate: realistic medium-length identities and all optional fields at once.
     // Keep the previous short-name/three-view and single-field checks intact.
     await page.locator('.studio-views button').nth(0).click();
     await page.locator('#studio-dental-fr').fill(mediumFr);
     await page.locator('#studio-dental-ar').fill(mediumAr);
     if(profession==='AUT'){
      await page.locator('#studio-liberal-activity-fr').fill('CONSEIL ET SERVICES');
      await page.locator('#studio-liberal-activity-ar').fill('استشارات وخدمات');
     }
     const allFields=optional.locator('input');
     if(await optional.count()){
      if(await optional.getAttribute('open')===null)await optional.locator('summary').click();
      for(let j=0;j<await allFields.count();j++){
       const f=allFields.nth(j),id=await f.getAttribute('id');await f.fill(fieldValue(id));
      }
      const content=await preview.textContent();
      for(let j=0;j<await allFields.count();j++){
       const id=await allFields.nth(j).getAttribute('id');
       check(k+'/premium/all-fields/'+id,content.includes(fieldValue(id)));
      }
     }
     await page.evaluate(()=>document.fonts.ready);
     assessPremium(k+'/premium/no-logo',await premiumGeometry(preview),false);
     check(k+'/premium/no-logo/no-adaptation',await preview.locator('rect[stroke-dasharray="8 6"]').count()===0);
     const premiumName=key+'-'+model+'-premium-no-logo.png';
     await preview.screenshot({path:join(out,premiumName),animations:'disabled'});report.captures.push(premiumName);
     await page.locator('#studio-logo-panel summary').click();
     await page.locator('#studio-logo').setInputFiles({name:'test-only.png',mimeType:'image/png',buffer:logo});
     await preview.locator('[data-studio-logo]').waitFor({state:'attached'});
     check(k+'/raster-logo',(await preview.locator('[data-studio-logo]').getAttribute('href')).startsWith('data:image/png;'));
     await page.evaluate(()=>document.fonts.ready);
     assessPremium(k+'/premium/with-logo',await premiumGeometry(preview),true);
     check(k+'/premium/with-logo/no-adaptation',await preview.locator('rect[stroke-dasharray="8 6"]').count()===0);
     const logoName=key+'-'+model+'-premium-with-logo.png';
     await preview.screenshot({path:join(out,logoName),animations:'disabled'});report.captures.push(logoName);
     await page.locator('#studio-logo-panel .studio-text-button').click();
     check(k+'/remove-logo',await preview.locator('[data-studio-logo]').count()===0);
     if(i==='01'){
      await page.locator('#studio-logo').setInputFiles({name:'test.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')});
      check(k+'/reject-svg',await page.locator('#studio-logo-panel [role=alert]').isVisible());
     }
     await page.locator('#studio-logo-panel summary').click();
     if(await optional.count()){
      for(let j=0;j<await allFields.count();j++)await allFields.nth(j).fill('');
      if(await optional.getAttribute('open')!==null)await optional.locator('summary').click();
     }
     await page.locator('#studio-dental-fr').fill(fr);await page.locator('#studio-dental-ar').fill(ar);
     if(profession==='AUT'){
      await page.locator('#studio-liberal-activity-fr').fill('ACTIVITE TEST');
      await page.locator('#studio-liberal-activity-ar').fill('نشاط تجريبي');
     }
    }
    const full=key+'-'+profession+'-studio.png';await page.screenshot({path:join(out,full),fullPage:true,animations:'disabled'});report.captures.push(full);
   }
   await page.locator('#studio-dental-fr').fill('W'.repeat(33));
   check(key+'/long-name-preserved',await page.locator('#studio-dental-fr').inputValue()==='W'.repeat(33));
   check(key+'/long-warning',await page.locator('.studio-preview [role=alert]').isVisible());
   await page.locator('.studio-dental-switch button').nth(0).click();
   check(key+'/return-generic',await page.locator('#studio-name').inputValue()==='GENERIC TEST'&&await page.locator('.studio-template').count()===4);
   check(key+'/page-errors',!errors.length,errors);check(key+'/external',!external.length,external);
  }catch(e){report.errors.push({key,message:String(e)});}
  finally{await page.close();}
 }
}finally{await browser.close();writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({checks:report.checks.length,passed:report.checks.filter(x=>x.pass).length,failed:report.checks.filter(x=>!x.pass),errors:report.errors,captures:report.captures.length}));}
assert.equal(report.errors.length,0);assert.equal(report.checks.filter(x=>!x.pass).length,0);// Preserve the original 672 captures and require the full new R17 matrix.
const r17Captures=report.captures.filter(name=>name.includes('-R17-'));
assert.equal(r17Captures.length,2*6*3*2*2);
assert.equal(report.captures.length-r17Captures.length,672);
assert.equal(new Set(report.captures).size,report.captures.length);
assert.equal(report.captures.length,816);
