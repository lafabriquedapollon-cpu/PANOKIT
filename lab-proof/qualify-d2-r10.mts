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
await esbuild.build({entryPoints:[resolve(folder,'integrated-client.tsx')],bundle:true,platform:'browser',jsx:'automatic',target:'es2022',outfile:resolve(folder,'integrated-client.js'),nodePaths:[resolve(root,'apps/web/node_modules')],define:{'process.env.NODE_ENV':'"production"'}});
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
 if(u.pathname==='/'+a){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/integrated-client.css"><div id="root"></div><script defer src="/integrated-client.js"></script>');return;}
 if(['/integrated-client.js','/integrated-client.css'].includes(u.pathname)){res.setHeader('Content-Type',u.pathname.endsWith('.js')?'text/javascript':'text/css');res.end(readFileSync(resolve(folder,u.pathname.slice(1))));return;}
 const p=u.searchParams,g=(k:string)=>p.get(k)??'',page={limit:Number(g('limit')),cursor:g('cursor')||null},id=g('id'),c=lab.cred(a);
 if(u.pathname==='/data/draft')send(lab.draftOpen(a,id));else if(u.pathname==='/data/review')send(lab.open(a,id));else if(u.pathname==='/data/list')send(lab.model.adminList(c,{...page,query:g('query'),state:g('state')||null}));else if(u.pathname==='/data/detail')send(lab.model.adminDetail(c,id,g('section')));else if(u.pathname==='/data/history')send(lab.model.adminHistory(c,id,page));else{res.writeHead(404);res.end();}
});
await new Promise<void>(ok=>server.listen(0,'127.0.0.1',ok));const a=server.address();assert(a&&typeof a!=='string');host='127.0.0.1:'+a.port;origins.set(actor,'http://'+host);servers.push(server);}
const output=resolve(folder,'captures-d2-r10');mkdirSync(output,{recursive:true});let browser;const checks:string[]=[],errors:string[]=[];
const id='test-integrated-01';
try{
 browser=await engine.launch({headless:true});
 const page=async(actor:Actor,width=390)=>{const p=await browser!.newPage({viewport:{width,height:900}});p.on('pageerror',e=>errors.push(e.message));const origin=origins.get(actor)!;await p.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());await p.goto(origin+'/'+actor);await p.getByText('test-review-01',{exact:true}).waitFor();return p;};
 const capture=async(p:Awaited<ReturnType<typeof page>>,name:string)=>{await p.screenshot({path:resolve(output,name+'.png'),fullPage:true});};
 const choose=async(p:Awaited<ReturnType<typeof page>>)=>{await p.getByRole('button',{name:new RegExp(id)}).click();await p.locator('.catcontext').waitFor();};
 const loadReview=async(p:Awaited<ReturnType<typeof page>>)=>{await p.locator('.cat-tabs button').nth(4).click();await p.locator('.review-panel > div > button').click();};
 const act=async(p:Awaited<ReturnType<typeof page>>,name:string,reason?:string)=>{await p.getByRole('radio',{name,exact:true}).check();if(reason!==undefined)await p.locator('.review-panel input:not([type])').fill(reason);await p.locator('.review-panel input[type=checkbox]').check();await p.locator('.review-panel fieldset > button').click();};
 let p=await page('editor',1440);
 await p.getByRole('button',{name:'Créer un brouillon LAB'}).click();await p.locator('.draft-open input').fill(id);await p.locator('.draft-open button').click();await p.locator('.draft-form').waitFor();
 while(await p.locator('.draft-form details:not([open]) > summary').count())await p.locator('.draft-form details:not([open]) > summary').first().click();
 // LOT2-C3: real editor import, preview, explicit replacement and no premature write.
 const beforeImport=lab.draftOpen('editor',id);assert(beforeImport.ok);
 const importFile=p.locator('[data-draft-import]'),widthField=p.locator('[data-field="legacy.widthMm"]');
 const evidenceChecks=p.locator('.draft-form details').last().locator('input[type=checkbox]');
 await widthField.fill('111');await evidenceChecks.first().check();
 await p.locator('.draft-form > label input').check();
 const putImport=async(payload:unknown)=>importFile.setInputFiles({name:'test-only.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});
 await putImport({formatId:id,fields:{},rows:[],evidence:['dimensions']});
 await p.getByRole('alert').filter({hasText:'Import refusé'}).waitFor();
 assert.equal(await widthField.inputValue(),'111');assert(await evidenceChecks.first().isChecked());
 assert.deepEqual(lab.draftOpen('editor',id),beforeImport);
 await putImport({formatId:id,fields:{'legacy.widthMm':'99','legacy.labelAr':'اختبار'},rows:[]});
 await p.locator('[data-draft-import-preview]').waitFor();
 assert.equal(await widthField.inputValue(),'111');assert(await evidenceChecks.first().isChecked());
 assert(await p.locator('.draft-actions button').last().isDisabled());
 await p.getByRole('button',{name:'Annuler l’import',exact:true}).click();
 assert.equal(await widthField.inputValue(),'111');assert(await evidenceChecks.first().isChecked());
 await putImport({formatId:id,fields:{'legacy.widthMm':'99','legacy.labelAr':'اختبار'},rows:[]});
 await p.getByRole('button',{name:'Appliquer l’import',exact:true}).click();
 assert.equal(await widthField.inputValue(),'99');assert.equal(await p.locator('[data-field="legacy.labelAr"]').inputValue(),'اختبار');
 assert(!(await evidenceChecks.first().isChecked()));
 assert(!(await p.locator('.draft-form > label input').isChecked()));
 assert.equal(await p.locator('[data-draft-omission="legacy.labelAr"]').count(),0);
 assert.equal(await p.locator('[data-draft-omission="legacy.depthMm"]').count(),1);
 assert.deepEqual(lab.draftOpen('editor',id),beforeImport);
 await widthField.fill('-1');await p.getByText('Corrigez la saisie avant de consulter les omissions.',{exact:true}).waitFor();await widthField.fill('99');
 const {legacy,manufacturer,details}=lab.complete;
 for(const [g,v] of Object.entries({legacy,manufacturer,...details}))if(g!=='bom')for(const [k,x] of Object.entries(v))if(k!=='evidence')await p.locator('[data-field="'+g+'.'+k+'"]').fill(String(x));
 await p.getByRole('button',{name:'Ajouter un composant'}).click();
 for(const [k,v] of Object.entries(details.bom[0]))await p.locator('[data-field="bom.'+k+'"]').fill(String(v));
 for(const cb of await p.locator('.draft-form details').last().locator('input[type=checkbox]').all())await cb.check();
 assert(await p.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true}))));
 await capture(p,'01-draft');checks.push('dirty-beforeunload');
 await p.locator('.draft-form > label input').check();await p.locator('.draft-actions button').last().click();await p.getByText('Révision enregistrée en mémoire',{exact:true}).waitFor();assert(await p.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))));
 const reopenedImport=lab.draftOpen('editor',id);assert(reopenedImport.ok);assert.equal(reopenedImport.value.revision,1);assert.equal(await widthField.inputValue(),String(legacy.widthMm));assert.equal(reopenedImport.value.draft.fields['legacy.widthMm'],String(legacy.widthMm));
 // LOT2-C: reverting a field does not create a dirty draft; discarding restores
 // the verified revision, clears pending import/confirmation and never writes.
 await widthField.fill('');await widthField.fill(String(legacy.widthMm));
 assert(await p.locator('.draft-actions button').first().isDisabled());
 assert(await p.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))));
 await widthField.fill(String(Number(legacy.widthMm)+1));
 await p.locator('.draft-form > label input').check();
 await putImport({formatId:id,fields:{'legacy.widthMm':'99'},rows:[]});
 await p.locator('[data-draft-import-preview]').waitFor();
 await p.getByRole('button',{name:'Abandonner les modifications',exact:true}).click();
 assert.equal(await widthField.inputValue(),String(legacy.widthMm));
 assert.equal(await p.locator('[data-draft-import-preview]').count(),0);
 assert(!(await p.locator('.draft-form > label input').isChecked()));
 assert(await p.locator('.draft-actions button').first().isDisabled());
 assert(await p.locator('.draft-actions button').last().isDisabled());
 assert(await p.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))));
 assert.deepEqual(lab.draftOpen('editor',id),reopenedImport);
 await p.getByRole('button',{name:'Fermer',exact:true}).click();await choose(p);await loadReview(p);await act(p,'Soumettre');await p.getByText(/Décision enregistrée en mémoire/).waitFor();checks.push('create-submit');await p.close();
 p=await page('approver');await choose(p);await loadReview(p);await act(p,'Approuver');await p.getByRole('alert').filter({hasText:'Justificatifs non vérifiés'}).waitFor();await capture(p,'02-unverified');checks.push('unverified');await p.locator('.review-panel > div > button').click();await act(p,'Rejeter','TEST_ONLY reject');await p.getByText(/Décision enregistrée en mémoire/).waitFor();checks.push('reject');await p.close();
 p=await page('editor');await choose(p);await p.getByRole('button',{name:'Modifier le brouillon LAB'}).click();await p.locator('.draft-open button').click();await p.locator('[data-field="legacy.widthMm"]').fill('120');await p.locator('.draft-form > label input').check();await p.locator('.draft-actions button').last().click();await p.getByText('Révision enregistrée en mémoire',{exact:true}).waitFor();await p.getByRole('button',{name:'Fermer',exact:true}).click();await p.locator('.cat-tabs button').nth(1).click();await choose(p);await p.locator('.cat-tabs button').nth(5).click();await p.locator('.catrows article').first().waitFor();assert.equal(await p.locator('.catrows article').count(),4);await capture(p,'03-history');checks.push('revision-history');await p.close();
 p=await page('reader');await choose(p);assert.equal(await p.getByRole('button',{name:'Modifier le brouillon LAB'}).count(),0);await loadReview(p);await p.getByText('Aucune action autorisée pour cette révision').waitFor();checks.push('reader-no-writes');await p.close();
 for(const lang of ['fr','ar'])for(const width of [320,390,640]){p=await page('editor',width);if(lang==='ar')await p.getByRole('button',{name:'AR',exact:true}).filter({visible:true}).click();await choose(p);await p.locator('.cat-tabs button').nth(4).click();await p.locator('.review-panel > div > button').focus();await p.keyboard.press('Enter');await p.getByRole('radio').waitFor();const loadButton=p.locator('.review-panel > div > button');await p.waitForFunction(()=>document.querySelector('.review-panel > div > button')?.getAttribute('aria-disabled')!=='true');assert(await loadButton.evaluate(e=>document.activeElement===e),'focus lost after asynchronous action load');await p.keyboard.press(engine===webkit?'Alt+Tab':'Tab');assert.equal(await p.evaluate(()=>document.activeElement?.getAttribute('type')),'radio');await p.keyboard.press('Space');await p.keyboard.press(engine===webkit?'Alt+Tab':'Tab');assert.equal(await p.evaluate(()=>document.activeElement?.getAttribute('type')),'checkbox');await p.keyboard.press('Space');const decision=p.locator('.review-panel fieldset > button');assert(await decision.isEnabled());await p.keyboard.press(engine===webkit?'Alt+Tab':'Tab');assert(await decision.evaluate(el=>el===document.activeElement));await decision.evaluate(el=>el.scrollIntoView({block:'center'}));const visible=await decision.evaluate(el=>{const r=el.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el;});assert(visible);const dim=await p.evaluate(()=>({w:innerWidth,s:document.documentElement.scrollWidth}));assert(dim.s<=dim.w+1);assert(await decision.evaluate(el=>el.getBoundingClientRect().height>=48));assert(await p.locator('.review-panel .draft-check').evaluateAll(els=>els.every(e=>e.getBoundingClientRect().height>=48)));await capture(p,lang+'-'+width+'-keyboard');checks.push(width===320?lang+'-keyboard-reflow':lang+'-'+width+'-keyboard-reflow');await p.close();}
 // Reuse the same model and independent browser sessions; stale commands must never overwrite.
 p=await page('editor');await choose(p);await p.getByRole('button',{name:'Modifier le brouillon LAB'}).click();await p.locator('.draft-open button').click();await p.locator('.draft-form').waitFor();await p.locator('[data-field="legacy.widthMm"]').fill('130');
 let current=lab.draftOpen('editor',id);assert(current.ok);
 assert(lab.draftSave('editor',{formatId:id,expectedSequence:current.value.sequence,commandId:'TEST_D2_CONCURRENT_DRAFT',draft:current.value.draft}).ok);
 await p.locator('.draft-form > label input').check();await p.locator('.draft-actions button').last().click();await p.getByRole('alert').filter({hasText:'Conflit de révision'}).waitFor();assert.equal(await p.locator('.draft-form').count(),0);checks.push('unified-draft-conflict');await p.close();
 p=await page('editor');await choose(p);await p.getByRole('button',{name:'Modifier le brouillon LAB'}).click();await p.locator('.draft-open button').click();await p.locator('.draft-form').waitFor();await p.locator('[data-field="legacy.widthMm"]').fill('140');
 current=lab.draftOpen('editor',id);assert(current.ok);lab.revoked.add('editor');await p.locator('.draft-form > label input').check();await p.locator('.draft-actions button').last().click();await p.getByRole('alert').filter({hasText:'Accès refusé'}).waitFor();assert.equal(await p.locator('.draft-form').count(),0);lab.revoked.delete('editor');const after=lab.draftOpen('editor',id);assert(after.ok);assert.equal(after.value.sequence,current.value.sequence);checks.push('unified-draft-revocation');await p.close();
 p=await page('editor');await choose(p);await loadReview(p);await p.getByRole('radio').waitFor();
 const pending=lab.open('editor',id);assert(pending.ok);assert(lab.execute('editor',{formatId:id,expectedSequence:pending.value.summary.sequence,commandId:'TEST_D2_CONCURRENT_REVIEW',action:'submit'}).ok);
 await act(p,'Soumettre');await p.getByRole('alert').filter({hasText:'Révision modifiée'}).waitFor();assert.equal(await p.locator('.review-panel fieldset').count(),0);checks.push('unified-review-conflict');await p.close();
 p=await page('approver');await choose(p);await loadReview(p);await p.getByRole('radio',{name:'Approuver',exact:true}).waitFor();lab.revoked.add('approver');await act(p,'Approuver');await p.getByText('Accès refusé',{exact:true}).first().waitFor();assert.equal(await p.locator('.review-panel fieldset').count(),0);lab.revoked.delete('approver');const final=lab.open('reader',id);assert(final.ok);assert.equal(final.value.summary.state,'submitted');assert.equal(final.value.summary.orderable,false);checks.push('unified-review-revocation');await p.close();
 // Reflow and accessible names, with browser accessibility-tree snapshots.
 for(const lang of ['fr','ar'])for(const width of [320,390,640,768,1440]){
 p=await page('reader',width);if(lang==='ar')await p.getByRole('button',{name:'AR',exact:true}).filter({visible:true}).click();
 for(const i of [0,1,3,4,5]){await p.locator('.cat-tabs button').nth(i).click();const r=await p.evaluate(()=>({w:innerWidth,s:document.documentElement.scrollWidth,lang:document.querySelector('.catlab')?.getAttribute('lang'),dir:document.querySelector('.catlab')?.getAttribute('dir')}));assert(r.s<=r.w+1,JSON.stringify({lang,width,i,r}));assert.equal(r.lang,lang);assert.equal(r.dir,lang==='fr'?'ltr':'rtl');}
 await p.locator('.cat-tabs button').nth(1).click();await choose(p);await p.locator('.catsections button').nth(1).click();await p.locator('.cat-group dt').first().waitFor();
 const snap=await p.locator('.catlab').ariaSnapshot();assert(snap.includes('navigation'));assert(snap.includes('heading'));writeFileSync(resolve(output,lang+'-'+width+'-aria.txt'),snap);
 const unnamed=await p.locator('button:visible').evaluateAll(els=>els.filter(e=>!e.textContent?.trim()&&!e.getAttribute('aria-label')).length);assert.equal(unnamed,0);await capture(p,lang+'-'+width+'-technical');checks.push(lang+'-'+width+'-reflow-names');await p.close();
 }

 // R10: measure the actual text range, not merely the button box.
 const navMetrics:unknown[]=[];
 for(const lang of ['fr','ar'])for(const width of [320,360,390]){
  p=await page('reader',width);
  if(lang==='ar')await p.getByRole('button',{name:'AR',exact:true}).filter({visible:true}).click();
  const nav=p.locator('.adm-bottom');await nav.scrollIntoViewIfNeeded();
  const stats=await nav.evaluate(el=>{
   const buttons=[...el.querySelectorAll('button')].map(b=>{
    const r=b.getBoundingClientRect(),span=b.querySelector('span')!;
    const range=document.createRange();range.selectNodeContents(span);
    const t=range.getBoundingClientRect();
    return {label:span.textContent,disabled:b.disabled,current:b.getAttribute('aria-current'),x:r.x,y:r.y,w:r.width,h:r.height,tx:t.x,ty:t.y,tw:t.width,th:t.height};
   });
   return {width:innerWidth,position:getComputedStyle(el).position,display:getComputedStyle(el).display,buttons};
  });
  assert.equal(stats.buttons.length,5);
  assert.deepEqual(stats.buttons.map(b=>b.disabled),[true,true,false,true,true]);
  assert.equal(stats.buttons[2].current,'page');
  for(const b of stats.buttons){assert(b.w>=44&&b.h>=44);assert(b.x>=-1&&b.x+b.w<=width+1);assert(b.tx>=b.x-1&&b.tx+b.tw<=b.x+b.w+1&&b.ty>=b.y-1&&b.ty+b.th<=b.y+b.h+1,JSON.stringify(b));}
  for(let i=0;i<stats.buttons.length;i++)for(let j=i+1;j<stats.buttons.length;j++){
   const a=stats.buttons[i],b=stats.buttons[j];
   assert(a.tx+a.tw<=b.tx||b.tx+b.tw<=a.tx||a.ty+a.th<=b.ty||b.ty+b.th<=a.ty,JSON.stringify({a,b}));
  }
  if(width<=360){assert.equal(stats.position,'static');assert.equal(stats.display,'grid');assert.equal(new Set(stats.buttons.map(b=>b.y)).size,2);assert(stats.buttons.slice(0,3).every(b=>b.y===stats.buttons[0].y));assert(stats.buttons.slice(3).every(b=>b.y===stats.buttons[3].y));}
  else{assert.equal(stats.position,'fixed');}
  const active=nav.locator('button[aria-current=page]');await active.focus();assert(await active.evaluate(b=>document.activeElement===b));
  // Re-enter the active target using real keyboard navigation after the language pointer interaction.
  const backward=engine===webkit?'Alt+Shift+Tab':'Shift+Tab';
  const forward=engine===webkit?'Alt+Tab':'Tab';
  await p.keyboard.press(backward);
  assert(await active.evaluate(b=>document.activeElement!==b),'keyboard must leave navigation target');
  await p.keyboard.press(forward);
  assert(await active.evaluate(b=>document.activeElement===b),'keyboard must return to navigation target');
  const focus=await active.evaluate(b=>{
   const s=getComputedStyle(b),r=b.getBoundingClientRect();
   const outlineWidth=parseFloat(s.outlineWidth),outlineOffset=parseFloat(s.outlineOffset);
   const points=[[r.left+1.5,r.top+r.height/2],[r.right-1.5,r.top+r.height/2],[r.left+r.width/2,r.top+1.5],[r.left+r.width/2,r.bottom-1.5]];
   return {visible:b.matches(':focus-visible'),style:s.outlineStyle,color:s.outlineColor,outlineWidth,outlineOffset,edgeHits:points.map(([x,y])=>{const hit=document.elementFromPoint(x,y);return hit===b||b.contains(hit);})};
  });
  assert(focus.visible&&focus.style==='solid'&&focus.outlineWidth>=3,JSON.stringify(focus));
  if(width>360){assert(focus.outlineOffset+focus.outlineWidth<=0,JSON.stringify(focus));assert(focus.edgeHits.every(Boolean),JSON.stringify(focus));}
  console.log('NAV_FOCUS_PROOF',JSON.stringify({lang,width,...focus}));
  await p.screenshot({path:resolve(output,lang+'-'+width+'-nav.png')});
  await nav.screenshot({path:resolve(output,lang+'-'+width+'-nav-detail.png')});
  navMetrics.push({lang,...stats,focus});checks.push(lang+'-'+width+'-nav-labels-focus');
  await p.close();
 }
 writeFileSync(resolve(folder,'nav-r10-metrics.json'),JSON.stringify(navMetrics,null,2));
 assert.deepEqual(errors,[]);console.log('INTEGRATED_PASS',JSON.stringify({checks,errors}));
}finally{if(browser)await browser.close();for(const s of servers)await new Promise<void>(ok=>s.close(()=>ok()));writeFileSync(resolve(folder,'d2-r10-result.json'),JSON.stringify({checks,errors},null,2));}
