import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFileSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,webkit} from 'playwright';
const engine=process.env.E2E_BROWSER==='webkit'?webkit:chromium;
import {makeIntegratedLab} from './integrated-lab.mts';
const folder=dirname(fileURLToPath(import.meta.url)),root=resolve(folder,'..');
const api=createRequire(resolve(root,'apps/api/package.json')),esbuild=createRequire(api.resolve('tsx/package.json'))('esbuild');
await esbuild.build({entryPoints:[resolve(folder,'integrated-client-a11y-fix.tsx')],bundle:true,platform:'browser',jsx:'automatic',target:'es2022',outfile:resolve(folder,'integrated-client-a11y-fix.js'),nodePaths:[resolve(root,'apps/web/node_modules')],define:{'process.env.NODE_ENV':'"production"'}});
const lab=makeIntegratedLab();type Actor='editor'|'approver'|'reader';
const servers:ReturnType<typeof createServer>[]=[];const origins=new Map<Actor,string>();
for(const actor of ['editor','approver','reader'] as const){let host='';const server=createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'");
 if(req.headers.host!==host||req.headers['sec-fetch-site']==='cross-site'){res.writeHead(403);res.end();return;}
 const u=new URL(req.url??'/','http://'+host),a=actor;
 const send=(v:unknown)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(v));};
 if(req.method==='POST'){
  if(!['/data/review','/data/draft'].includes(u.pathname)||u.search||req.headers.origin!=='http://'+host||req.headers['x-panokit-lab']!=='TEST_ONLY'||req.headers['content-type']!=='application/json'){res.writeHead(403);res.end();return;}
  let body='',size=0;try{for await(const chunk of req){size+=chunk.length;if(size>300000){res.writeHead(413);res.end();return;}body+=chunk.toString();}send(u.pathname==='/data/draft'?lab.draftSave(a,JSON.parse(body)):lab.execute(a,JSON.parse(body)));}catch{res.writeHead(400);res.end();}return;
 }
 if(req.method!=='GET'){res.writeHead(405);res.end();return;}
 if(u.pathname==='/'+a){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PANOKIT - Catalogue &amp; tarifs - LAB</title><link rel="stylesheet" href="/integrated-client-a11y-fix.css"></head><body><div id="root"></div><script defer src="/integrated-client-a11y-fix.js"></script></body></html>');return;}
 if(['/integrated-client-a11y-fix.js','/integrated-client-a11y-fix.css'].includes(u.pathname)){res.setHeader('Content-Type',u.pathname.endsWith('.js')?'text/javascript':'text/css');res.end(readFileSync(resolve(folder,u.pathname.slice(1))));return;}
 const p=u.searchParams,g=(k:string)=>p.get(k)??'',page={limit:Number(g('limit')),cursor:g('cursor')||null},id=g('id'),c=lab.cred(a);
 if(u.pathname==='/data/draft')send(lab.draftOpen(a,id));else if(u.pathname==='/data/review')send(lab.open(a,id));else if(u.pathname==='/data/list')send(lab.model.adminList(c,{...page,query:g('query'),state:g('state')||null}));else if(u.pathname==='/data/detail')send(lab.model.adminDetail(c,id,g('section')));else if(u.pathname==='/data/history')send(lab.model.adminHistory(c,id,page));else{res.writeHead(404);res.end();}
});
await new Promise<void>(ok=>server.listen(0,'127.0.0.1',ok));const a=server.address();assert(a&&typeof a!=='string');host='127.0.0.1:'+a.port;origins.set(actor,'http://'+host);servers.push(server);}

