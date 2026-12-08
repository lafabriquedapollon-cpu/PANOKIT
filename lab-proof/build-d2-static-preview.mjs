/** Standalone synthetic D2 visual preview derived from public R5 sources. Not a security boundary. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {buildH02FaultBundle,faultPages,qualifyH02} from './qualify-h02-static.mjs';
import {createServer} from 'node:http';
import {mkdirSync,writeFileSync,readFileSync,unlinkSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const folder=dirname(fileURLToPath(import.meta.url)),root=resolve(folder,'..');
const source=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
assert.match(source,/^[0-9a-f]{40}$/);
if(process.env.GITHUB_SHA)assert.equal(source,process.env.GITHUB_SHA,'checkout SHA mismatch');
const api=createRequire(resolve(root,'apps/api/package.json'));
const esbuild=createRequire(api.resolve('tsx/package.json'))('esbuild');
const output=resolve(folder,'d2-preview-dist');
mkdirSync(output,{recursive:true});
const fixtureEntry=`
import {createRoot} from 'react-dom/client';
import {CatalogueAdminLab} from '../apps/web/src/lib/j03-admin/catalogue-lab';
import {makeIntegratedLab} from './integrated-lab.mts';
const actor=document.body.dataset.actor;
if(!['editor','reader','approver'].includes(actor))throw Error('invalid synthetic actor');
const lab=makeIntegratedLab(),credential=lab.cred(actor);
const port={list:async input=>lab.model.adminList(credential,input),detail:async(id,section)=>lab.model.adminDetail(credential,id,section),history:async(id,input)=>lab.model.adminHistory(credential,id,input)};
const reviewPort={open:async id=>lab.open(actor,id),execute:async input=>lab.execute(actor,input)};
const draftPort={open:async id=>lab.draftOpen(actor,id),save:async input=>lab.draftSave(actor,input)};
createRoot(document.getElementById('root')).render(<CatalogueAdminLab port={port} reviewPort={reviewPort} draftPort={actor==='editor'?draftPort:undefined}/>);
`;
const fixtureCrypto=`
import {sha256} from '@noble/hashes/sha256';
import {hmac} from '@noble/hashes/hmac';
import {bytesToHex,utf8ToBytes} from '@noble/hashes/utils';
const wrap=s=>({update(input,encoding='utf8'){if(encoding!=='utf8')throw Error('unsupported fixture encoding');s.update(typeof input==='string'?utf8ToBytes(input):input);return this},digest(encoding){if(encoding!=='hex')throw Error('unsupported fixture digest');return bytesToHex(s.digest())}});
export const createHash=algorithm=>{if(algorithm!=='sha256')throw Error('unsupported fixture hash');return wrap(sha256.create())};
export const createHmac=(algorithm,key)=>{if(algorithm!=='sha256')throw Error('unsupported fixture HMAC');return wrap(hmac.create(sha256,key))};
export const randomBytes=n=>globalThis.crypto.getRandomValues(new Uint8Array(n));
export const timingSafeEqual=(a,b)=>{if(a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a[i]^b[i];return x===0};
`;
const buffer=resolve(folder,'.d2-preview-buffer.ts');
writeFileSync(buffer,"export {Buffer} from 'buffer/';\n");
try{
 await esbuild.build({stdin:{contents:fixtureEntry,loader:'tsx',resolveDir:folder,sourcefile:'d2-preview-entry.tsx'},bundle:true,platform:'browser',jsx:'automatic',target:'es2022',outfile:resolve(output,'bundle.js'),nodePaths:[resolve(root,'apps/web/node_modules'),resolve(folder,'node_modules')],inject:[buffer],define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'synthetic-only-crypto',setup(b){b.onResolve({filter:/^node:crypto$/},()=>({path:'fixture-crypto',namespace:'d2-preview'}));b.onLoad({filter:/.*/,namespace:'d2-preview'},()=>({contents:fixtureCrypto,loader:'js',resolveDir:folder}));}}],legalComments:'none'});
}finally{unlinkSync(buffer)}
const html=actor=>'<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>PANOKIT D2 — LAB synthétique</title><link rel="stylesheet" href="/bundle.css"></head><body data-actor="'+actor+'"><div id="root"></div><script defer src="/bundle.js"></script></body></html>';
for(const actor of ['editor','reader','approver'])writeFileSync(resolve(output,actor+'.html'),html(actor));
writeFileSync(resolve(output,'index.html'),html('editor'));
const headers={'cache-control':'no-store','x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'"};
writeFileSync(resolve(output,'preview-manifest.json'),JSON.stringify({source,synthetic:true,storage:'memory-per-tab',network:'none',headers},null,2));
const routes=new Map([['/','index.html'],['/editor.html','editor.html'],['/reader.html','reader.html'],['/approver.html','approver.html'],['/bundle.js','bundle.js'],['/bundle.css','bundle.css']]);
const faultJs=await buildH02FaultBundle(esbuild,folder,root);
const faultRoutes=new Set(faultPages.map(x=>'/h02-'+x+'.html'));
const server=createServer((req,res)=>{for(const [k,v] of Object.entries(headers))res.setHeader(k,v);if(req.method!=='GET'){res.writeHead(405);res.end();return;}if(req.url==='/h02-fault.js'){res.setHeader('content-type','text/javascript');res.end(faultJs);return;}if(faultRoutes.has(req.url)){res.setHeader('content-type','text/html; charset=utf-8');res.end(html('editor').replace('/bundle.js','/h02-fault.js'));return;}const file=routes.get(req.url);if(!file){res.writeHead(404);res.end();return;}res.setHeader('content-type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(readFileSync(resolve(output,file)));});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const origin='http://127.0.0.1:'+server.address().port;
const {chromium,webkit}=await import('playwright');
const engine=process.env.E2E_BROWSER==='webkit'?webkit:chromium;
let browser;const results=[];
try{
 assert.equal((await fetch(origin+'/data/review',{method:'POST'})).status,405);
 assert.equal((await fetch(origin+'/data/list')).status,404);
 assert.equal((await fetch(origin+'/')).headers.get('content-security-policy'),headers['content-security-policy']);
 browser=await engine.launch({headless:true});
 for(const lang of ['fr','ar'])for(const width of [320,390]){
  const context=await browser.newContext({viewport:{width,height:780},isMobile:true,hasTouch:true});
  const p=await context.newPage();const errors=[],external=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{if(!r.request().url().startsWith(origin+'/')){external.push(r.request().url());return r.abort();}return r.continue();});
  await p.goto(origin+'/editor.html');
  await p.getByText('test-review-01',{exact:true}).waitFor();
  if(lang==='ar')await p.getByRole('button',{name:'AR',exact:true}).filter({visible:true}).tap();
  await p.getByRole('button',{name:/test-review-01/}).tap();
  await p.locator('.catcontext').waitFor();
  await p.locator('.cat-tabs button').nth(4).tap();
  await p.locator('.review-panel > div > button').tap();
  await p.getByRole('radio').first().waitFor();
  const dim=await p.evaluate(()=>({w:innerWidth,s:document.documentElement.scrollWidth,lang:document.querySelector('.catlab')?.getAttribute('lang'),dir:document.querySelector('.catlab')?.getAttribute('dir')}));
  assert(dim.s<=dim.w+1);assert.equal(dim.lang,lang);assert.equal(dim.dir,lang==='ar'?'rtl':'ltr');
  await p.screenshot({path:resolve(output,lang+'-'+width+'-visual.png'),fullPage:true});
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  results.push({lang,width,review:true,externalRequests:0,pageErrors:0});
  await context.close();
 }
 const p=await browser.newPage();await p.goto(origin+'/reader.html');await p.getByText('test-review-01',{exact:true}).waitFor();assert.equal(await p.getByRole('button',{name:'Créer un brouillon LAB'}).count(),0);await p.close();
 writeFileSync(resolve(output,'result-'+(process.env.E2E_BROWSER||'chromium')+'.json'),JSON.stringify({results,readerNoDraft:true,post405:true,data404:true},null,2));
 console.log('D2_STATIC_PREVIEW_PASS',JSON.stringify(results));
 await qualifyH02({browser,origin,output,engine:process.env.E2E_BROWSER||'chromium',source});
}finally{if(browser)await browser.close();await new Promise(ok=>server.close(ok));}
