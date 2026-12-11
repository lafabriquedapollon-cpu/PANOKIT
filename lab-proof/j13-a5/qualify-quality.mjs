// Source-only candidate. Existing CI public server only. No local browser execution.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from '/tmp/panokit-playwright/node_modules/playwright/index.mjs';
import {BASELINE,ORIGIN,matrix,allowedRequest,median,maxSessionCLS,contrastRatio} from './quality-core.mjs';
assert.equal(process.env.CI,'true');assert.equal(process.env.J13_A5_BASELINE,BASELINE);
assert.match(process.env.GITHUB_SHA??'',/^[0-9a-f]{40}$/);assert(process.env.J13_A5_EVIDENCE);
const out=process.env.J13_A5_EVIDENCE;mkdirSync(out,{recursive:true});
const report={scope:'PUBLIC OBSERVATION ONLY; synthetic runner; no commercial flow',baseline:BASELINE,sha:process.env.GITHUB_SHA,scenarios:[],performance:[],policy:[],errors:[]};
let browser;
async function guarded(s,javaScriptEnabled=true){
 const ctx=await browser.newContext({viewport:{width:s.width,height:844},javaScriptEnabled,serviceWorkers:'block',reducedMotion:'reduce'});
 const denied=[],errors=[],failed=[],httpErrors=[],p=await ctx.newPage();
 await ctx.route('**/*',async route=>{const r=route.request();if(!allowedRequest(r.url(),r.method(),r.resourceType(),r.isNavigationRequest())){denied.push({type:r.resourceType(),method:r.method(),path:new URL(r.url()).pathname});return route.abort();}return route.continue();});
 p.on('pageerror',e=>errors.push(e.name));p.on('requestfailed',r=>failed.push({type:r.resourceType(),path:new URL(r.url()).pathname}));
 p.on('response',r=>{if(r.status()>=400)httpErrors.push({status:r.status(),type:r.request().resourceType(),path:new URL(r.url()).pathname});});
 return {ctx,p,denied,errors,failed,httpErrors};
}
async function documentFacts(p){return p.evaluate(()=>({lang:document.documentElement.lang,dir:document.documentElement.dir||null,title:document.title,description:document.querySelector('meta[name="description"]')?.content??null,h1:[...document.querySelectorAll('h1')].map(x=>x.textContent.trim()),canonical:[...document.querySelectorAll('link[rel="canonical"]')].map(x=>x.getAttribute('href')),alternates:[...document.querySelectorAll('link[rel="alternate"][hreflang]')].map(x=>({lang:x.hreflang,href:x.getAttribute('href')})),robots:document.querySelector('meta[name="robots"]')?.content??null}));}
async function open(p,url){const r=await p.goto(url,{waitUntil:'load',timeout:20000});assert(r);assert.equal(p.url(),url,'unexpected navigation target');return r.status();}
async function inspect(p){return p.evaluate(()=>{
 const visible=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility==='visible'&&s.display!=='none';};
 const controls=[...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[tabindex]')].filter(e=>visible(e)&&!e.disabled&&e.tabIndex>=0);
 const named=e=>Boolean((e.getAttribute('aria-label')||'').trim()||(e.getAttribute('aria-labelledby')||'').split(/\s+/).some(id=>id&&document.getElementById(id)?.textContent.trim())||[...(e.labels??[])].some(l=>l.textContent.trim())||(e.textContent||'').trim()||(e.getAttribute('title')||'').trim()||[...e.querySelectorAll('img')].some(i=>(i.alt||'').trim()));
 const rgb=x=>{const a=x.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);return a?a.slice(1).map(Number):null;};
 const pairs=[];let skipped=0;
 for(const e of [...document.querySelectorAll('h1,h2,p,button,a')].filter(visible).filter(e=>e.textContent.trim()).slice(0,80)){
  const s=getComputedStyle(e);let bg=null,uncertain=false;for(let n=e;n;n=n.parentElement){const t=getComputedStyle(n);if(t.backgroundImage!=='none'||Number(t.opacity)!==1||t.filter!=='none'){uncertain=true;break;}const b=rgb(t.backgroundColor);if(b&&!bg)bg=b;else if(!b&&t.backgroundColor!=='rgba(0, 0, 0, 0)'&&t.backgroundColor!=='transparent'){uncertain=true;break;}}
  const fg=rgb(s.color);if(uncertain||!fg||!bg){skipped++;continue;}pairs.push({tag:e.tagName,fg,bg,large:parseFloat(s.fontSize)>=24||(parseFloat(s.fontSize)>=18.66&&Number(s.fontWeight)>=700)});
 }
 return {mainCount:document.querySelectorAll('main').length,mainLang:document.querySelector('main')?.lang??null,mainDir:document.querySelector('main')?.dir??null,overflowPx:Math.max(0,document.documentElement.scrollWidth-innerWidth),controls:controls.length,unnamedCandidates:controls.filter(e=>!named(e)).map(e=>({tag:e.tagName,id:e.id||null,type:e.getAttribute('type')})),missingAlt:[...document.querySelectorAll('img:not([alt])')].filter(visible).length,contrastPairs:pairs,contrastSkipped:skipped};
 });}