const axe=readFileSync(resolve(folder,'node_modules/axe-core/axe.min.js'),'utf8');
const output=resolve(folder,'captures-d2-r10-a11y-final');mkdirSync(output,{recursive:true});
const results:any[]=[],errors:string[]=[],violations:any[]=[];
let browser;
try{
 browser=await engine.launch({headless:true});
 for(const lang of ['fr','ar'])for(const width of [320,390]){
  const context=await browser.newContext({viewport:{width,height:780},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
  const origin=origins.get('editor')!;
  await p.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await p.goto(origin+'/editor');await p.getByText('test-review-01',{exact:true}).waitFor();
  if(lang==='ar')await p.getByRole('button',{name:'AR',exact:true}).filter({visible:true}).tap();
  assert.equal(await p.locator('.catlab').getAttribute('dir'),lang==='ar'?'rtl':'ltr');
  const touch=await p.evaluate(()=>({touch:navigator.maxTouchPoints,coarse:matchMedia('(pointer:coarse)').matches,width:innerWidth}));
  // WebKit Linux can report zero maxTouchPoints despite hasTouch and coarse pointer.
  // Do not fake navigator or accept the media query as proof of touch: require trusted touch events.
  assert(touch.coarse&&touch.width===width,JSON.stringify(touch));
  if(engine!==webkit)assert(touch.touch>0,JSON.stringify(touch));
  await p.evaluate(()=>{const w=window as any;w.__r10Touch={start:0,end:0};document.addEventListener('touchstart',e=>{if(e.isTrusted)w.__r10Touch.start++},{capture:true,passive:true});document.addEventListener('touchend',e=>{if(e.isTrusted)w.__r10Touch.end++},{capture:true,passive:true});});
  await p.locator('.cat-tabs button').nth(1).tap();
  await p.getByRole('button',{name:/test-review-01/}).tap();
  await p.locator('.catsections button').nth(1).tap();await p.locator('.cat-group dt').first().waitFor();
  await p.evaluate(axe);
  const scan=async(view:string)=>{
   const a=await p.evaluate(async()=>{const r=await (window as any).axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {violations:r.violations.map((v:any)=>({id:v.id,impact:v.impact,description:v.description,nodes:v.nodes.map((n:any)=>({target:n.target,summary:n.failureSummary}))})),incomplete:r.incomplete.map((v:any)=>({id:v.id,description:v.description,nodes:v.nodes.map((n:any)=>({target:n.target,html:n.html,summary:n.failureSummary,any:n.any,all:n.all,none:n.none}))})),passes:r.passes.map((v:any)=>v.id)};});
   violations.push(...a.violations.map((v:any)=>({lang,width,view,...v})));return a;
  };
  assert.equal(await p.locator('html').getAttribute('lang'),lang);
  assert((await p.title()).includes(lang==='ar'?'الكتالوج':'Catalogue'));
  const technical=await scan('technical');
  await p.locator('.cat-tabs button').nth(4).tap();
  await p.locator('.review-panel > div > button').tap();await p.getByRole('radio').waitFor();
  await p.getByRole('radio').first().tap();await p.locator('.review-panel input[type=checkbox]').tap();
  const action=p.locator('.review-panel fieldset>button');assert(await action.isEnabled());
  await action.evaluate(e=>e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
  const bounds=await action.evaluate(e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {w:r.width,h:r.height,top:r.top,bottom:r.bottom,viewport:innerHeight,hit:hit===e||!!hit&&e.contains(hit),hitTag:hit?.tagName,hitClass:hit?.className};});
  console.log('ACTION_HIT_PROOF',JSON.stringify({lang,width,bounds}));
  assert(bounds.w>=44&&bounds.h>=48&&bounds.top>=0&&bounds.bottom<=bounds.viewport&&bounds.hit,JSON.stringify(bounds));
  const trustedTouch=await p.evaluate(()=>(window as any).__r10Touch);
  assert(trustedTouch.start>0&&trustedTouch.end>0,JSON.stringify({touch,trustedTouch}));
  console.log('TOUCH_PROOF',JSON.stringify({lang,width,touch,trustedTouch}));
  const review=await scan('review');
  const brand=p.locator('.adm-mobilebrand .adm-brand');
  assert.equal(await brand.getAttribute('aria-label'),null);
  assert((await brand.ariaSnapshot()).includes('PANOKIT'));
  assert.equal(technical.incomplete.length,0,JSON.stringify(technical.incomplete));
  assert.equal(review.incomplete.length,0,JSON.stringify(review.incomplete));
  await p.screenshot({path:resolve(output,lang+'-'+width+'-review.png')});
  await p.getByRole('button',{name:lang==='ar'?'FR':'AR',exact:true}).filter({visible:true}).tap();
  await p.waitForFunction(expected=>document.documentElement.lang===expected,lang==='ar'?'fr':'ar');
  assert((await p.title()).includes(lang==='ar'?'Catalogue':'الكتالوج'));
  results.push({lang,width,touch,trustedTouch,bounds,technical,review});
  await context.close();
 }
 assert.deepEqual(errors,[]);
 assert.deepEqual(violations,[]);
 console.log('INTERACTION_PASS',results.length,'AXE_SCANS',results.length*2,'VIOLATIONS',JSON.stringify(violations.map(v=>({lang:v.lang,width:v.width,view:v.view,id:v.id,impact:v.impact,nodes:v.nodes.length}))));
}finally{if(browser)await browser.close();for(const s of servers)await new Promise<void>(ok=>s.close(()=>ok()));writeFileSync(resolve(folder,'r10-a11y-final-result.json'),JSON.stringify({results,errors,violations},null,2));}
