/** H02 regression proof. Fault assets exist in the loopback server only; never in preview-dist. */
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {writeFileSync} from 'node:fs';

export const faultPages=['catalogue-conflict','review-conflict','review-unavailable','draft-unavailable'];
export async function buildH02FaultBundle(esbuild,folder,root){
 const entry = 
 "import {createRoot} from 'react-dom/client';\n"+
 "import {CatalogueAdminLab} from '../apps/web/src/lib/j03-admin/catalogue-lab';\n"+
 "import {ReviewPanel} from '../apps/web/src/lib/j03-admin/review-panel';\n"+
 "import {DraftEditor} from '../apps/web/src/lib/j03-admin/draft-editor';\n"+
 "import '../apps/web/src/lib/j03-admin/catalogue-lab.css';\n"+
 "const mode=location.pathname.slice('/h02-'.length,-'.html'.length);\n"+
 "const failed=reason=>({ok:false,reason});\n"+
 "const selected={formatId:'test-review-01',revision:1,sequence:1,state:'draft',orderable:false};\n"+
 "const nope=async()=>failed('unavailable');\n"+
 "let content;\n"+
 "if(mode==='catalogue-conflict')content=<CatalogueAdminLab port={{list:async()=>failed('conflict'),detail:nope,history:nope}}/>;\n"+
 "else if(mode==='review-conflict'||mode==='review-unavailable')content=<div className='adm01 catlab' lang='ar' dir='rtl'><main className='adm-main'><ReviewPanel selected={selected} lang='ar' port={{open:async()=>failed(mode==='review-conflict'?'conflict':'unavailable'),execute:nope}} onInvalidate={reason=>{document.body.dataset.invalidated=reason}}/></main></div>;\n"+
 "else if(mode==='draft-unavailable')content=<div className='adm01 catlab' lang='ar' dir='rtl'><main className='adm-main'><DraftEditor initialId='test-review-01' lang='ar' port={{open:nope,save:nope}} onClose={()=>{}} onSaved={()=>{}}/></main></div>;\n"+
 "else throw Error('invalid qualification fixture');\n"+
 "createRoot(document.getElementById('root')).render(content);\n";
 const result=await esbuild.build({stdin:{contents:entry,loader:'tsx',resolveDir:folder,sourcefile:'h02-fault-entry.tsx'},bundle:true,platform:'browser',jsx:'automatic',target:'es2022',outfile:resolve(folder,'.h02-fault.js'),write:false,nodePaths:[resolve(root,'apps/web/node_modules'),resolve(folder,'node_modules')],define:{'process.env.NODE_ENV':'"production"'},legalComments:'none'});
 const js=result.outputFiles.find(f=>f.path.endsWith('.js'));
 assert(js,'fault bundle missing');return js.contents;
}
const points=el=>{
 const r=el.getBoundingClientRect();
 const x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);
 return {x,y,w:r.width,h:r.height,hit:hit===el||el.contains(hit),coveredByNav:!!hit?.closest('.adm-bottom'),focused:document.activeElement===el,visible:el.matches(':focus-visible'),viewportHeight:innerHeight,navTop:document.querySelector('.adm-bottom')?.getBoundingClientRect().top??null};
};
export async function qualifyH02({browser,origin,output,engine,source}){
 const report={source,engine,cases:[],metrics:[],labels:[]};
 const verify=async(name,options,fn)=>{
  const context=await browser.newContext(options),p=await context.newPage();
  p.setDefaultTimeout(12000);const errors=[],external=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{if(!r.request().url().startsWith(origin+'/')){external.push(r.request().url());return r.abort();}return r.continue();});
  let failure=null;
  try{await fn(p);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);}
  catch(e){failure=String(e?.stack??e);await p.screenshot({path:resolve(output,'h02-'+name+'-failure.png')}).catch(()=>{});}
  finally{report.cases.push({name,pass:!failure,errors,external,failure});await context.close();writeFileSync(resolve(output,'h02-result-'+engine+'.json'),JSON.stringify(report,null,2));}
 };
 const mobile={viewport:{width:390,height:780},isMobile:true,hasTouch:true};
 const tapTab=(p,i)=>p.locator('.cat-tabs button').nth(i).tap();
 const arabic=async p=>{await p.getByRole('button',{name:'AR',exact:true}).filter({visible:true}).tap();assert.equal(await p.locator('.catlab').getAttribute('lang'),'ar');assert.equal(await p.locator('.catlab').getAttribute('dir'),'rtl');};
 const open=async(p,lang)=>{await p.goto(origin+'/editor.html');await p.getByText('test-review-01',{exact:true}).waitFor();if(lang==='ar')await arabic(p);};
 const label=async(p,id,locator,value)=>{
  await locator.waitFor({state:'visible'});assert.equal((await locator.textContent()).trim(),value,id);
  report.labels.push({id,value});await p.screenshot({path:resolve(output,'h02-label-'+id+'.png')});
 };
 const choose=async p=>{await p.getByRole('button',{name:/test-review-01/}).tap();await p.locator('.catcontext').waitFor();};
 await verify('arabic-screens',mobile,async p=>{
  await open(p,'ar');
  assert.equal(await p.locator('.catfilters option[value=submitted]').textContent(),'مُرسل للمراجعة');report.labels.push({id:'submitted-option',value:'مُرسل للمراجعة'});
  await tapTab(p,0);await label(p,'product',p.locator('.cat-product h3'),'لافتة صندوقية مضيئة مستطيلة · نطاق تجريبي');
  await tapTab(p,3);await label(p,'pricing',p.getByText('نظام التسعير غير مرتبط بعد. لا سعر بيع مؤكد.',{exact:true}),'نظام التسعير غير مرتبط بعد. لا سعر بيع مؤكد.');
  await tapTab(p,1);await choose(p);
  const technical=p.getByRole('button',{name:'المواصفات التقنية',exact:true});
  await label(p,'technical',technical,'المواصفات التقنية');await technical.tap();
  const doc=p.locator('.cat-details dt').filter({hasText:/^إصدار الوثيقة$/});
  await doc.waitFor();await doc.scrollIntoViewIfNeeded();await label(p,'document-read',doc,'إصدار الوثيقة');
  await p.getByRole('button',{name:'تعديل المسودة التجريبية',exact:true}).tap();
  await p.locator('.draft-open button').tap();await p.locator('.draft-form').waitFor();
  await p.locator('.draft-form summary').filter({hasText:/^المصنّع والمرجع$/}).tap();
  const field=p.locator('.draft-form label').filter({has:p.locator('[data-field="manufacturer.documentVersion"]')});
  await field.scrollIntoViewIfNeeded();await label(p,'document-edit',field,'إصدار الوثيقة');
 });
 await verify('arabic-desktop',{viewport:{width:1280,height:900},hasTouch:true},async p=>{
  await open(p,'ar');await label(p,'manufacture-guard',p.locator('.adm-sidefoot h3'),'التصنيع غير متاح');
 });
 for(const mode of faultPages)await verify(mode,mobile,async p=>{
  await p.goto(origin+'/h02-'+mode+'.html');
  const expected={'catalogue-conflict':'تغير الإصدار — أعد تحميل القائمة','review-conflict':'تعارض الإصدار — أعد تحميل القائمة','review-unavailable':'نتيجة يتعذّر التحقق منها — أعد تحميل القائمة','draft-unavailable':'نتيجة يتعذّر التحقق منها — أعد التحميل'}[mode];
  if(mode==='catalogue-conflict'){await p.getByRole('button',{name:'AR',exact:true}).filter({visible:true}).waitFor();await arabic(p);const alert=p.getByRole('alert');await alert.waitFor();assert((await alert.textContent()).startsWith(expected),mode);report.labels.push({id:mode,value:expected});await p.screenshot({path:resolve(output,'h02-label-'+mode+'.png')});}
  else if(mode.startsWith('review-')){
   await p.locator('.review-panel > div > button').tap();
   await label(p,mode,p.getByRole('alert'),expected);
   assert.equal(await p.locator('body').getAttribute('data-invalidated'),mode.slice(7));
  }else{await p.locator('.draft-open button').tap();await label(p,mode,p.getByRole('alert'),expected);}
 });
 for(const lang of ['fr','ar'])await verify(lang+'-390-touch-focus',mobile,async p=>{
  await open(p,lang);await choose(p);await tapTab(p,4);
  const load=p.locator('.review-panel > div > button');await load.focus();await p.keyboard.press('Enter');
  const radio=p.getByRole('radio'),check=p.getByRole('checkbox'),decision=p.locator('.review-panel fieldset > button');
  await radio.waitFor();await p.waitForFunction(()=>document.querySelector('.review-panel > div > button')?.getAttribute('aria-disabled')!=='true');
  assert(await load.evaluate(e=>e===document.activeElement),'focus lost after loading actions');
  const next=engine==='webkit'?'Alt+Tab':'Tab',back=engine==='webkit'?'Alt+Shift+Tab':'Shift+Tab';
  const hits=[];
  for(const [name,control] of [['radio',radio],['checkbox',check]]){
   await p.keyboard.press(next);assert(await control.evaluate(e=>e===document.activeElement),name+' keyboard focus');
   const before=await control.evaluate(points);await control.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));
   const after=await control.evaluate(points);hits.push({name,before,after});assert(after.hit,name+' obstructed after scroll');
   await p.keyboard.press('Space');assert(await control.isChecked(),name+' keyboard toggle');
  }
  assert(await decision.isEnabled());await p.keyboard.press(next);assert(await decision.evaluate(e=>e===document.activeElement),'decision keyboard focus');
  const before=await decision.evaluate(points);await decision.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));const after=await decision.evaluate(points);
  report.metrics.push({lang,width:390,controls:hits,decision:{before,after}});
  assert(after.hit&&after.h>=48,'decision obstructed or too small after scroll');assert(after.visible,'decision focus indicator absent');
  await p.screenshot({path:resolve(output,'h02-'+lang+'-390-decision-focus.png')});
  await p.touchscreen.tap(after.x,after.y);
  await p.getByText(lang==='ar'?/تم تسجيل القرار في الذاكرة/:/Décision enregistrée en mémoire/).waitFor();
  await tapTab(p,1);
  const row=p.getByRole('button',{name:/test-review-01/}).locator('.cat-state');
  const submitted=lang==='ar'?'مُرسل للمراجعة':'Soumis';
  await row.filter({hasText:submitted}).waitFor();assert.equal(await row.textContent(),submitted);
  if(lang==='ar'){await row.scrollIntoViewIfNeeded();await label(p,'submitted-row',row,submitted);}
  const active=p.locator('.adm-bottom button[aria-current=page]');
  await active.focus();await p.keyboard.press(back);assert(await active.evaluate(b=>document.activeElement!==b));await p.keyboard.press(next);
  assert(await active.evaluate(b=>document.activeElement===b),'keyboard did not return to navigation');
  const navFocus=await active.evaluate(b=>{
   const s=getComputedStyle(b),r=b.getBoundingClientRect(),w=parseFloat(s.outlineWidth),offset=parseFloat(s.outlineOffset);
   const coords=[[r.left+1.5,r.top+r.height/2],[r.right-1.5,r.top+r.height/2],[r.left+r.width/2,r.top+1.5],[r.left+r.width/2,r.bottom-1.5]];
   return {visible:b.matches(':focus-visible'),style:s.outlineStyle,width:w,offset,edgeHits:coords.map(([x,y])=>{const el=document.elementFromPoint(x,y);return b===el||b.contains(el);})};
  });
  report.metrics.push({lang,width:390,navFocus});
  await p.screenshot({path:resolve(output,'h02-'+lang+'-390-nav-focus.png')});
  assert(navFocus.visible&&navFocus.style==='solid'&&navFocus.width>=3&&navFocus.offset+navFocus.width<=0&&navFocus.edgeHits.every(Boolean),JSON.stringify(navFocus));
  assert(before.hit&&hits.every(x=>x.before.hit),'keyboard focus target covered before explicit scroll');
 });
 writeFileSync(resolve(output,'h02-result-'+engine+'.json'),JSON.stringify(report,null,2));
 console.log('H02_QUALIFICATION',JSON.stringify(report));
 assert(report.cases.every(c=>c.pass),'H02 contextual qualification failures: '+report.cases.filter(c=>!c.pass).map(c=>c.name).join(', '));
}
