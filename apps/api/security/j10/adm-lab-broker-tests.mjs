import assert from 'node:assert/strict';
import {request} from 'node:http';
import {startAdmBroker} from './adm-lab-broker.mjs';
export async function qualifyAdmBroker({svc,broken,admin,tokens,user,summary,orders,detail}){
 let passed=0,b,down;
 const test=async(name,fn)=>{await fn();passed++;console.log('J10_D1D_BROKER '+JSON.stringify({name,status:'PASS'}))};
 const paths={summary:summary.replace('/lab/commercial/','/adm-lab/data/'),orders:orders.replace('/lab/commercial/','/adm-lab/data/'),detail:detail.replace('/lab/commercial/','/adm-lab/data/')};
 try{
  b=await startAdmBroker(svc.baseUrl);down=await startAdmBroker(broken.baseUrl);
  const a=b.issue(tokens.admin),aud=b.issue(tokens.auditor),fac=b.issue(tokens.factory),sales=b.issue(tokens.sales),dead=down.issue(tokens.admin);
  const call=(path,{session=a,method='GET',headers={},broker=b}={})=>new Promise((resolve,reject)=>{
   const r=request(broker.baseUrl+path,{method,headers:{...(session?{cookie:session.cookie}:{}),...headers}},res=>{let body='';res.setEncoding('utf8');res.on('data',x=>body+=x);res.on('end',()=>{try{assert.equal(res.headers['cache-control'],'no-store');assert.equal(res.headers['x-content-type-options'],'nosniff');for(const token of Object.values(tokens))assert.ok(!body.includes(token));resolve({status:res.statusCode,body:JSON.parse(body)})}catch(e){reject(e)}})});r.on('error',reject);r.end()
  });
  const expect=async(path,status,opts)=>{const r=await call(path,opts);assert.equal(r.status,status,JSON.stringify(r));assert.equal(r.body.scope,'LAB');assert.equal(r.body.manufacturable,false);if(status!==200)assert.deepEqual(Object.keys(r.body).sort(),['manufacturable','scope','status']);return r.body};
  await test('D01 valid opaque sessions reach real D1C and PG17',async()=>{assert.ok(a.attributes.includes('HttpOnly; SameSite=Strict'));assert.notEqual(a.id,tokens.admin);const s=await expect(paths.summary,200);assert.equal(s.data.registeredOrders,3);assert.equal(s.data.receivedTtcMinor,null);await expect(paths.orders,200,{session:aud});await expect(paths.detail,200,{session:aud})});
  await test('D02 missing unknown duplicate and injected session rejected',async()=>{await expect(paths.summary,403,{session:null});await expect(paths.summary,403,{session:{cookie:'panokit_j10_lab='+'0'.repeat(64)}});await expect(paths.summary,403,{headers:{cookie:a.cookie+'; '+aud.cookie}});await expect(paths.summary,403,{headers:{authorization:'Bearer '+tokens.admin}})});
  await test('D03 role isolation enforced by D1C not cookie role claims',async()=>{for(const session of [fac,sales])for(const path of Object.values(paths))await expect(path,403,{session})});
  await test('D04 reject cross-origin Host proxy and fetch metadata',async()=>{for(const headers of [{host:'example.invalid'},{origin:'https://example.invalid'},{'x-forwarded-for':'1.2.3.4'},{'sec-fetch-site':'cross-site'}])await expect(paths.summary,403,{headers});await expect(paths.summary,200,{headers:{'sec-fetch-site':'same-origin'}})});
  await test('D05 allowlisted paths strict query and no export or writes',async()=>{for(const path of ['/adm-lab/data/export','/adm-lab/data/summary?from=2026-01-01&to=2026-01-02&role=admin',paths.summary+'&from=2026-01-01','/adm-lab/data/orders/%2e%2e','/adm-lab/data/orders?from=2026-01-01&to=2026-01-02&limit=101'])await expect(path,400);await expect('/adm-lab/data/export',404,{method:'POST'});await expect(paths.orders,404,{method:'POST'})});
  await test('D06 fresh DB revocation and no data in denied state',async()=>{await admin.query('update j10_private.memberships set active=false where actor=$1',[user]);try{await expect(paths.summary,403);await expect(paths.detail,403)}finally{await admin.query('update j10_private.memberships set active=true where actor=$1',[user])}await expect(paths.summary,200)});
  await test('D07 server-side session revocation and expiry',async()=>{const s=b.issue(tokens.admin);b.revoke(s.id);await expect(paths.summary,403,{session:s});const expired=b.issue(tokens.admin,1);await new Promise(r=>setTimeout(r,10));await expect(paths.summary,403,{session:expired})});
  await test('D08 verified empty cohort versus upstream unavailable',async()=>{const s=await expect('/adm-lab/data/summary?from=2000-01-01&to=2000-01-02',200);assert.equal(s.data.registeredOrders,0);assert.equal(s.data.simulatedReceivedTtcMinor,'0');await expect(paths.summary,503,{broker:down,session:dead})});
  await test('D09 positive guard fails closed, no public upstream allowed',async()=>{await assert.rejects(()=>startAdmBroker('https://example.invalid'));delete process.env.J10_DISPOSABLE_PG17;try{await expect(paths.summary,403);await assert.rejects(()=>startAdmBroker(svc.baseUrl))}finally{process.env.J10_DISPOSABLE_PG17='YES'}});
  assert.equal(passed,9);console.log('J10_D1D_BROKER_RESULT '+JSON.stringify({passed,total:9}));
 }finally{if(down)await down.close();if(b)await b.close();console.log('J10_D1D_BROKER_CLEANUP PASS')}
}
