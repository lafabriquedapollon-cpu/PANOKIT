import {createClient} from '@supabase/supabase-js';
import {createDocumentReadLab} from './document-access-lab.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomBytes,createHash} from 'node:crypto';

// Official disposable local Storage service only. No production config, no RLS V2,
// no hosted project, no real client document, no database/schema mutations.
const cfg=JSON.parse(readFileSync(process.argv[2],'utf8'));
const base=new URL(cfg.API_URL??cfg.api_url);
function checkLocal(url){
 const u=new URL(url);
 assert.ok(u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname)&&u.port&&!u.username&&!u.password,'nonlocal endpoint denied');
 assert.equal(u.origin,base.origin,'origin mismatch');
 return u;
}
checkLocal(base);
const anonKey=cfg.ANON_KEY??cfg.PUBLISHABLE_KEY??cfg.anon_key;
const adminKey=cfg.SERVICE_ROLE_KEY??cfg.SECRET_KEY??cfg.service_role_key;
assert.ok(typeof anonKey==='string'&&anonKey.length>20,'local public key absent');
assert.ok(typeof adminKey==='string'&&adminKey.length>20&&adminKey!==anonKey,'local privileged key absent');
const localFetch=(input,init)=>fetch(checkLocal(typeof input==='string'||input instanceof URL?input:input.url),{...init,redirect:'error'});
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:localFetch}};
const admin=createClient(base.origin,adminKey,options);
const anon=createClient(base.origin,anonKey,options);
const guest=createClient(base.origin,anonKey,options);
const bucket='panokit-a3-synthetic-private';
const key='fixture/opaque-a.pdf',other='fixture/opaque-b.pdf';
const bytes=Buffer.from('%PDF-1.7\nPANOKIT SYNTHETIC LAB ONLY\n%%EOF\n');
const otherBytes=Buffer.from('%PDF-1.7\nSECOND SYNTHETIC OBJECT\n%%EOF\n');
const digest=b=>createHash('sha256').update(b).digest('hex');
let passed=0;
function ok(name,cond){assert.ok(cond,name);passed++;console.log('STORAGE_LAB_PASS',name);}
const denied=r=>Boolean(r.error);
const download=async(client,name)=>{const r=await client.storage.from(bucket).download(name);return r.error?null:Buffer.from(await r.data.arrayBuffer());};
const visible=async(client)=>{const r=await client.storage.from(bucket).list('fixture');return r.error?[]:r.data.map(x=>x.name);};
const make=await admin.storage.createBucket(bucket,{public:false,fileSizeLimit:2000000,allowedMimeTypes:['application/pdf']});
ok('private-bucket-created',!make.error);
const info=await admin.storage.getBucket(bucket);
ok('bucket-reported-private',!info.error&&info.data.public===false);
const a=await admin.storage.from(bucket).upload(key,bytes,{contentType:'application/pdf',upsert:false});
ok('server-upload-fixture',!a.error);
const b=await admin.storage.from(bucket).upload(other,otherBytes,{contentType:'application/pdf',upsert:false});
ok('server-upload-second-fixture',!b.error);
ok('server-download-digest',digest(await download(admin,key)??Buffer.alloc(0))===digest(bytes));
ok('server-list-positive',(await visible(admin)).includes('opaque-a.pdf'));
const publicUrl=admin.storage.from(bucket).getPublicUrl(key).data.publicUrl;
ok('public-url-denied',!(await localFetch(publicUrl)).ok);
ok('anonymous-download-denied',(await download(anon,key))===null);
ok('anonymous-list-no-private-objects',(await visible(anon)).length===0);
ok('anonymous-upload-denied',denied(await anon.storage.from(bucket).upload('fixture/unauthorized.pdf',bytes,{contentType:'application/pdf'})));
const email='panokit-lab-'+randomBytes(8).toString('hex')+'@example.com';
const password=randomBytes(24).toString('hex')+'Aa1!';
const user=await admin.auth.admin.createUser({email,password,email_confirm:true});
ok('synthetic-local-user-created',!user.error);
const auth=await guest.auth.signInWithPassword({email,password});
ok('synthetic-local-user-authenticated',!auth.error&&Boolean(auth.data.session));
ok('authenticated-default-deny-download',(await download(guest,key))===null);
ok('authenticated-default-deny-list',(await visible(guest)).length===0);
ok('authenticated-default-deny-upload',denied(await guest.storage.from(bucket).upload('fixture/unauthorized-auth.pdf',bytes,{contentType:'application/pdf'})));
ok('authenticated-default-deny-sign',denied(await guest.storage.from(bucket).createSignedUrl(key,60)));
const attemptedDelete=await guest.storage.from(bucket).remove([key]);
ok('authenticated-delete-does-not-remove',Boolean(await download(admin,key)));
const duplicate=await admin.storage.from(bucket).upload(key,otherBytes,{contentType:'application/pdf',upsert:false});
ok('duplicate-without-upsert-denied',denied(duplicate)&&digest(await download(admin,key)??Buffer.alloc(0))===digest(bytes));
const wrongMime=await admin.storage.from(bucket).upload('fixture/wrong.txt',Buffer.from('fixture'),{contentType:'text/plain',upsert:false});
ok('bucket-mime-limit-denied',denied(wrongMime));
const tooLarge=await admin.storage.from(bucket).upload('fixture/oversize.pdf',Buffer.alloc(2000001),{contentType:'application/pdf',upsert:false});
ok('bucket-size-limit-denied',denied(tooLarge));
const sign=await admin.storage.from(bucket).createSignedUrl(key,3);
assert.ok(!sign.error&&sign.data.signedUrl,'local signing failed');
const live=await localFetch(sign.data.signedUrl);
ok('short-lived-signed-url-works',live.ok&&digest(Buffer.from(await live.arrayBuffer()))===digest(bytes));
await new Promise(r=>setTimeout(r,4500));
ok('signed-url-expiry-enforced',!(await localFetch(sign.data.signedUrl)).ok);
const removalUrl=await admin.storage.from(bucket).createSignedUrl(key,60);
assert.ok(!removalUrl.error&&removalUrl.data.signedUrl,'local signing failed');
ok('second-signed-url-positive',(await localFetch(removalUrl.data.signedUrl)).ok);
const removed=await admin.storage.from(bucket).remove([key]);
ok('fixture-removed-via-storage-api',!removed.error&&(await download(admin,key))===null);
ok('existing-url-denied-after-object-removal',!(await localFetch(removalUrl.data.signedUrl)).ok);
ok('unrelated-fixture-preserved',digest(await download(admin,other)??Buffer.alloc(0))===digest(otherBytes));
assert.equal(passed,26);
console.log('A3_SUPABASE_PRIVATE_STORAGE_LAB_PASS',passed);

/* Independent application authorization: actual local Auth + Storage, synthetic
   server-owned ACL/scope metadata. This does NOT modify or certify RLS V2. */
