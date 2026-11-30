import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {startAdmBroker} from './adm-lab-broker.mjs';
export async function qualifyAdmReact({svc,broken,admin,tokens,user,summary}){
 const {chromium}=createRequire(process.env.J10_PLAYWRIGHT+'/package.json')('playwright');
 const origin=process.env.J10_UI_ORIGIN,out=process.env.J10_UI_EVIDENCE;
 assert.ok(origin&&out);mkdirSync(out,{recursive:true});
 const b=await startAdmBroker(svc.baseUrl,origin),down=await startAdmBroker(broken.baseUrl,origin);
 const browser=await chromium.launch({headless:true});const checks=[],captures=[];
 const check=(name,ok)=>{checks.push({name,pass:!!ok});assert.ok(ok,name)};
 const capture=async(p,key)=>{await p.evaluate(()=>document.fonts.ready);const file='adm-'+key+'.png';await p.screenshot({path:join(out,file),animations:'disabled'});captures.push(file)};
 const stage=(p,s)=>p.locator('[data-testid=adm01][data-stage='+s+']').waitFor();
 const setup=async(broker,token,lang,width,height)=>{
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:width===390,isMobile:width===390});
  const s=broker.issue(token);await ctx.addCookies([{name:'panokit_j10_lab',value:s.id,domain:'127.0.0.1',path:'/adm-lab/',httpOnly:true,sameSite:'Strict',expires:Math.floor(Date.now()/1000)+300}]);
  const p=await ctx.newPage();const requests=[];p.on('request',r=>requests.push(r.url()));await ctx.route('**/*',r=>new URL(r.request().url()).origin===broker.baseUrl?r.continue():r.abort());
  await p.goto(broker.baseUrl+'/adm-lab/proof');await p.getByTestId('adm01').waitFor();if(lang==='ar')await p.getByRole('button',{name:'AR',exact:true}).filter({visible:true}).click();
  return {p,ctx,s,requests}
 };
 const setPeriod=async(p,from,to)=>{const trigger=p.locator('.adm-periodwrap summary');if(!(await p.locator('.adm-periodwrap').getAttribute('open')!==null))await trigger.click();const d=p.locator('.adm-period input');await d.nth(0).fill(from);await d.nth(1).fill(to);await p.locator('.adm-period button').click()};
 const verifyLayout=async(p,key,width,lang)=>{
  const x=await p.evaluate(()=>{const r=document.querySelector('[data-testid=adm01]');const visible=[...r.querySelectorAll('nav')].filter(n=>n.getBoundingClientRect().width>0);return {width:innerWidth,scroll:document.documentElement.scrollWidth,dir:r.dir,lang:r.lang,h1:r.querySelectorAll('h1').length,nav:visible.map(n=>n.querySelectorAll('button').length),disabled:visible.map(n=>n.querySelectorAll('button:disabled').length),storage:localStorage.length+sessionStorage.length,cookies:document.cookie,targets:[...r.querySelectorAll('button:not(:disabled),input,summary')].filter(n=>n.getBoundingClientRect().width>0).every(n=>n.getBoundingClientRect().height>=44)}});
  check(key+'/reflow',x.width===width&&x.scroll<=width+1);check(key+'/locale',x.lang===lang&&x.dir===(lang==='ar'?'rtl':'ltr'));check(key+'/navigation',x.h1===1&&x.nav.length===1&&x.nav[0]===5&&x.disabled[0]===4);check(key+'/targets',x.targets);check(key+'/no-token-storage',!x.cookies.includes('panokit_j10_lab')&&x.storage===0)
 };
 const date=new URL('http://x'+summary).searchParams;
 try{
  for(const lang of ['fr','ar'])for(const [width,height] of [[1440,900],[390,844]]){
   const key=lang+'-'+width,{p,ctx,s,requests}=await setup(b,tokens.admin,lang,width,height);
   try{
    await stage(p,'ready');await verifyLayout(p,key,width,lang);check(key+'/compact-period',await p.locator('.adm-periodwrap').getAttribute('open')===null);check(key+'/real-kpis',(await p.getByTestId('adm-kpi-0').textContent()).replace(/\s/g,'')==='1160,00MAD'&&(await p.getByTestId('adm-kpi-1').textContent()).replace(/\s/g,'')==='1330,00MAD'&&await p.getByTestId('adm-kpi-2').textContent()==='3'&&await p.getByTestId('adm-kpi-3').textContent()==='1');
    check(key+'/records',await p.locator(width===390?'.adm-ordercard':'.adm-table tbody tr').count()===3);
    check(key+'/business-labels',!(await p.getByTestId('adm01').innerText()).includes('D1C')&&(await p.locator('.adm-draft').innerText()).includes(lang==='fr'?'données non disponibles':'غير متاحة'));
    check(key+'/ready-no-shared-unavailable',await p.getByTestId('adm-kpi-state').count()===0);
    if(width===390){for(const w of [320,375,414,768]){await p.setViewportSize({width:w,height});await verifyLayout(p,key+'/responsive-'+w,w,lang)}await p.setViewportSize({width,height});}
    check(key+'/cookie',(await ctx.cookies()).some(c=>c.name==='panokit_j10_lab'&&c.httpOnly&&c.sameSite==='Strict'&&c.value===s.id&&c.value!==tokens.admin));
    check(key+'/no-capability',!(await p.content()).includes(tokens.admin)&&!requests.some(x=>x.includes(tokens.admin)));
    await capture(p,key+'-ready');if(width===390){const visible=await p.locator('.adm-ordercard').first().evaluate(e=>e.getBoundingClientRect().top<innerHeight-60);check(key+'/first-order-in-view',visible)}
    const detail=p.locator(width===390?'.adm-ordercard button':'.adm-table tbody button').first();
    await detail.focus();await p.keyboard.press('Enter');await p.locator('.adm-detail').waitFor();await p.waitForFunction(()=>document.activeElement===document.querySelector('.adm-detail'));check(key+'/detail',await p.locator('.adm-detail').isVisible());await p.keyboard.press('Escape');await p.locator('.adm-detail').waitFor({state:'detached'});await p.waitForFunction(()=>document.activeElement?.matches('.adm-ordercard button,.adm-table tbody button'));check(key+'/focus-return',true);
    await setPeriod(p,'2000-01-01','2000-01-02');await stage(p,'empty');check(key+'/period-closed-after-apply',await p.locator('.adm-periodwrap').getAttribute('open')===null);check(key+'/verified-zero',(await p.getByTestId('adm-kpi-0').textContent()).replace(/\s/g,'')==='0,00MAD'&&await p.getByTestId('adm-kpi-2').textContent()==='0');await capture(p,key+'-empty');
    let release;const gate=new Promise(r=>release=r);await p.route('**/adm-lab/data/summary?*',async r=>{await gate;await r.continue()});
    try{await setPeriod(p,date.get('from'),date.get('to'));await stage(p,'loading');check(key+'/loading-clears',await p.locator('.adm-table tbody tr,.adm-ordercard').count()===0&&!(await p.getByTestId('adm-kpi-0').textContent()).includes('MAD'));check(key+'/loading-shared-unavailable',await p.getByTestId('adm-kpi-state').isVisible()&&await p.getByTestId('adm-kpi-0').textContent()==='—'&&await p.getByTestId('adm-kpi-0').getAttribute('aria-label')===(lang==='fr'?'Indisponible':'غير متاح'));await capture(p,key+'-loading')}finally{release()}
    await stage(p,'ready');await p.unroute('**/adm-lab/data/summary?*');
    await admin.query('update j10_private.memberships set active=false where actor=$1',[user]);
    try{await setPeriod(p,date.get('from'),date.get('to'));await stage(p,'denied');check(key+'/fresh-db-denial',await p.locator('.adm-table tbody tr,.adm-ordercard').count()===0&&!(await p.getByTestId('adm-kpi-0').textContent()).includes('MAD'));check(key+'/denied-shared-unavailable',await p.getByTestId('adm-kpi-state').isVisible()&&await p.getByTestId('adm-kpi-0').textContent()==='—');await capture(p,key+'-denied')}
    finally{await admin.query('update j10_private.memberships set active=true where actor=$1',[user])}
    await p.locator('.adm-state button').click();await stage(p,'ready');check(key+'/retry',true);
   }finally{b.revoke(s.id);await ctx.close()}
   const failure=await setup(down,tokens.admin,lang,width,height);
   try{await stage(failure.p,'unavailable');check(key+'/unavailable-no-zero',!(await failure.p.getByTestId('adm-kpi-0').textContent()).includes('MAD')&&await failure.p.locator('.adm-table tbody tr,.adm-ordercard').count()===0);check(key+'/failure-shared-unavailable',await failure.p.getByTestId('adm-kpi-state').isVisible()&&await failure.p.getByTestId('adm-kpi-0').textContent()==='—');await capture(failure.p,key+'-unavailable')}finally{down.revoke(failure.s.id);await failure.ctx.close()}
  }
  const denied=await setup(b,tokens.factory,'fr',390,844);try{await stage(denied.p,'denied');check('factory-denied',true)}finally{b.revoke(denied.s.id);await denied.ctx.close()}
  check('capture-matrix',captures.length===20);
  console.log('J10_D1D_REACT_RESULT '+JSON.stringify({passed:checks.filter(x=>x.pass).length,total:checks.length,captures:captures.length}));
 }finally{await browser.close();await down.close();await b.close();writeFileSync(join(out,'adm-report.json'),JSON.stringify({sha:process.env.GITHUB_SHA,checks,captures},null,2));console.log('J10_D1D_REACT_CLEANUP PASS')}
}