async function tabSample(p){const result=[];for(let i=0;i<12;i++){await p.keyboard.press('Tab');result.push(await p.evaluate(()=>{const e=document.activeElement,s=getComputedStyle(e),r=e.getBoundingClientRect();return {tag:e.tagName,id:e.id||null,outline:s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>0,boxShadow:s.boxShadow!=='none',insideViewport:r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth};}));}return result;}
async function perf(s){const samples=[];for(let i=0;i<3;i++){const g=await guarded(s);try{
 await g.p.addInitScript(()=>{window.__a5={lcp:null,shifts:[],support:[]};for(const type of ['largest-contentful-paint','layout-shift']){if(!PerformanceObserver.supportedEntryTypes.includes(type))continue;window.__a5.support.push(type);new PerformanceObserver(list=>{for(const e of list.getEntries()){if(type==='largest-contentful-paint')window.__a5.lcp=e.startTime;else window.__a5.shifts.push({startTime:e.startTime,value:e.value,hadRecentInput:e.hadRecentInput});}}).observe({type,buffered:true});}});
 assert.equal(await open(g.p,s.url),200);await g.p.evaluate(()=>document.fonts.ready);await g.p.waitForTimeout(2000);
 const raw=await g.p.evaluate(()=>({lcp:window.__a5.lcp,shifts:window.__a5.shifts,support:window.__a5.support,bytes:performance.getEntriesByType('resource').reduce((n,e)=>n+e.transferSize,0)+(performance.getEntriesByType('navigation')[0]?.transferSize??0),resources:performance.getEntriesByType('resource').length}));
 samples.push({lcpMs:raw.lcp,cls:raw.support.includes('layout-shift')?maxSessionCLS(raw.shifts):null,transferBytes:raw.bytes,resources:raw.resources,denied:g.denied,errors:g.errors,failed:g.failed,httpErrors:g.httpErrors});assert.equal(g.denied.length,0,'unexpected request in performance sample');assert.equal(g.errors.length,0,'page error');
 }finally{await g.ctx.close();}}
 return {key:s.key,samples,medianLcpMs:median(samples.map(x=>x.lcpMs)),medianCls:median(samples.map(x=>x.cls)),medianTransferBytes:median(samples.map(x=>x.transferBytes))};}
try{
 browser=await chromium.launch({headless:true});
 for(const s of matrix()){
  const row={...s};report.scenarios.push(row);
  const initial=await guarded(s,false);try{row.initialStatus=await open(initial.p,s.url);row.initial=await documentFacts(initial.p);row.initialDenied=initial.denied;assert.equal(row.initialStatus,200);assert.equal(initial.denied.length,0);}finally{await initial.ctx.close();}
  const g=await guarded(s);try{row.status=await open(g.p,s.url);await g.p.evaluate(()=>document.fonts.ready);await g.p.waitForTimeout(500);row.hydrated=await documentFacts(g.p);row.a11y=await inspect(g.p);row.a11y.contrastPairs=row.a11y.contrastPairs.map(x=>({...x,ratio:contrastRatio(x.fg,x.bg),threshold:x.large?3:4.5}));row.tabSample=await tabSample(g.p);row.errors=g.errors;row.denied=g.denied;row.failed=g.failed;row.httpErrors=g.httpErrors;assert.equal(row.status,200);assert.equal(g.denied.length,0,'unexpected request');assert.equal(g.errors.length,0,'page error');}finally{await g.ctx.close();}
 }
 for(const s of matrix().filter(x=>x.surface==='home'))report.performance.push(await perf(s));
 const g=await guarded({width:390},false);try{for(const path of ['/robots.txt','/sitemap.xml']){const status=await open(g.p,ORIGIN+path);report.policy.push({path,status});}assert.equal(g.denied.length,0);}finally{await g.ctx.close();}
 report.observations=report.scenarios.flatMap(r=>{const issues=[];const add=(id,detail)=>issues.push({key:r.key,id,detail});if(r.initial.lang!==r.lang)add('initial-language',r.initial.lang);if(r.hydrated.lang!==r.lang)add('hydrated-language',r.hydrated.lang);if((r.hydrated.dir||'ltr')!==r.dir)add('hydrated-direction',r.hydrated.dir);if(!r.hydrated.title||!r.hydrated.description)add('metadata-missing',null);if(r.hydrated.h1.length!==1)add('heading-count',r.hydrated.h1.length);if(r.a11y.overflowPx>1)add('horizontal-overflow',r.a11y.overflowPx);if(r.a11y.unnamedCandidates.length)add('potential-unnamed-controls',r.a11y.unnamedCandidates.length);if(r.a11y.missingAlt)add('missing-alt',r.a11y.missingAlt);const low=r.a11y.contrastPairs.filter(x=>x.ratio!==null&&x.ratio<x.threshold);if(low.length)add('potential-low-contrast',low.length);return issues;});
 report.duplicateTitles=Object.entries(Object.groupBy(report.scenarios.filter(x=>x.width===390),x=>x.hydrated.title)).filter(([,v])=>v.length>1).map(([title,v])=>({title,keys:v.map(x=>x.key)}));
 assert.equal(report.scenarios.length,24);assert.equal(report.performance.length,4);assert.equal(report.performance.flatMap(x=>x.samples).length,12);
}catch(e){report.errors.push({name:e.name,message:e.message});throw e;}finally{await browser?.close();writeFileSync(join(out,'quality-report.json'),JSON.stringify(report,null,2));}