const makeIdentity=async()=>{
 const email='panokit-lab-'+randomBytes(8).toString('hex')+'@example.com';
 const password=randomBytes(24).toString('hex')+'Aa1!';
 const created=await admin.auth.admin.createUser({email,password,email_confirm:true});
 assert.ok(!created.error,'local fixture user creation');
 const client=createClient(base.origin,anonKey,options);
 const result=await client.auth.signInWithPassword({email,password});
 assert.ok(!result.error&&result.data.session,'local fixture authentication');
 return {uid:created.data.user.id,token:result.data.session.access_token,client};
};
const G={uid:user.data.user.id,token:auth.data.session.access_token,client:guest};
const W=await makeIdentity();
const X=await makeIdentity();
const scopes=new Map([[G.uid,{uid:G.uid,role:'guest',order:'a',active:true}],[W.uid,{uid:W.uid,role:'workshop',order:'a',factory:'f1',active:true}]]);
const docs=new Map(),grants=new Map();
const time=1000;
const add=async(id,kind,order='a',factory='f1',state='ready',retainUntil=2000)=>{
 const payload=Buffer.from('%PDF-1.7\nSYNTHETIC '+id+'\n%%EOF\n');
 const objectKey='fixture/'+id+'.pdf';
 const uploaded=await admin.storage.from(bucket).upload(objectKey,payload,{contentType:'application/pdf',upsert:false});
 assert.ok(!uploaded.error,'fixture upload failed');
 docs.set(id,{id,kind,order,factory,state,retainUntil,generation:1,key:objectKey,digest:digest(payload),size:payload.length});
};
for(const [id,kind,order,factory,state,until] of [
 ['logo','logo'],['bat','bat'],['preview','production_preview'],['invoice','invoice'],
 ['foreign-logo','logo','b'],['foreign-preview','production_preview','b'],
 ['wrong-factory','production_preview','a','f2'],
 ['no-grant','logo'],['expired-grant','logo'],['revoked-grant','logo'],
 ['quarantine','logo','a','f1','quarantine'],['revoked','logo','a','f1','revoked'],
 ['expired-doc','logo','a','f1','ready',1000],['stale-generation','bat'],
 ['bad-digest','logo'],['race','logo']])await add(id,kind,order,factory,state,until);
const grant=(uid,id,overrides={})=>grants.set(uid+':'+id,{uid,doc:id,generation:1,expires:2000,revoked:false,...overrides});
for(const id of ['logo','bat','preview','invoice','foreign-logo','expired-grant','revoked-grant','quarantine','revoked','expired-doc','stale-generation','bad-digest','race'])grant(G.uid,id);
for(const id of ['preview','logo','bat','invoice','foreign-preview','wrong-factory'])grant(W.uid,id);
grant(X.uid,'logo');
grant(G.uid,'expired-grant',{expires:time});
grant(G.uid,'revoked-grant',{revoked:true});
docs.get('stale-generation').generation=2;
docs.get('bad-digest').digest='0'.repeat(64);
let requests=0;
let race=false;
const mediator=createDocumentReadLab({
 verifyIdentity:async token=>{const r=await anon.auth.getUser(token);return r.error?null:r.data.user?.id;},
 lookupScope:uid=>scopes.get(uid),lookupDocument:id=>docs.get(id),lookupGrant:(uid,id)=>grants.get(uid+':'+id),
 now:()=>time,
 download:async objectKey=>{requests++;const b=await download(admin,objectKey);if(race){grant(G.uid,'race',{revoked:true});}return b;}
});
let checked=0;
async function allowed(name,identity,id){
 const before=requests,r=await mediator(identity.token,id);
 assert.equal(r.status,'allowed',name);assert.equal(requests,before+1,name);
 assert.equal(digest(r.bytes),docs.get(id).digest,name);
 assert.deepEqual(Object.keys(r).sort(),['bytes','mime','status'],name);
 checked++;console.log('SERVER_ACCESS_LAB_PASS',name);
}
async function refused(name,identity,id,readExpected=false){
 const before=requests,r=await mediator(identity.token,id);
 assert.deepEqual(r,{status:'denied'},name);
 assert.equal(requests,before+(readExpected?1:0),name);
 checked++;console.log('SERVER_ACCESS_LAB_PASS',name);
}
await allowed('guest-logo',G,'logo');
await allowed('guest-bat',G,'bat');
await allowed('workshop-assigned-preview',W,'preview');
await refused('workshop-misassigned-logo',W,'logo');
await refused('workshop-misassigned-bat',W,'bat');
await refused('workshop-misassigned-invoice',W,'invoice');
await refused('guest-misassigned-preview',G,'preview');
await refused('guest-misassigned-invoice',G,'invoice');
await refused('guest-foreign-order',G,'foreign-logo');
await refused('workshop-foreign-order',W,'foreign-preview');
await refused('workshop-wrong-factory',W,'wrong-factory');
await refused('missing-entitlement',G,'no-grant');
await refused('expired-entitlement',G,'expired-grant');
await refused('revoked-entitlement',G,'revoked-grant');
await refused('quarantine',G,'quarantine');
await refused('revoked-document',G,'revoked');
await refused('expired-document',G,'expired-doc');
await refused('authenticated-without-server-scope',X,'logo');
await refused('invalid-token',{token:'invalid-fixture-token'},'logo');
await refused('caller-cannot-select-storage-path',G,'fixture/logo.pdf');
await refused('stale-generation',G,'stale-generation');
await refused('digest-mismatch',G,'bad-digest',true);
race=true;
await refused('revocation-during-download',G,'race',true);
race=false;
assert.equal(await download(W.client,'fixture/preview.pdf'),null);
checked++;console.log('SERVER_ACCESS_LAB_PASS','direct-storage-access-remains-denied');
assert.equal(checked,24);
console.log('A3_SERVER_DOCUMENT_ACCESS_LAB_PASS',checked);

