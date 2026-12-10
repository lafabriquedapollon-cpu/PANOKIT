/** TEST_ONLY actual CatalogueAdminLab, real workspace React and CSS, loopback only. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,webkit} from 'playwright';
const folder=dirname(fileURLToPath(import.meta.url)),root=resolve(folder,'..');
const api=createRequire(resolve(root,'apps/api/package.json'));
const esbuild=createRequire(api.resolve('tsx/package.json'))('esbuild');
const out=process.env.A03_EVIDENCE,engine=process.env.E2E_BROWSER;
assert(out);assert(engine==='chromium'||engine==='webkit');
mkdirSync(out,{recursive:true});
const axe=readFileSync(resolve(folder,'node_modules/axe-core/axe.min.js'),'utf8');
const bundle=await esbuild.build({entryPoints:[resolve(folder,'lot2-a03-client.tsx')],bundle:true,platform:'browser',jsx:'automatic',target:'es2022',outfile:resolve(folder,'lot2-a03-client.js'),write:false,nodePaths:[resolve(root,'apps/web/node_modules')],define:{'process.env.NODE_ENV':'"production"'}});
const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')),css=bundle.outputFiles.find(f=>f.path.endsWith('.css'));assert(js&&css);
const html='<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PANOKIT Catalogue LAB</title><link rel="stylesheet" href="/bundle.css"><div id="root"></div><script defer src="/bundle.js"></script></html>';
const server=createServer((req,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'");if(req.method!=='GET'){res.writeHead(405);res.end();return;}if(['/','/no-fixture','/empty','/invalid'].includes(req.url??'')){res.setHeader('content-type','text/html; charset=utf-8');res.end(html);}else if(req.url==='/bundle.js'){res.setHeader('content-type','text/javascript');res.end(js.contents);}else if(req.url==='/bundle.css'){res.setHeader('content-type','text/css');res.end(css.contents);}else{res.writeHead(404);res.end();}});
await new Promise<void>(ok=>server.listen(0,'127.0.0.1',ok));const address=server.address();assert(address&&typeof address!=='string');const origin='http://127.0.0.1:'+address.port;
const report:any[]=[],failures:any[]=[];let browser;
try{
 browser=await (engine==='webkit'?webkit:chromium).launch({headless:true});
 for(const lang of ['fr','ar'])for(const width of [320,390,1440]){
  const ctx=await browser.newContext({viewport:{width,height:width<760?844:1000},hasTouch:width<760,isMobile:width<760,deviceScaleFactor:1,reducedMotion:'reduce'});
  const p=await ctx.newPage(),errors:string[]=[],external:string[]=[],scans:any[]=[];
  p.on('pageerror',e=>errors.push(e.message));await ctx.route('**/*',r=>{if(new URL(r.request().url()).origin!==origin){external.push(r.request().url());return r.abort();}return r.continue();});
  const tap=async(l:any)=>{await l.scrollIntoViewIfNeeded();if(width<760)await l.tap();else await l.click();};
  const tab=async(i:number)=>tap(p.locator('.cat-tabs button').nth(i));
  const view=async(k:string)=>tap(p.getByTestId('view-'+k));
  const tree=async()=>{if(width<760&&await p.getByTestId('tree-toggle').getAttribute('aria-expanded')!=='true')await tap(p.getByTestId('tree-toggle'));};
  const formSubmit=async(f:any)=>tap(f.locator('button[type=submit]').last());
  const status=async()=>p.locator('.discovery-lab [role=status]').waitFor();
  const open=async(path='/')=>{assert.equal((await p.goto(origin+path))?.status(),200);await p.locator('.catrows button').filter({hasText:'test-ac01-r1'}).waitFor();assert.match(await p.locator('#root').getAttribute('data-react-version')??'',/^19\./);if(lang==='ar')await tap(p.locator('.adm-lang:visible button').filter({hasText:'AR'}).first());await tab(0);};
  const layout=async()=>{assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.equal(await p.locator('.catlab').getAttribute('dir'),lang==='ar'?'rtl':'ltr');assert.equal(await p.locator('html').getAttribute('lang'),lang);assert(await p.evaluate(()=>[...document.querySelectorAll('.discovery-lab input,.discovery-lab textarea,.discovery-lab select')].every((e:any)=>e.labels?.length||e.hasAttribute('aria-label'))));};
  const shot=async(k:string)=>{await layout();await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:resolve(out,engine+'-'+lang+'-'+width+'-'+k+'.png'),fullPage:true,animations:'disabled'});const a=await p.evaluate(async()=>{const r=await (window as any).axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {violations:r.violations.map((v:any)=>({id:v.id,impact:v.impact,nodes:v.nodes.map((n:any)=>({target:n.target,summary:n.failureSummary}))})),incomplete:r.incomplete.map((v:any)=>({id:v.id,nodes:v.nodes.map((n:any)=>({target:n.target,summary:n.failureSummary}))}))};});scans.push({view:k,...a});};
  try{
   await open();await p.getByTestId('discovery-lab').waitFor();const version=await p.locator('#root').getAttribute('data-react-version');await p.evaluate(axe);
   assert.equal(await p.getByTestId('format-test-b').getAttribute('aria-pressed'),'true');
   await shot('structure');await view('models');await shot('models');await view('activities');await shot('activities');await view('options');await shot('options');
   await view('models');let form=p.getByTestId('row-form');assert.notEqual(await form.locator('[name=id]').getAttribute('readonly'),null);
   await form.locator('[name=descriptionFr]').fill('TEST_ONLY description');await formSubmit(form);await p.locator('.discovery-lab [role=alert]').waitFor();
   await form.locator('[name=descriptionFr]').fill('');await form.locator('[name=nameFr]').fill('TEST_ONLY renommé');await form.locator('[name=nameAr]').fill('تعديل تجريبي');await formSubmit(form);await status();await view('structure');assert((await p.locator('.d-identity').innerText()).includes(lang==='fr'?'TEST_ONLY renommé':'تعديل تجريبي'));
   await tap(p.getByTestId('reset-session'));await tree();await tap(p.getByTestId('create-families'));form=p.getByTestId('row-form');await form.locator('[name=id]').fill('test-family');await form.locator('[name=nameFr]').fill('TEST_ONLY famille');await form.locator('[name=nameAr]').fill('فئة تجريبية');await formSubmit(form);await status();await tree();assert.equal(await p.getByTestId('select-test-family').count(),1);
   await tap(p.getByTestId('create-subcategories'));form=p.getByTestId('row-form');await form.locator('[name=id]').fill('test-subcategory');await form.locator('[name=parent]').selectOption('test-family');await form.locator('[name=nameFr]').fill('TEST_ONLY sous-catégorie');await form.locator('[name=nameAr]').fill('فئة فرعية تجريبية');await formSubmit(form);await status();await tree();await tap(p.getByTestId('create-models'));form=p.getByTestId('row-form');await form.locator('[name=id]').fill('test-model');await form.locator('[name=parent]').selectOption('test-subcategory');await form.locator('[name=nameFr]').fill('TEST_ONLY modèle');await form.locator('[name=nameAr]').fill('نموذج تجريبي');await formSubmit(form);await status();await view('structure');assert((await p.locator('.d-identity').innerText()).includes('test-model'));
   await tap(p.getByTestId('reset-session'));await tap(p.getByTestId('create-format'));form=p.getByTestId('format-form');await form.locator('[name=id]').fill('test-ui-format');await form.locator('[name=nameFr]').fill('TEST_ONLY format UI');await form.locator('[name=nameAr]').fill('مقاس تجريبي');await formSubmit(form);await status();assert.equal(await p.getByTestId('format-test-ui-format').getAttribute('aria-pressed'),'true');await tap(p.getByTestId('edit-format'));form=p.getByTestId('format-form');await form.locator('[name=state]').selectOption('archived');await formSubmit(form);await status();
   await tap(p.getByTestId('reset-session'));await view('options');let compat=p.locator('.d-inline').last();await compat.locator('select').selectOption('unavailable');await formSubmit(compat);await status();assert.equal(await p.getByTestId('resolved-option').innerText(),lang==='fr'?'Indisponible':'غير متاح');compat=p.locator('.d-inline').last();await compat.locator('select').selectOption('inherit');await formSubmit(compat);await status();assert.equal(await p.getByTestId('resolved-option').innerText(),lang==='fr'?'Facultatif':'اختياري');
   // A04-R4: actual Options LAB, not a separate mock. Keep all historical A03 checks.
   const life=p.getByTestId('option-lifecycle');const optionFr=life.locator('input[name=nameFr]');const originalName=await optionFr.inputValue();
   await optionFr.fill('TEST_ONLY unsaved');await tap(life.getByTestId('archive-option'));assert.equal(await life.getByTestId('archive-cancel').evaluate(e=>document.activeElement===e),true);
   await life.getByTestId('archive-cancel').press('Escape');assert.equal(await life.getByTestId('archive-confirmation').count(),0);assert.equal(await life.getByTestId('archive-option').evaluate(e=>document.activeElement===e),true);assert.equal(await optionFr.inputValue(),'TEST_ONLY unsaved');
   await tap(life.getByTestId('archive-option'));await tap(life.getByTestId('archive-cancel'));assert.equal(await life.getByTestId('archive-confirmation').count(),0);
   await tap(life.getByTestId('archive-option'));await shot('archive-confirm');await tap(life.getByTestId('archive-confirm'));await status();assert.equal(await life.getByTestId('archived-notice').isVisible(),true);assert.equal(await life.getByTestId('archived-notice').evaluate(e=>document.activeElement===e),true);assert.equal(await optionFr.inputValue(),originalName);assert.notEqual(await optionFr.getAttribute('readonly'),null);assert.equal(await life.locator('button[type=submit]').count(),0);assert.equal(await life.getByTestId('archive-option').count(),0);assert.equal(await p.getByTestId('resolved-option').innerText(),lang==='fr'?'Facultatif':'اختياري');await shot('archive-option');
   await tree();await tap(p.getByTestId('option-test-included'));await tap(life.getByTestId('archive-option'));await tap(life.getByTestId('archive-confirm'));await status();assert.equal(await p.getByTestId('resolved-option').innerText(),lang==='fr'?'Inclus':'مشمول');assert.equal(await p.locator('.d-section').getByTestId('archive-blocked').isVisible(),true);
   await view('structure');assert.equal(await p.locator('.d-sheet').getByTestId('archive-blocked').isVisible(),true);await view('options');
   compat=p.locator('.d-inline').first();await compat.locator('select').selectOption('unavailable');await formSubmit(compat);await status();assert.equal(await p.locator('.d-section').getByTestId('archive-blocked').count(),0);assert.equal(await life.getByTestId('archived-notice').isVisible(),true);
   await tap(p.getByTestId('reset-session'));await view('options');assert.equal(await life.getByTestId('archive-option').isVisible(),true);assert.equal(await p.getByTestId('resolved-option').innerText(),lang==='fr'?'Facultatif':'اختياري');
   const key=p.getByTestId('view-structure');await key.focus();await key.press('Enter');assert.equal(await key.getAttribute('aria-current'),'page');await layout();
   await tab(1);assert.equal(await p.getByTestId('discovery-lab').count(),0);await tap(p.locator('.catrows button').filter({hasText:'test-ac01-r1'}));await p.locator('.ac01-block').waitFor();await tab(3);assert.match(await p.locator('.catcontent').innerText(),lang==='fr'?/non raccordée/:/غير مرتبط/);await tab(0);assert.equal(await p.getByTestId('format-test-b').getAttribute('aria-pressed'),'true');
   await open('/no-fixture');await p.locator('.cat-product').waitFor();assert.equal(await p.getByTestId('discovery-lab').count(),0);
   await open('/invalid');await p.locator('.discovery-lab [role=alert]').waitFor();assert.equal(await p.locator('.d-sheet').count(),0);
   await open('/empty');await p.locator('.d-sheet').waitFor();assert.equal(await p.locator('.d-sheet').count(),1);await layout();
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.equal(scans.length,6);
   const violations=scans.flatMap(x=>x.violations);const incomplete=scans.flatMap(x=>x.incomplete);
   report.push({engine,lang,width,react:version,status:violations.length||incomplete.length?'AXE_REVIEW':'PASS',scans,errors,external});
   if(violations.length||incomplete.length)failures.push({lang,width,reason:'axe',violations:violations.length,incomplete:incomplete.length});
  }catch(e){failures.push({lang,width,reason:String(e)});report.push({engine,lang,width,status:'FAIL',scans,errors,external});await p.screenshot({path:resolve(out,engine+'-'+lang+'-'+width+'-failure.png'),fullPage:true}).catch(()=>{});}
  finally{await ctx.close();}
 }
}finally{if(browser)await browser.close();await new Promise<void>(ok=>server.close(()=>ok()));writeFileSync(resolve(out,engine+'-report.json'),JSON.stringify({report,failures},null,2)+'\n');}
assert.equal(report.length,6);assert.deepEqual(failures,[]);
console.log('A03_REACT19',report.length,'AXE_SCANS',report.reduce((n,r)=>n+r.scans.length,0));