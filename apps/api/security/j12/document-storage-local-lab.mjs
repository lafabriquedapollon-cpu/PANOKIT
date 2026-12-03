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