// HTTP integration LAB: actual NestJS transport + already-qualified mediator.
// Deliberately not registered in AppModule. No hosted access or RLS changes.
await import('reflect-metadata');
const {Controller,Get,Req,Res,Module}=await import('@nestjs/common');
const {NestFactory}=await import('@nestjs/core');
// Optional bounded HTTP admission for the isolated LAB. Global per-instance
// quota only; no IP/token keyed state, no distributed limit claim.
function createHttpLabModule(readDocument,limits=null){
 let inflight=0,windowStart=null,used=0;
 const emit=event=>{if(limits)limits.audit(event);};
 const admit=()=>{
  if(!limits)return 'ok';
  const now=limits.now();
  if(windowStart===null||now-windowStart>=limits.windowMs){windowStart=now;used=0;}
  if(used>=limits.maxRequests)return 'rate';
  used++;
  if(inflight>=limits.maxInflight)return 'busy';
  return 'ok';
 };
 async function boundedRead(token,id){
  if(!limits)return await readDocument(token,id);
  inflight++;
  const work=Promise.resolve().then(()=>readDocument(token,id)).catch(()=>({status:'internal'})).finally(()=>{inflight--;});
  let timer;
  try{return await Promise.race([work,new Promise(resolve=>{timer=setTimeout(()=>resolve({status:'timeout'}),limits.deadlineMs);})]);}
  finally{clearTimeout(timer);}
 }

class DocumentHttpLabController {
 async read(req,res){
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  const deny=()=>{emit('denied');return res.status(404).json({error:'not_found'});};
  const admission=admit();
  if(admission!=='ok'){
   emit(admission);
   res.setHeader('Retry-After',String(Math.max(1,Math.ceil(limits.windowMs/1000))));
   return res.status(429).json({error:'busy'});
  }
  if(limits&&(req.headers['transfer-encoding']!==undefined||
     (req.headers['content-length']!==undefined&&req.headers['content-length']!=='0')))return deny();
  const raw=req.rawHeaders??[];
  const authCount=raw.filter((v,i)=>i%2===0&&v.toLowerCase()==='authorization').length;
  const auth=req.headers.authorization;
  if(req.method!=='GET'||req.originalUrl.includes('?')||authCount!==1||
    typeof auth!=='string'||auth.length>8192||!/^Bearer [A-Za-z0-9._~-]+$/.test(auth))return deny();
  const id=req.params.id;
  const result=await boundedRead(auth.slice(7),id);
  if(limits&&(result?.status==='rate'||result?.status==='busy')){
   emit(result.status);
   res.setHeader('Retry-After',String(Math.max(1,Math.ceil(limits.windowMs/1000))));
   return res.status(429).json({error:'busy'});
  }
  if(limits&&(result?.status==='timeout'||result?.status==='internal')){
   emit(result.status);return res.status(503).json({error:'unavailable'});
  }
  if(result?.status!=='allowed')return deny();
  if(limits&&(!Buffer.isBuffer(result.bytes)||result.bytes.length<1||result.bytes.length>limits.maxBytes)){
   emit('size');return res.status(503).json({error:'unavailable'});
  }
  emit('allowed');
  res.setHeader('Content-Type','application/pdf');
  res.setHeader('Content-Disposition','attachment; filename="document.pdf"');
  return res.status(200).send(result.bytes);
 }
}
Controller('lab/documents')(DocumentHttpLabController);
const descriptor=Object.getOwnPropertyDescriptor(DocumentHttpLabController.prototype,'read');
Get(':id')(DocumentHttpLabController.prototype,'read',descriptor);
Req()(DocumentHttpLabController.prototype,'read',0);
Res()(DocumentHttpLabController.prototype,'read',1);
class DocumentHttpLabModule {}
Module({controllers:[DocumentHttpLabController]})(DocumentHttpLabModule);
return DocumentHttpLabModule;
}
const nest=await NestFactory.create(createHttpLabModule(mediator),{logger:false,bodyParser:false,abortOnError:false});
let httpChecked=0;
try{
 await nest.listen(0,'127.0.0.1');
 const address=nest.getHttpServer().address();
 assert.equal(address.address,'127.0.0.1');
 const origin='http://127.0.0.1:'+address.port;
 const hit=async(id,token,options={})=>fetch(origin+'/lab/documents/'+id,{
  redirect:'error',signal:AbortSignal.timeout(10000),method:options.method??'GET',
  headers:{...(token?{Authorization:'Bearer '+token}:{}),...options.headers}
 });
 const mark=name=>{httpChecked++;console.log('NEST_DOCUMENT_HTTP_PASS',name);};
 const positive=async(name,id,identity)=>{
  const before=requests,r=await hit(id,identity.token);
  assert.equal(r.status,200,name);
  assert.equal(r.headers.get('content-type'),'application/pdf',name);
  assert.equal(r.headers.get('cache-control'),'private, no-store',name);
  assert.equal(r.headers.get('x-content-type-options'),'nosniff',name);
  assert.equal(r.headers.get('content-disposition'),'attachment; filename="document.pdf"',name);
  assert.equal(digest(Buffer.from(await r.arrayBuffer())),docs.get(id).digest,name);
  assert.equal(requests,before+1,name);mark(name);
 };
 const negative=async(name,id,token,options={},reads=0)=>{
  const before=requests,r=await hit(id,token,options);
  assert.equal(r.status,404,name);
  assert.equal(r.headers.get('cache-control'),'private, no-store',name);
  assert.equal(r.headers.get('x-content-type-options'),'nosniff',name);
  assert.deepEqual(await r.json(),{error:'not_found'},name);
  assert.equal(requests,before+reads,name);mark(name);
 };
 await positive('guest-logo','logo',G);
 await positive('guest-bat','bat',G);
 await positive('workshop-preview','preview',W);
 await negative('missing-bearer','logo');
 await negative('invalid-bearer','logo','invalid-fixture-token');
 await negative('workshop-logo','logo',W.token);
 await negative('foreign-order','foreign-logo',G.token);
 await negative('wrong-factory','wrong-factory',W.token);
 await negative('invoice','invoice',G.token);
 await negative('missing-scope','logo',X.token,{headers:{'x-role':'guest','x-order':'a'}});
 await negative('unknown-document','does-not-exist',G.token);
 await negative('query-spoof','logo?role=workshop',G.token);
 await negative('stale-generation','stale-generation',G.token);
 await negative('revoked-entitlement','revoked-grant',G.token);
 await negative('digest-mismatch','bad-digest',G.token,{},1);
 grant(G.uid,'race');race=true;
 try{await negative('revocation-during-read','race',G.token,{},1);}finally{race=false;}
 const headBefore=requests,head=await hit('logo',G.token,{method:'HEAD'});
 assert.equal(head.status,404);assert.equal((await head.arrayBuffer()).byteLength,0);
 assert.equal(requests,headBefore);mark('head-denied');
 assert.equal(httpChecked,17);
 console.log('A3_NEST_DOCUMENT_HTTP_LAB_PASS',httpChecked);
}finally{await nest.close();}


