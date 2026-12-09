/** DEV-04 candidate harness. Run only in an authorized isolated LAB checkout. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {mkdirSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,webkit} from 'playwright';
const folder=dirname(fileURLToPath(import.meta.url)),root=resolve(folder,'..');
const api=createRequire(resolve(root,'apps/api/package.json'));
const esbuild=createRequire(api.resolve('tsx/package.json'))('esbuild');
const out=process.env.AC01_EVIDENCE;if(!out)throw Error('Set AC01_EVIDENCE to a dedicated LAB evidence directory');
const engine=process.env.E2E_BROWSER;if(engine!=='chromium'&&engine!=='webkit')throw Error('Select chromium or webkit explicitly');
mkdirSync(out,{recursive:true});
const bundle=await esbuild.build({entryPoints:[resolve(folder,'ac01-fixture-client.tsx')],bundle:true,platform:'browser',jsx:'automatic',target:'es2022',outfile:resolve(folder,'ac01-fixture-client.js'),write:false,nodePaths:[resolve(root,'apps/web/node_modules')],define:{'process.env.NODE_ENV':'"production"'}});
const js=bundle.outputFiles.find((f:{path:string})=>f.path.endsWith('.js')),css=bundle.outputFiles.find((f:{path:string})=>f.path.endsWith('.css'));assert(js&&css);
const html='<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PANOKIT AC01 LAB</title><link rel="stylesheet" href="/bundle.css"><div id="root"></div><script defer src="/bundle.js"></script></html>';
const server=createServer((req,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'");if(req.method!=='GET'){res.writeHead(405);res.end();return;}if(req.url==='/'){res.setHeader('content-type','text/html; charset=utf-8');res.end(html);}else if(req.url==='/bundle.js'){res.setHeader('content-type','text/javascript');res.end(js.contents);}else if(req.url==='/bundle.css'){res.setHeader('content-type','text/css');res.end(css.contents);}else{res.writeHead(404);res.end();}});
await new Promise<void>(ok=>server.listen(0,'127.0.0.1',ok));const address=server.address();assert(address&&typeof address!=='string');const origin='http://127.0.0.1:'+address.port;
const report:{engine:string;lang:string;width:number;status:string}[]=[];let browser;
try{
 browser=await (engine==='webkit'?webkit:chromium).launch({headless:true});
 for(const lang of ['fr','ar'])for(const width of [1440,390]){
  const ctx=await browser.newContext({viewport:{width,height:width===390?844:1000},hasTouch:width===390,deviceScaleFactor:1,reducedMotion:'reduce'});
  const page=await ctx.newPage(),errors:string[]=[],external:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));await ctx.route('**/*',route=>{if(new URL(route.request().url()).origin!==origin){external.push(route.request().url());return route.abort();}return route.continue();});
  const step=async(locator:ReturnType<typeof page.locator>)=>{await locator.scrollIntoViewIfNeeded();if(width===390)await locator.tap();else{await locator.focus();await locator.press('Enter');}};
  const capture=async(name:string)=>{assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.equal(await page.locator('.catlab').getAttribute('dir'),lang==='ar'?'rtl':'ltr');assert.equal(await page.locator('body').innerText().then(t=>t.includes('a'.repeat(64))),false);await page.screenshot({path:resolve(out,`${engine}-${lang}-${width}-${name}.png`),fullPage:true,animations:'disabled'});};
  try{
   assert.equal((await page.goto(origin+'/'))?.status(),200);if(lang==='ar'){await step(page.locator('.adm-lang:visible button').filter({hasText:'AR'}).first());}
   await step(page.locator('.catrows button').filter({hasText:'test-ac01-r1'}));await page.locator('.ac01-block').waitFor();
   assert.match(await page.locator('.ac01-block').innerText(),lang==='fr'?/Revue nécessaire/:/المراجعة مطلوبة/);assert.equal(await page.locator('.cat-summary .cat-state').innerText(),lang==='fr'?'Brouillon':'مسودة');await capture('summary');
   await step(page.locator('.cat-sheet-section > button').nth(3));await page.locator('.ac01-evidence').waitFor();assert.equal(await page.locator('.ac01-evidence article').count(),8);assert.match(await page.locator('[data-ac01-kind="bom"]').innerText(),lang==='fr'?/Pièce obligatoire manquante/:/وثيقة إلزامية ناقصة/);assert.match(await page.locator('[data-ac01-kind="electrical"]').innerText(),lang==='fr'?/Non applicable/:/غير منطبق/);await capture('evidence');
   await step(page.locator('.cat-tabs button').nth(5));await page.locator('.ac01-change').first().waitFor();assert.equal(await page.locator('.ac01-change').count(),3);assert.match(await page.locator('.ac01-block').innerText(),lang==='fr'?/aucun report automatique/:/لا نقل تلقائي/);await capture('history');
   await step(page.locator('.cat-tabs button').nth(4));assert.equal(await page.locator('.review-panel').count(),0);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);report.push({engine,lang,width,status:'PASS'});
  }finally{await ctx.close();}
 }
 assert.equal(report.length,4);
}finally{if(browser)await browser.close();await new Promise<void>(ok=>server.close(()=>ok()));writeFileSync(resolve(out,`ac01-${engine}-report.json`),JSON.stringify(report,null,2)+'\n');}
