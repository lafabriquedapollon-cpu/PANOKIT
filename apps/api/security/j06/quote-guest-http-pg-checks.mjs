import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request as httpsRequest } from 'node:https';

// Extension of the existing guarded PG17 runner. The real AppModule is started only
// inside the existing disposable test context; no deployment, real data or live grants.
export async function runMet16PgChecks({admin,login,close,connect,db,role,ns,from,request,approved}) {
  assert.deepEqual(process.argv.slice(2),['--disposable-lab']);assert.notEqual(process.getuid(),0);
  assert.equal(db,'panokit_j03_industrial_lab');assert.equal(role,'j06_met13_fixture');assert.equal(ns,'panokit_quote_private');
  const guard=(await admin.query("select current_database() as db,current_user as role,current_setting('server_version_num') as version,current_setting('listen_addresses') as listen")).rows;
  assert.deepEqual(guard,[{db,role:'postgres',version:'170012',listen:'127.0.0.1'}]);
  const budget=`${ns}.guest_issue_budget`,sessions=`${ns}.guest_sessions`;
  const hash=t=>createHash('sha256').update('panokit:j06:qualification-session:v1:').update(t).digest('hex');
  const count=async()=>Number((await admin.query(`select count(*) as n from ${sessions}`)).rows[0].n);
  let passed=0,app,token,other,quote;
  const test=async(name,fn)=>{await fn();passed++;console.log('J06_MET16_PG '+JSON.stringify({name,status:'PASS'}));};
  const withRole=async fn=>{const c=await login(role);try{return await fn(c);}finally{await close(c);}};
  await admin.query(readFileSync(new URL('./quote-guest-issue-budget-candidate.sql',import.meta.url),'utf8'));
  await test('quota table denies runtime before fixture grants',async()=>{await withRole(c=>assert.rejects(()=>c.query(`select * from ${budget}`),e=>e?.code==='42501'));});
  // Fixture-only RLS and limited column rights. Never apply these to real environments.
  await admin.query(`grant select,update(window_start,used) on ${budget} to ${role}; create policy met16_fixture_budget on ${budget} for all to ${role} using(true) with check(true); create policy met16_fixture_quote_owner on ${ns}.qualification_quotes for all to ${role} using(session_hash=current_setting('panokit.qualification_guest_owner',true)) with check(session_hash=current_setting('panokit.qualification_guest_owner',true))`);
  const dir=mkdtempSync(join(tmpdir(),'panokit-met16-pg-'));
  try{
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost','-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem')],{stdio:'ignore'});
    const key=readFileSync(join(dir,'key.pem')),cert=readFileSync(join(dir,'cert.pem'));
    const require=createRequire(process.env.J06_PORT);require('reflect-metadata');
    const {NestFactory}=require('@nestjs/core');const {AppModule}=from('../app.module.js');
    const {mountQualificationGuestHttp}=from('quote-guest-http.js');
    const {createQualificationGuestSessions}=from('quote-guest-sessions.js');
    app=await NestFactory.create(AppModule,{logger:false,httpsOptions:{key,cert}});
    // Explicit test-only sources/configuration; actual industry and rates are still not wired.
    mountQualificationGuestHttp(app,{origin:'https://localhost',connect,identity:{database:db,role},lifetimeSeconds:300,sources:{readIndustrialV2:async()=>approved.industry,readApprovedPolicy:async()=>approved.pricing,readOwnedRouting:async()=>null}});
    await app.listen(0,'127.0.0.1');const a=app.getHttpServer().address();assert.equal(a.address,'127.0.0.1');
    const send=(path,body={},bearer,headers={})=>new Promise((resolve,reject)=>{
      const payload=JSON.stringify(body);const req=httpsRequest({host:'127.0.0.1',port:a.port,servername:'localhost',ca:cert,path:'/j06/qualification'+path,method:'POST',headers:{host:'localhost',origin:'https://localhost','content-type':'application/json','content-length':String(Buffer.byteLength(payload)),...(bearer?{authorization:'Bearer '+bearer}:{}),...headers}},res=>{let data='';res.setEncoding('utf8');res.on('data',c=>data+=c);res.on('end',()=>{try{resolve({code:res.statusCode,headers:res.headers,body:JSON.parse(data)});}catch(e){reject(e);}});});req.on('error',reject);req.setTimeout(5000,()=>req.destroy(Error('timeout')));req.end(payload);
    });
    await test('actual Nest route fails closed without configured issuance budget',async()=>{const n=await count();assert.equal((await send('/session')).code,503);assert.equal(await count(),n);});
    // Synthetic test quota, not business policy. All instances share one DB row.
    await admin.query(`insert into ${budget}(singleton,window_start,window_seconds,max_issues,used) values(true,clock_timestamp(),3600,2,0)`);
    await test('real TLS issuance uses persistent budget and stores only digest',async()=>{const n=await count();const r=await send('/session');assert.equal(r.code,201);token=r.body.token;assert.match(token,/^[a-f0-9]{64}$/);assert.match(r.headers['cache-control'],/no-store/);assert.equal(await count(),n+1);assert.equal((await admin.query(`select session_hash from ${sessions} where session_hash=$1`,[hash(token)])).rows.length,1);assert.equal((await admin.query(`select session_hash from ${sessions} where session_hash=$1`,[token])).rows.length,0);});
    await test('foreign origin and missing bearer deny before quote or issuance',async()=>{const n=await count();assert.equal((await send('/session',{},undefined,{origin:'https://attacker.test'})).code,403);assert.equal((await send('/quote',request)).code,403);assert.equal(await count(),n);});
    await test('MET-15 capability persists and revalidates non-orderable quote through actual Nest route',async()=>{const r=await send('/quote',request,token);assert.equal(r.code,200);assert.equal(r.body.status,'stored');quote=r.body.quote;assert.equal(quote.orderable,false);assert.equal((await send('/revalidate',{fingerprint:quote.fingerprint},token)).body.status,'revalidated');});
    await test('a different bearer and owner digest cannot revalidate the quote',async()=>{const r=await send('/session');assert.equal(r.code,201);other=r.body.token;assert.notEqual(other,token);for(const bearer of [other,hash(token)]){const denied=await send('/revalidate',{fingerprint:quote.fingerprint},bearer);assert.equal(denied.code,409);assert.deepEqual(denied.body,{status:'unavailable'});}});
    await test('database quota is shared across instances and resets on DB clock; concurrent last slot cannot be exceeded',async()=>{
      const n=await count();assert.equal((await send('/session')).code,429);assert.equal(await count(),n);
      await admin.query(`update ${budget} set window_start=clock_timestamp()-interval '2 hours',max_issues=1,used=0 where singleton`);
      const independent=createQualificationGuestSessions(connect,{database:db,role},300);
      const results=await Promise.allSettled([send('/session'),independent.issueLimited(),send('/session')]);
      let successes=0;for(const [i,r] of results.entries()){if(r.status==='rejected'){assert.equal(i,1);assert.match(String(r.reason),/QUALIFICATION_GUEST_UNAVAILABLE/);}else if(typeof r.value==='string'||r.value?.code===201)successes++;else assert.ok(r.value===null||[429,503].includes(r.value.code));}
      assert.equal(successes,1);assert.equal(await count(),n+1);assert.equal((await admin.query(`select used from ${budget} where singleton`)).rows[0].used,1);
      assert.equal((await send('/session')).code,429);
    });
    await test('real HTTP revocation denies later quote and hides session existence',async()=>{for(let i=0;i<2;i++)assert.deepEqual((await send('/session/revoke',{},token)).body,{status:'revoked'});assert.equal((await send('/quote',request,token)).code,409);assert.equal((await send('/revalidate',{fingerprint:quote.fingerprint},token)).code,409);});
    assert.equal(passed,8);console.log('J06_MET16_PG_RESULT '+JSON.stringify({passed,total:8,failed:0}));
  }finally{try{if(app)await app.close();}finally{rmSync(dir,{recursive:true,force:true});}}
}