// Persistent ACL contract LAB: SQLite file, synthetic metadata only.
// No PostgreSQL/RLS migration or hosted project access. One joined statement
// per snapshot; revisions detect committed update/regrant between reads.
const {DatabaseSync}=await import('node:sqlite');
const aclFs=await import('node:fs/promises');
const aclPath=await import('node:path');
const aclOs=await import('node:os');
const aclDir=await aclFs.mkdtemp(aclPath.join(aclOs.tmpdir(),'panokit-acl-lab-'));
const aclFile=aclPath.join(aclDir,'permissions.sqlite');
let aclDb,aclWriter;
let persistenceChecked=0;
const aclMark=(name)=>{persistenceChecked++;console.log('PERSISTENCE_ACL_PASS',name);};
try{
 assert.equal((await aclFs.stat(aclDir)).mode&0o777,0o700);
 aclDb=new DatabaseSync(aclFile);
 aclDb.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=1000;');
 aclDb.exec('CREATE TABLE scopes(uid TEXT PRIMARY KEY, payload TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0)) STRICT; CREATE TABLE docs(id TEXT PRIMARY KEY, payload TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0)) STRICT; CREATE TABLE grants(uid TEXT NOT NULL REFERENCES scopes(uid), doc TEXT NOT NULL REFERENCES docs(id), payload TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0), PRIMARY KEY(uid,doc)) STRICT;');
 const insertScope=aclDb.prepare('INSERT INTO scopes(uid,payload) VALUES (?,?)');
 const insertDoc=aclDb.prepare('INSERT INTO docs(id,payload) VALUES (?,?)');
 const insertGrant=aclDb.prepare('INSERT INTO grants(uid,doc,payload) VALUES (?,?,?)');
 aclDb.exec('BEGIN');
 for(const [uid,s] of scopes)insertScope.run(uid,JSON.stringify(s));
 for(const [id,d] of docs)insertDoc.run(id,JSON.stringify(d));
 for(const g of grants.values())if(scopes.has(g.uid))insertGrant.run(g.uid,g.doc,JSON.stringify(g));
 aclDb.exec('COMMIT');
 aclDb.close();aclDb=new DatabaseSync(aclFile);
 aclDb.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=1000;');
 aclWriter=new DatabaseSync(aclFile);
 aclWriter.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=1000;');
 const query=aclDb.prepare('SELECT s.payload AS scope,d.payload AS document,g.payload AS entitlement,s.revision AS sr,d.revision AS dr,g.revision AS gr FROM scopes s JOIN grants g ON g.uid=s.uid JOIN docs d ON d.id=g.doc WHERE s.uid=? AND d.id=?');
 const lookupSnapshot=async(uid,id)=>query.get(uid,id)??null;
 const setGrant=(uid,id,payload)=>aclWriter.prepare('UPDATE grants SET payload=?,revision=revision+1 WHERE uid=? AND doc=?').run(JSON.stringify(payload),uid,id);
 const originalLogo=grants.get(G.uid+':logo');
 const originalBat=grants.get(G.uid+':bat');
 const denied=()=>({status:'denied'});
 // Per-call closures keep independent requests isolated. The existing guard
 // remains the sole role/category/order decision. The second joined snapshot
 // must match byte-for-byte including revisions before any bytes are returned.
 function persistentRead({snapshot,readObject,identity}){
  return async(token,id)=>{
   try{
    if(typeof token!=='string'||!token||typeof id!=='string'||!(/^[a-z0-9-]{1,64}$/).test(id))return denied();
    const uid=await identity(token);
    if(typeof uid!=='string'||!uid)return denied();
    const first=await snapshot(uid,id);
    if(!first)return denied();
    const fingerprint=JSON.stringify(first);
    const s=JSON.parse(first.scope),d=JSON.parse(first.document),g=JSON.parse(first.entitlement);
    const read=createDocumentReadLab({
     verifyIdentity:async value=>value===token?uid:null,
     lookupScope:who=>who===uid?s:null,
     lookupDocument:doc=>doc===id?d:null,
     lookupGrant:(who,doc)=>who===uid&&doc===id?g:null,
     now:()=>time,
     download:async objectKey=>{
      const bytes=await readObject(objectKey);
      const last=await snapshot(uid,id);
      if(!last||JSON.stringify(last)!==fingerprint)return null;
      return bytes;
     }
    });
    return await read(token,id);
   }catch{return denied();}
  };
 }
 const identify=async token=>{const r=await anon.auth.getUser(token);return r.error?null:r.data.user?.id;};
 let aclReads=0;
 const objectRead=async key=>{aclReads++;return await download(admin,key);};
 const makeRead=(overrides={})=>persistentRead({snapshot:lookupSnapshot,readObject:objectRead,identity:identify,...overrides});
 const normal=makeRead();
 async function permit(name,who,id,read=normal){
  const before=aclReads,r=await read(who.token,id);
  assert.equal(r.status,'allowed',name);assert.equal(aclReads,before+1,name);
  assert.equal(digest(r.bytes),docs.get(id).digest,name);aclMark(name);
 }
 async function reject(name,who,id,read=normal,reads=0){
  const before=aclReads,r=await read(who.token,id);
  assert.deepEqual(r,{status:'denied'},name);assert.equal(aclReads,before+reads,name);aclMark(name);
 }
 await permit('reopened-database-guest-logo',G,'logo');
 await permit('guest-bat',G,'bat');
 await permit('workshop-assigned-preview',W,'preview');
 await reject('wrong-category',W,'logo');
 await reject('foreign-order',G,'foreign-logo');
 await reject('wrong-factory',W,'wrong-factory');
 await reject('missing-grant',G,'no-grant');
 await reject('no-scope',X,'logo');
 await reject('invalid-token',{token:'invalid-fixture-token'},'logo');
 await reject('stale-generation',G,'stale-generation');
 setGrant(G.uid,'logo',{...originalLogo,revoked:true});
 await reject('committed-revocation',G,'logo');
 setGrant(G.uid,'logo',originalLogo);
 await reject('revocation-during-read',G,'logo',makeRead({readObject:async key=>{
  const b=await objectRead(key);setGrant(G.uid,'logo',{...originalLogo,revoked:true});return b;
 }}),1);
 setGrant(G.uid,'logo',originalLogo);
 await reject('revoke-regrant-aba-during-read',G,'logo',makeRead({readObject:async key=>{
  const b=await objectRead(key);setGrant(G.uid,'logo',{...originalLogo,revoked:true});setGrant(G.uid,'logo',originalLogo);return b;
 }}),1);
 await reject('first-snapshot-failure',G,'logo',makeRead({snapshot:async()=>{throw Error('synthetic database unavailable');}}));
 let snapshots=0;
 await reject('second-snapshot-failure',G,'logo',makeRead({snapshot:async(uid,id)=>{
  if(++snapshots===2)throw Error('synthetic database unavailable');return await lookupSnapshot(uid,id);
 }}),1);
 const concurrent=await Promise.all([normal(G.token,'bat'),normal(W.token,'preview'),normal(W.token,'bat'),normal(X.token,'logo')]);
 assert.deepEqual(concurrent.map(r=>r.status),['allowed','allowed','denied','denied']);
 assert.equal(digest(concurrent[0].bytes),docs.get('bat').digest);
 assert.equal(digest(concurrent[1].bytes),docs.get('preview').digest);aclMark('concurrent-requests-isolated');
 aclWriter.exec('BEGIN IMMEDIATE');
 try{
  setGrant(G.uid,'bat',{...originalBat,revoked:true});
  await permit('uncommitted-write-invisible',G,'bat');
 }finally{aclWriter.exec('ROLLBACK');}
 await permit('rollback-preserves-entitlement',G,'bat');

 // Same controller factory, different server-owned adapter. The fault hooks
 // are selected only by this test harness, never by request data.
 let activeRead=normal;
 const httpAcl=await NestFactory.create(createHttpLabModule((token,id)=>activeRead(token,id)),{logger:false,bodyParser:false,abortOnError:false});
 let httpAclChecked=0;
 try{
  await httpAcl.listen(0,'127.0.0.1');
  const addr=httpAcl.getHttpServer().address();
  assert.equal(addr.address,'127.0.0.1');
  const url='http://127.0.0.1:'+addr.port+'/lab/documents/';
  const hit=(id,token,options={})=>fetch(url+id,{method:options.method??'GET',redirect:'error',signal:AbortSignal.timeout(10000),headers:{...(token?{Authorization:'Bearer '+token}:{}),...options.headers}});
  const mark=name=>{httpAclChecked++;console.log('HTTP_PERSISTENT_ACL_PASS',name);};
  const headers=(r,name)=>{
   assert.equal(r.headers.get('cache-control'),'private, no-store',name);
   assert.equal(r.headers.get('x-content-type-options'),'nosniff',name);
  };
  const success=async(r,id,name)=>{
   assert.equal(r.status,200,name);headers(r,name);
   assert.equal(r.headers.get('content-type'),'application/pdf',name);
   assert.equal(r.headers.get('content-disposition'),'attachment; filename="document.pdf"',name);
   assert.equal(digest(Buffer.from(await r.arrayBuffer())),docs.get(id).digest,name);
  };
  const failure=async(r,name)=>{
   assert.equal(r.status,404,name);headers(r,name);
   assert.equal(r.headers.get('content-disposition'),null,name);
   assert.deepEqual(await r.json(),{error:'not_found'},name);
  };
  const yes=async(name,id,who)=>{
   const before=aclReads;await success(await hit(id,who.token),id,name);
   assert.equal(aclReads,before+1,name);mark(name);
  };
  const no=async(name,id,token,options={},reads=0)=>{
   const before=aclReads;await failure(await hit(id,token,options),name);
   assert.equal(aclReads,before+reads,name);mark(name);
  };
  await yes('guest-logo','logo',G);
  await yes('guest-bat','bat',G);
  await yes('workshop-preview','preview',W);
  await no('missing-bearer','logo');
  await no('invalid-bearer','logo','invalid-fixture-token');
  await no('wrong-role','logo',W.token);
  await no('foreign-order','foreign-logo',G.token);
  await no('wrong-factory','wrong-factory',W.token);
  await no('query-spoof','logo?role=guest',X.token);
  await no('header-spoof','logo',X.token,{headers:{'x-role':'guest','x-order':'a'}});
  setGrant(G.uid,'logo',{...originalLogo,revoked:true});
  await no('committed-revocation','logo',G.token);
  setGrant(G.uid,'logo',originalLogo);
  activeRead=makeRead({readObject:async key=>{
   const b=await objectRead(key);setGrant(G.uid,'logo',{...originalLogo,revoked:true});setGrant(G.uid,'logo',originalLogo);return b;
  }});
  try{await no('revoke-regrant-during-download','logo',G.token,{},1);}finally{activeRead=normal;}
  activeRead=makeRead({snapshot:async()=>{throw Error('synthetic unavailable');}});
  try{await no('snapshot-failure','logo',G.token);}finally{activeRead=normal;}
  let httpSnapshots=0;
  activeRead=makeRead({snapshot:async(uid,id)=>{if(++httpSnapshots===2)throw Error('synthetic unavailable');return await lookupSnapshot(uid,id);}});
  try{await no('second-snapshot-failure','logo',G.token,{},1);}finally{activeRead=normal;}
  const beforeConcurrent=aclReads;
  const responses=await Promise.all([hit('bat',G.token),hit('preview',W.token),hit('bat',W.token),hit('logo',X.token)]);
  await success(responses[0],'bat','concurrent-guest');
  await success(responses[1],'preview','concurrent-workshop');
  await failure(responses[2],'concurrent-wrong-role');
  await failure(responses[3],'concurrent-no-scope');
  assert.equal(aclReads,beforeConcurrent+2);mark('concurrent-isolation');
  const beforeHead=aclReads,head=await hit('logo',G.token,{method:'HEAD'});
  assert.equal(head.status,404);headers(head,'head-denied');assert.equal((await head.arrayBuffer()).byteLength,0);
  assert.equal(aclReads,beforeHead);mark('head-denied');

 // HTTP robustness: actual persistent read path plus deterministic fault
 // injection. Limits are LAB candidates, not production sizing.
 let clock=0,mode='normal',calls=0,robustChecked=0;
 let release,started,settled;
 const events=[];
 const robustRead=async(token,id)=>{
  calls++;
  if(mode==='throw')throw Error('SYNTHETIC_PRIVATE_ERROR');
  if(mode==='oversize')return {status:'allowed',bytes:Buffer.alloc(2000001)};
  if(mode==='hold'){
   started();await new Promise(resolve=>{release=resolve;});
   try{return await normal(token,id);}finally{settled();}
  }
  return await normal(token,id);
 };
 const robust=await NestFactory.create(createHttpLabModule(robustRead,{
  now:()=>clock,windowMs:1000,maxRequests:4,maxInflight:1,deadlineMs:2000,maxBytes:2000000,
  audit:event=>events.push(event)
 }),{logger:false,bodyParser:false,abortOnError:false});
 try{
  await robust.listen(0,'127.0.0.1');
  const addr=robust.getHttpServer().address();assert.equal(addr.address,'127.0.0.1');
  const url='http://127.0.0.1:'+addr.port+'/lab/documents/';
  const hit=(id='logo',token=G.token,headers={})=>fetch(url+id,{redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+token,...headers}});
  const mark=name=>{robustChecked++;console.log('HTTP_ROBUSTNESS_PASS',name);};
  const reset=()=>{clock+=1000;};
  const expect=async(r,status,body,name)=>{
   assert.equal(r.status,status,name);assert.equal(r.headers.get('cache-control'),'private, no-store',name);
   assert.equal(r.headers.get('x-content-type-options'),'nosniff',name);
   if(status===200)assert.equal(digest(Buffer.from(await r.arrayBuffer())),docs.get('logo').digest,name);
   else{assert.deepEqual(await r.json(),body,name);assert.equal(r.headers.get('content-disposition'),null,name);}
   if(status===429)assert.equal(r.headers.get('retry-after'),'1',name);
  };
  const ok=async(name)=>{await expect(await hit(),200,null,name);mark(name);};
  await ok('persistent-read-positive');
  const beforeRate=calls;
  for(let i=0;i<3;i++)await expect(await hit(),200,null,'quota-within-window');
  assert.equal(calls,beforeRate+3);mark('quota-within-window');
  await expect(await hit(),429,{error:'busy'},'rate-denial');
  assert.equal(calls,beforeRate+3);mark('rate-denial-before-adapter');
  reset();await ok('quota-reset');
  reset();const beforeInvalid=calls;
  await expect(await hit('logo?role=guest'),404,{error:'not_found'},'invalid-input');
  assert.equal(calls,beforeInvalid);mark('invalid-input-before-adapter');
  reset();mode='throw';
  await expect(await hit(),503,{error:'unavailable'},'exception-redacted');mark('exception-redacted');
  mode='normal';await ok('exception-releases-slot');
  reset();mode='oversize';
  await expect(await hit(),503,{error:'unavailable'},'oversize');mark('oversize-response-denied');
  mode='normal';await ok('oversize-releases-slot');
  reset();mode='hold';
  const ready=new Promise(resolve=>{started=resolve;});
  const finished=new Promise(resolve=>{settled=resolve;});
  const pending=hit();await ready;
  try{
   const beforeBusy=calls;
   await expect(await hit(),429,{error:'busy'},'concurrent-cap');
   assert.equal(calls,beforeBusy);mark('concurrent-cap');
   await expect(await pending,503,{error:'unavailable'},'deadline');mark('deadline-no-bytes');
   await expect(await hit(),429,{error:'busy'},'slot-retained');
   assert.equal(calls,beforeBusy);mark('timed-out-work-retains-slot');
  }finally{release();await finished;}
  mode='normal';reset();await ok('recovery-after-work-settles');
  assert.deepEqual(new Set(events),new Set(['allowed','rate','denied','internal','size','busy','timeout']));
  assert.ok(events.every(e=>['allowed','rate','denied','internal','size','busy','timeout'].includes(e)));
  mark('audit-enum-only');
  assert.equal(robustChecked,14);
  console.log('A4_HTTP_ROBUSTNESS_LAB_PASS',robustChecked);
 }finally{await robust.close();}


 // Node request/response serverless lifecycle rehearsal. The loopback
 // harness owns the socket; Nest itself never calls listen. No Vercel
 // SDK, build, hosted invocation, or deployment is performed.
 const nodeHttp=await import('node:http');
 function lazyNodeHandler(makeModule,beforeInit=async()=>{}){
  let cached,app,attempts=0;
  const initialize=()=>{
   if(!cached){
    cached=(async()=>{
     attempts++;
     await beforeInit();
     let candidate;
     try{
      candidate=await NestFactory.create(makeModule(),{logger:false,bodyParser:false,abortOnError:false});
      await candidate.init();
      assert.equal(candidate.getHttpServer().listening,false);
      app=candidate;
      return candidate.getHttpAdapter().getInstance();
     }catch(error){if(candidate)await candidate.close();throw error;}
    })().catch(error=>{cached=undefined;throw error;});
   }
   return cached;
  };
  return {
   async handle(req,res){
    let handler;
    try{handler=await initialize();}
    catch{
     res.statusCode=503;res.setHeader('Cache-Control','private, no-store');
     res.setHeader('X-Content-Type-Options','nosniff');
     res.setHeader('Content-Type','application/json');
     res.end(JSON.stringify({error:'unavailable'}));return;
    }
    if(!res.destroyed)handler(req,res);
   },
   attempts:()=>attempts,
   listening:()=>app?.getHttpServer().listening??false,
   async close(){if(cached)try{await cached;}catch{}if(app)await app.close();}
  };
 }
 const adapters=[],servers=[];
 const mount=async adapter=>{
  adapters.push(adapter);
  const server=nodeHttp.createServer((req,res)=>{void adapter.handle(req,res);});
  servers.push(server);
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  assert.equal(server.address().address,'127.0.0.1');
  const url='http://127.0.0.1:'+server.address().port+'/lab/documents/';
  return (id,token,opts={})=>fetch(url+id,{redirect:'error',signal:AbortSignal.timeout(10000),method:opts.method??'GET',headers:{...(token?{Authorization:'Bearer '+token}:{}),...opts.headers}});
 };
 let serverlessChecked=0;
 const slMark=name=>{serverlessChecked++;console.log('SERVERLESS_NODE_LAB_PASS',name);};
 const slYes=async(r,id)=>{
  assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'private, no-store');
  assert.equal(r.headers.get('x-content-type-options'),'nosniff');
  assert.equal(r.headers.get('content-type'),'application/pdf');
  assert.equal(digest(Buffer.from(await r.arrayBuffer())),docs.get(id).digest);
 };
 const slNo=async(r,status=404,body={error:'not_found'})=>{
  assert.equal(r.status,status);assert.equal(r.headers.get('cache-control'),'private, no-store');
  assert.equal(r.headers.get('x-content-type-options'),'nosniff');
  assert.equal(r.headers.get('content-disposition'),null);assert.deepEqual(await r.json(),body);
 };
 try{
  const first=lazyNodeHandler(()=>createHttpLabModule(normal));
  const request=await mount(first);
  assert.equal(first.attempts(),0);slMark('lazy-before-first-request');
  const before=aclReads;
  const cold=await Promise.all([request('logo',G.token),request('preview',W.token),request('logo',W.token)]);
  await slYes(cold[0],'logo');await slYes(cold[1],'preview');await slNo(cold[2]);
  assert.equal(first.attempts(),1);assert.equal(aclReads,before+2);slMark('single-flight-concurrent-cold-start');
  assert.equal(first.listening(),false);slMark('nest-no-listen');
  await slYes(await request('bat',G.token),'bat');assert.equal(first.attempts(),1);slMark('warm-reuse');
  await slNo(await request('logo',X.token,{headers:{'x-role':'guest','x-order':'a'}}));slMark('warm-identity-isolation');
  setGrant(G.uid,'logo',{...originalLogo,revoked:true});
  try{await slNo(await request('logo',G.token));slMark('warm-revocation-not-cached');}finally{setGrant(G.uid,'logo',originalLogo);}
  const head=await request('logo',G.token,{method:'HEAD'});
  assert.equal(head.status,404);assert.equal((await head.arrayBuffer()).byteLength,0);slMark('head-denied');
  let failOnce=true;
  const retry=lazyNodeHandler(()=>createHttpLabModule(normal),async()=>{if(failOnce){failOnce=false;throw Error('SYNTHETIC_PRIVATE_BOOT_ERROR');}});
  const retryRequest=await mount(retry);
  await slNo(await retryRequest('logo',G.token),503,{error:'unavailable'});assert.equal(retry.attempts(),1);slMark('cold-failure-redacted');
  await slYes(await retryRequest('logo',G.token),'logo');assert.equal(retry.attempts(),2);slMark('failed-bootstrap-retry');
  const quota=()=>({now:()=>0,windowMs:1000,maxRequests:1,maxInflight:1,deadlineMs:2000,maxBytes:2000000,audit:()=>{}});
  const instanceA=lazyNodeHandler(()=>createHttpLabModule(normal,quota()));
  const instanceB=lazyNodeHandler(()=>createHttpLabModule(normal,quota()));
  const a=await mount(instanceA),b=await mount(instanceB);
  await slYes(await a('logo',G.token),'logo');
  await slNo(await a('logo',G.token),429,{error:'busy'});slMark('warm-instance-quota-retained');
  await slYes(await b('logo',G.token),'logo');
  assert.equal(instanceA.attempts(),1);assert.equal(instanceB.attempts(),1);slMark('separate-instance-quota-not-distributed');
  assert.ok(adapters.every(x=>!x.listening()));slMark('all-nest-instances-no-listen');
  assert.equal(serverlessChecked,12);
  console.log('A4_SERVERLESS_NODE_LAB_PASS',serverlessChecked);
 }finally{
  for(const server of servers)await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  for(const adapter of adapters)await adapter.close();
 }
 console.log('A4_SERVERLESS_NODE_CLEANUP_PASS');


 // Shared admission contract LAB: two independent Nest instances and two
 // connections to one disposable SQLite file. NOT a distributed service.
 // No hosted DB, network quota provider, RLS mutation or production config.
 adapters.length=0;servers.length=0;
 const quotaFile=aclPath.join(aclDir,'quota.sqlite');
 let qa,qb;
 let quotaChecked=0;
 const qmark=name=>{quotaChecked++;console.log('SHARED_QUOTA_PASS',name);};
 let qclock=0,qmode='normal',qreads=0,qrelease,qstarted,qsettled;
 const quotaOptions={windowMs:1000,maxRequests:2,maxInflight:1};
 function sharedPort(db,clock){
  const {windowMs,maxRequests,maxInflight}=quotaOptions;
  const state=db.prepare('SELECT window_start,used FROM quota_state WHERE id=1');
  const reset=db.prepare('UPDATE quota_state SET window_start=?,used=0 WHERE id=1');
  const increment=db.prepare('UPDATE quota_state SET used=used+1 WHERE id=1');
  const active=db.prepare('SELECT count(*) AS n FROM quota_claims');
  const insert=db.prepare('INSERT INTO quota_claims(id) VALUES (?)');
  const remove=db.prepare('DELETE FROM quota_claims WHERE id=?');
  function acquire(){
   let tx=false;
   try{
    db.exec('BEGIN IMMEDIATE');tx=true;
    const t=clock(),row=state.get();
    if(!row||!Number.isSafeInteger(t)||t<row.window_start)throw Error('invalid quota clock');
    let used=row.used;
    if(t-row.window_start>=windowMs){reset.run(t);used=0;}
    let answer;
    if(used>=maxRequests)answer={status:'rate'};
    else if(active.get().n>=maxInflight)answer={status:'busy'};
    else{
     const id=randomBytes(16).toString('hex');
     insert.run(id);increment.run();answer={status:'ok',id};
    }
    db.exec('COMMIT');tx=false;return answer;
   }catch{
    if(tx)try{db.exec('ROLLBACK');}catch{}
    return {status:'internal'};
   }
  }
  return {acquire,release:id=>remove.run(id),active:()=>active.get().n,state:()=>state.get()};
 }
 function gated(port,read){
  return async(token,id)=>{
   const claim=port.acquire();
   if(claim.status!=='ok')return claim;
   let result;
   try{result=await read(token,id);}
   catch{result={status:'internal'};}
   try{port.release(claim.id);}
   catch{return {status:'internal'};}
   return result;
  };
 }
 const work=async(token,id)=>{
  qreads++;
  if(qmode==='throw')throw Error('SYNTHETIC_PRIVATE_QUOTA_ERROR');
  if(qmode==='hold'){
   qstarted();await new Promise(resolve=>{qrelease=resolve;});
   try{return await normal(token,id);}finally{qsettled();}
  }
  return await normal(token,id);
 };
 const instanceLimits=()=>({now:()=>qclock,windowMs:1000,maxRequests:100,maxInflight:4,deadlineMs:2000,maxBytes:2000000,audit:()=>{}});
 try{
  qa=new DatabaseSync(quotaFile);
  qa.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=1000; CREATE TABLE quota_state(id INTEGER PRIMARY KEY CHECK(id=1),window_start INTEGER NOT NULL,used INTEGER NOT NULL CHECK(used>=0)) STRICT; INSERT INTO quota_state VALUES(1,0,0); CREATE TABLE quota_claims(id TEXT PRIMARY KEY) STRICT;');
  qb=new DatabaseSync(quotaFile);qb.exec('PRAGMA busy_timeout=1000;');
  const pa=sharedPort(qa,()=>qclock),pb=sharedPort(qb,()=>qclock);
  const a=await mount(lazyNodeHandler(()=>createHttpLabModule(gated(pa,work),instanceLimits())));
  const b=await mount(lazyNodeHandler(()=>createHttpLabModule(gated(pb,work),instanceLimits())));
  await slYes(await a('logo',G.token),'logo');qmark('first-instance-admitted');
  await slYes(await b('preview',W.token),'preview');qmark('second-instance-shares-budget');
  const beforeRate=qreads;
  await slNo(await a('logo',G.token),429,{error:'busy'});
  await slNo(await b('preview',W.token),429,{error:'busy'});
  assert.equal(qreads,beforeRate);assert.equal(pa.state().used,2);qmark('global-quota-no-extra-read');
  const cold=await mount(lazyNodeHandler(()=>createHttpLabModule(gated(pb,work),instanceLimits())));
  await slNo(await cold('logo',G.token),429,{error:'busy'});
  assert.equal(qreads,beforeRate);qmark('cold-instance-cannot-reset-budget');
  qclock=1000;await slYes(await b('preview',W.token),'preview');qmark('window-reset-shared');
  qclock=2000;qmode='hold';
  const ready=new Promise(resolve=>{qstarted=resolve;});
  const finished=new Promise(resolve=>{qsettled=resolve;});
  const pending=a('logo',G.token);await ready;
  try{
   const beforeBusy=qreads;
   await slNo(await b('preview',W.token),429,{error:'busy'});
   assert.equal(qreads,beforeBusy);assert.equal(pb.active(),1);qmark('global-concurrency-cap');
   await slNo(await pending,503,{error:'unavailable'});qmark('timeout-no-bytes');
   qclock=3000;
   await slNo(await b('preview',W.token),429,{error:'busy'});
   assert.equal(qreads,beforeBusy);assert.equal(pb.active(),1);qmark('lease-survives-timeout-and-window-reset');
  }finally{qrelease();await finished;}
  qmode='normal';await slYes(await b('preview',W.token),'preview');assert.equal(pa.active(),0);qmark('settled-work-releases-lease');
  qclock=4000;qmode='throw';
  await slNo(await a('logo',G.token),503,{error:'unavailable'});assert.equal(pb.active(),0);qmark('exception-releases-shared-lease');
  qmode='normal';await slYes(await b('preview',W.token),'preview');qmark('recovery-after-exception');
  qclock=3000;const beforeBack=qreads;
  await slNo(await a('logo',G.token),503,{error:'unavailable'});
  assert.equal(qreads,beforeBack);qmark('backward-clock-fails-closed');
  qclock=5000;qb.close();qb=null;
  const beforeDown=qreads;
  await slNo(await b('preview',W.token),503,{error:'unavailable'});
  assert.equal(qreads,beforeDown);qmark('quota-store-failure-fails-closed');
  await slYes(await a('logo',G.token),'logo');qmark('independent-connection-still-healthy');
  assert.equal(quotaChecked,14);
  console.log('A4_SHARED_QUOTA_LAB_PASS',quotaChecked);
 }finally{
  for(const server of servers)await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  for(const adapter of adapters)await adapter.close();
  try{qb?.close();}finally{qa?.close();}
 }
 console.log('A4_SHARED_QUOTA_CLEANUP_PASS');


 // Crash recovery LAB: a supervisor owns exact child handles. Only an observed
 // child exit permits reclamation; elapsed time, PID probing and client input
 // are never sufficient. No distributed failure detector or hosted DB.
 const {spawn}=await import('node:child_process');
 const crashFile=aclPath.join(aclDir,'crash-quota.sqlite');
 const supervisor=new DatabaseSync(crashFile);
 let crashChecked=0;
 const crashMark=name=>{crashChecked++;console.log('CRASH_QUOTA_PASS',name);};
 const workers=new Map();
 const childSource=[
  "import {DatabaseSync} from 'node:sqlite';",
  "const [file,owner,claim,mode]=process.argv.slice(1);",
  "const db=new DatabaseSync(file);db.exec('PRAGMA busy_timeout=1000;');",
  "db.exec('BEGIN IMMEDIATE');",
  "const current=db.prepare('SELECT count(*) AS n FROM claims').get().n;",
  "if(current){db.exec('ROLLBACK');console.log('BUSY');db.close();process.exit(0);}",
  "db.prepare('INSERT INTO claims(id,owner) VALUES (?,?)').run(claim,owner);",
  "if(mode==='uncommitted'){console.log('UNCOMMITTED');setInterval(()=>{},1000);}",
  "else{db.exec('COMMIT');console.log('CLAIMED');setInterval(()=>{},1000);}"
 ].join('\n');
 function launch(mode='committed'){
  const owner=randomBytes(16).toString('hex'),claim=randomBytes(16).toString('hex');
  // Only fixed local synthetic source and arguments; no inherited service keys.
  const child=spawn(process.execPath,['--input-type=module','-e',childSource,crashFile,owner,claim,mode],{stdio:['ignore','pipe','pipe'],env:{},shell:false});
  const record={owner,claim,child,exited:false};
  workers.set(owner,record);
  record.exit=new Promise((resolve,reject)=>{
   child.once('error',reject);
   child.once('exit',(code,signal)=>{record.exited=true;resolve({code,signal});});
  });
  // Keep failure promises handled even before the harness awaits them.
  record.exit.catch(()=>{});
  record.ready=new Promise((resolve,reject)=>{
   let output='';
   const timer=setTimeout(()=>{cleanup();reject(Error('child readiness timeout'));},5000);
   function cleanup(){clearTimeout(timer);child.stdout.off('data',data);child.off('exit',early);child.off('error',fail);}
   function data(chunk){
    output+=chunk.toString();
    const line=output.split('\n')[0].trim();
    if(output.includes('\n')&&['CLAIMED','BUSY','UNCOMMITTED'].includes(line)){cleanup();resolve(line);}
   }
   function early(){cleanup();reject(Error('child exited before readiness'));}
   function fail(e){cleanup();reject(e);}
   child.stdout.on('data',data);child.once('exit',early);child.once('error',fail);
  });
  record.ready.catch(()=>{});
  return record;
 }
 const countClaims=()=>supervisor.prepare('SELECT count(*) AS n FROM claims').get().n;
 function recover(owner){
  const record=workers.get(owner);
  if(!record||!record.exited)return {status:'denied',removed:0};
  let tx=false;
  try{
   supervisor.exec('BEGIN IMMEDIATE');tx=true;
   const removed=Number(supervisor.prepare('DELETE FROM claims WHERE id=? AND owner=?').run(record.claim,record.owner).changes);
   supervisor.exec('COMMIT');tx=false;
   return {status:'ok',removed};
  }catch{
   if(tx)try{supervisor.exec('ROLLBACK');}catch{}
   return {status:'internal',removed:0};
  }
 }
 async function terminate(record){
  if(!record.exited)record.child.kill('SIGKILL');
  const result=await record.exit;
  assert.equal(result.signal,'SIGKILL');
 }
 try{
  supervisor.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=1000; CREATE TABLE claims(id TEXT PRIMARY KEY,owner TEXT NOT NULL UNIQUE) STRICT;');
  const first=launch();
  assert.equal(await first.ready,'CLAIMED');assert.equal(countClaims(),1);crashMark('real-child-committed-claim');
  assert.deepEqual(recover(first.owner),{status:'denied',removed:0});crashMark('live-owner-not-reclaimed');
  assert.deepEqual(recover('unknown-owner'),{status:'denied',removed:0});crashMark('unknown-owner-not-reclaimed');
  const busy=launch();assert.equal(await busy.ready,'BUSY');assert.equal((await busy.exit).code,0);
  assert.equal(countClaims(),1);crashMark('independent-process-denied-while-occupied');
  assert.deepEqual(recover(busy.owner),{status:'ok',removed:0});assert.equal(countClaims(),1);crashMark('other-exited-owner-cannot-release');
  await terminate(first);assert.equal(countClaims(),1);crashMark('crash-leaves-committed-claim');
  const beforeRecovery=launch();assert.equal(await beforeRecovery.ready,'BUSY');await beforeRecovery.exit;
  crashMark('no-automatic-unsafe-reclaim');
  assert.deepEqual(recover(first.owner),{status:'ok',removed:1});assert.equal(countClaims(),0);crashMark('confirmed-exit-reclaimed');
  const next=launch();assert.equal(await next.ready,'CLAIMED');assert.equal(countClaims(),1);crashMark('replacement-process-admitted');
  assert.deepEqual(recover(first.owner),{status:'ok',removed:0});assert.equal(countClaims(),1);crashMark('stale-recovery-idempotent');
  assert.deepEqual(recover(next.owner),{status:'denied',removed:0});crashMark('replacement-owner-protected');
  await terminate(next);assert.deepEqual(recover(next.owner),{status:'ok',removed:1});assert.equal(countClaims(),0);crashMark('second-crash-recovered');
  const partial=launch('uncommitted');assert.equal(await partial.ready,'UNCOMMITTED');assert.equal(countClaims(),0);
  await terminate(partial);assert.equal(countClaims(),0);assert.deepEqual(recover(partial.owner),{status:'ok',removed:0});crashMark('crash-rolls-back-uncommitted-claim');
  const final=launch();assert.equal(await final.ready,'CLAIMED');await terminate(final);
  assert.deepEqual(recover(final.owner),{status:'ok',removed:1});assert.equal(countClaims(),0);crashMark('admission-restored-after-rollback');
  assert.equal(crashChecked,14);console.log('A4_CRASH_QUOTA_LAB_PASS',crashChecked);
 }finally{
  try{
   for(const record of workers.values()){
    if(!record.exited)record.child.kill('SIGKILL');
    await record.exit;
   }
  }finally{supervisor.close();}
 }
 console.log('A4_CRASH_QUOTA_CLEANUP_PASS');

  aclDb.close();aclDb=null;
  await no('closed-database','logo',G.token);
  assert.equal(httpAclChecked,17);
  console.log('A3_HTTP_PERSISTENT_ACL_LAB_PASS',httpAclChecked);
 }finally{await httpAcl.close();}

 await reject('closed-database-fails-closed',G,'logo');
 assert.equal(persistenceChecked,19);
 console.log('A3_PERSISTENT_ACL_LAB_PASS',persistenceChecked);
}finally{
 try{aclWriter?.close();}finally{try{aclDb?.close();}finally{await aclFs.rm(aclDir,{recursive:true,force:true});}}
}
console.log('A3_PERSISTENT_ACL_CLEANUP_PASS');

// Recovery rehearsal of actual local Storage objects. No hosted environment,
// no deletion of originals, no backup published as CI artifact.
const fs=await import('node:fs/promises');
const {join}=await import('node:path');
const {tmpdir}=await import('node:os');
const {performance}=await import('node:perf_hooks');
const backupDir=await fs.mkdtemp(join(tmpdir(),'panokit-storage-recovery-'));
const restoreBucket='panokit-a3-synthetic-restored';
let recovered=0;
const recoveryCheck=(name,condition)=>{assert.ok(condition,name);recovered++;console.log('STORAGE_RECOVERY_PASS',name);};
const storageRead=async(client,b,name)=>{const r=await client.storage.from(b).download(name);return r.error?null:Buffer.from(await r.data.arrayBuffer());};
const began=performance.now();
try{
 recoveryCheck('backup-directory-private',((await fs.stat(backupDir)).mode&0o777)===0o700);
 const entries=[];
 for(const id of ['logo','preview']){
  const d=docs.get(id);
  const bytes=await storageRead(admin,bucket,d.key);
  assert.ok(bytes&&bytes.length===d.size&&digest(bytes)===d.digest,'source integrity');
  const filename=id+'.bin';
  await fs.writeFile(join(backupDir,filename),bytes,{mode:0o600,flag:'wx'});
  entries.push({id,kind:d.kind,order:d.order,factory:d.factory,generation:d.generation,key:d.key,digest:d.digest,size:d.size,filename});
 }
 const manifest=Buffer.from(JSON.stringify({scope:'PANOKIT_SYNTHETIC_LAB',entries}));
 await fs.writeFile(join(backupDir,'manifest.json'),manifest,{mode:0o600,flag:'wx'});
 const expectedManifestDigest=digest(manifest);
 recoveryCheck('manifest-two-objects',entries.length===2);
 recoveryCheck('backup-files-private',(await Promise.all(['logo.bin','preview.bin','manifest.json'].map(async n=>((await fs.stat(join(backupDir,n))).mode&0o777)===0o600))).every(Boolean));
 const validate=async()=>{
  const raw=await fs.readFile(join(backupDir,'manifest.json'));
  if(digest(raw)!==expectedManifestDigest)throw Error('manifest digest mismatch');
  const parsed=JSON.parse(raw);
  assert.equal(parsed.scope,'PANOKIT_SYNTHETIC_LAB');
  assert.deepEqual(parsed.entries,entries);
  const all=[];
  for(const e of parsed.entries){
   assert.ok(['logo.bin','preview.bin'].includes(e.filename));
   const b=await fs.readFile(join(backupDir,e.filename));
   if(b.length!==e.size||digest(b)!==e.digest)throw Error('object digest mismatch');
   all.push({e,b});
  }
  return all;
 };
 const original=await fs.readFile(join(backupDir,'logo.bin'));
 await fs.writeFile(join(backupDir,'logo.bin'),Buffer.alloc(original.length,0));
 await assert.rejects(validate,/object digest mismatch/);
 recoveryCheck('corrupt-object-rejected-before-restore',true);
 await fs.writeFile(join(backupDir,'logo.bin'),original);
 await fs.writeFile(join(backupDir,'manifest.json'),Buffer.from('{}'));
 await assert.rejects(validate,/manifest digest mismatch/);
 recoveryCheck('corrupt-manifest-rejected-before-restore',true);
 await fs.writeFile(join(backupDir,'manifest.json'),manifest);
 const verified=await validate();
 const restored=await admin.storage.createBucket(restoreBucket,{public:false,fileSizeLimit:2000000,allowedMimeTypes:['application/pdf']});
 recoveryCheck('distinct-private-restore-target',!restored.error&&restoreBucket!==bucket);
 const restoredInfo=await admin.storage.getBucket(restoreBucket);
 recoveryCheck('restored-bucket-private',!restoredInfo.error&&restoredInfo.data.public===false);
 for(const {e,b} of verified){
  const up=await admin.storage.from(restoreBucket).upload(e.key,b,{contentType:'application/pdf',upsert:false});
  assert.ok(!up.error,'restore upload failed');
 }
 recoveryCheck('restored-content-digests',(await Promise.all(entries.map(async e=>digest(await storageRead(admin,restoreBucket,e.key)??Buffer.alloc(0))===e.digest))).every(Boolean));
 recoveryCheck('restored-objects-default-deny-anonymous',(await Promise.all(entries.map(e=>storageRead(anon,restoreBucket,e.key)))).every(b=>b===null));
 recoveryCheck('restored-objects-default-deny-authenticated',(await Promise.all(entries.map(e=>storageRead(W.client,restoreBucket,e.key)))).every(b=>b===null));
 const replay=await admin.storage.from(restoreBucket).upload(entries[0].key,Buffer.from('replacement'),{contentType:'application/pdf',upsert:false});
 recoveryCheck('restore-replay-cannot-overwrite',Boolean(replay.error)&&digest(await storageRead(admin,restoreBucket,entries[0].key)??Buffer.alloc(0))===entries[0].digest);
 recoveryCheck('source-objects-unchanged',(await Promise.all(entries.map(async e=>digest(await storageRead(admin,bucket,e.key)??Buffer.alloc(0))===e.digest))).every(Boolean));
 assert.equal(recovered,12);
 console.log('A4_STORAGE_BACKUP_RESTORE_LAB_PASS',JSON.stringify({checks:recovered,objects:entries.length,manifestDigest:expectedManifestDigest,elapsedMs:Math.round(performance.now()-began)}));
}finally{
 await fs.rm(backupDir,{recursive:true,force:true});
 await assert.rejects(fs.stat(backupDir),e=>e.code==='ENOENT');
 console.log('STORAGE_RECOVERY_LOCAL_CLEANUP_PASS');
}
