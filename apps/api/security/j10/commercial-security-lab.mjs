import assert from 'node:assert/strict';
import {qualifyLedger} from './commercial-ledger-tests.mjs';
import {randomBytes,createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import EmbeddedPostgres from 'embedded-postgres';
import pgDriver from 'pg';
const {Client}=pgDriver;
assert.deepEqual(process.argv.slice(2),['--disposable-lab']);
assert.equal(process.env.CI,'true');assert.equal(process.env.J10_DISPOSABLE_PG17,'YES');assert.notEqual(process.getuid(),0);
const req=createRequire(import.meta.url);
const {PricingAdminIdentityGate}=req(process.env.J10_J04_GATE);
const {PostgresPricingAccessReader}=req(process.env.J10_J04_READER);
const {probeCommercialLab}=req(process.env.J10_GATE);
const dir=mkdtempSync(join(tmpdir(),'panokit-j10-')),db='panokit_j10_security_lab',port=55461,pw=randomBytes(32).toString('hex');
const pg=new EmbeddedPostgres({databaseDir:dir,user:'postgres',password:pw,port,authMethod:'scram-sha-256',persistent:true,postgresFlags:['-c','listen_addresses=127.0.0.1'],autoRehydrateSymlinks:true,onLog:()=>{},onError:()=>{}});
const clients=new Set(),creds={},roles=['j04_probe','j10_probe','j10_outsider'];let started=false,passed=0;
async function connect(user,password,database=db){const c=new Client({host:'127.0.0.1',port,database,user,password,connectionTimeoutMillis:5000,statement_timeout:10000,query_timeout:15000});clients.add(c);await c.connect();return c;}
async function close(c){clients.delete(c);await c.end()}
const scalar=async(c,q,a=[])=>Object.values((await c.query(q,a)).rows[0])[0];
const denied=fn=>assert.rejects(fn,e=>e?.code==='42501');
async function test(name,fn){await fn();passed++;console.log('J10_D1A '+JSON.stringify({name,status:'PASS'}))}
const user='c3f2036c-cace-4f0a-a0fe-45ee148e3bca',other='c3f2036c-cace-4f0a-a0fe-45ee148e3bcb',sid='4a277ba6-d999-4616-a6de-22fc28e2b1e9',factor='4a277ba6-d999-4616-a6de-22fc28e2b1e8',foreignFactor='4a277ba6-d999-4616-a6de-22fc28e2b1e7';
const issuer='https://panokit-j10-fixture.supabase.co/auth/v1',now=1800000000,token='Bearer header.payload.signature';
const hash=t=>createHash('sha256').update(t).digest('hex');
try{
 await pg.initialise();await pg.start();started=true;
 const boot=await connect('postgres',pw,'postgres');
 const info=(await boot.query("select current_setting('server_version_num')::int as version,current_setting('listen_addresses') as bind")).rows[0];assert.deepEqual(info,{version:170012,bind:'127.0.0.1'});console.log('J10_PG '+JSON.stringify(info));
 await boot.query('create database '+db);
 await boot.query('create role j10_owner nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls');
 for(const role of roles){creds[role]=randomBytes(32).toString('hex');await boot.query("create role "+role+" login password '"+creds[role]+"' nosuperuser nocreatedb nocreaterole noreplication nobypassrls");}
 const admin=await connect('postgres',pw);
 await admin.query('revoke connect,temporary on database '+db+' from public');await admin.query('grant connect on database '+db+' to '+roles.join(','));await admin.query('revoke create on schema public from public');
 await admin.query(readFileSync(new URL('./commercial-security-lab.sql',import.meta.url),'utf8'));
 await admin.query('insert into auth.users(id) values($1),($2)',[user,other]);
 await admin.query("insert into auth.mfa_factors values($1,$2,'totp','verified'),($3,$4,'totp','verified')",[factor,user,foreignFactor,other]);
 await admin.query("insert into auth.sessions values($1,$2,clock_timestamp()+interval '1 hour','aal2',$3)",[sid,user,factor]);
 await admin.query('insert into panokit_private.pricing_admin_acl values($1,true,true,null)',[user]);
 const rd=await connect('j04_probe',creds.j04_probe),outsider=await connect('j10_outsider',creds.j10_outsider);
 const reader=new PostgresPricingAccessReader({query:(q,a)=>rd.query(q,a)});
 const claims={iss:issuer,aud:'authenticated',role:'authenticated',sub:user,session_id:sid,exp:now+600,iat:now-30,is_anonymous:false,aal:'aal2'};
 const makeGate=(patch={})=>new PricingAdminIdentityGate(issuer,{verifyAccessToken:async()=>({...claims,...patch})},reader,()=>now);
 const edit=()=>makeGate().requireEditor(token,'pricing:edit'),view=()=>makeGate().requireEditor(token,'pricing:view');
 const failure=(code,fn)=>assert.rejects(fn,e=>e?.code===code);
 await test('J04 valid bound TOTP and both scopes',async()=>{assert.deepEqual(await edit(),{actorId:user,permissions:['pricing:view','pricing:edit']});assert.deepEqual(await view(),{actorId:user,permissions:['pricing:view']})});
 await test('J04 edit-only row forbidden by SQL constraint and no edit without both scopes',async()=>{await assert.rejects(()=>admin.query('update panokit_private.pricing_admin_acl set can_view=false'),e=>e?.code==='23514');await admin.query('update panokit_private.pricing_admin_acl set can_edit=false');await failure('permission_denied',edit);await admin.query('update panokit_private.pricing_admin_acl set can_edit=true')});
 await test('J04 missing or other-user factor denied',async()=>{for(const f of [null,foreignFactor]){await admin.query('update auth.sessions set factor_id=$1',[f]);await failure('mfa_required',edit);assert.equal((await view()).actorId,user)}await admin.query('update auth.sessions set factor_id=$1',[factor])});
 await test('J04 wrong factor type and unverified factor denied',async()=>{await admin.query("update auth.mfa_factors set factor_type='phone' where id=$1",[factor]);await failure('mfa_required',edit);await admin.query("update auth.mfa_factors set factor_type='totp',status='unverified' where id=$1",[factor]);await failure('mfa_required',edit);await admin.query("update auth.mfa_factors set status='verified' where id=$1",[factor])});
 await test('J04 JWT and current session AAL both required',async()=>{await failure('mfa_required',()=>makeGate({aal:'aal1'}).requireEditor(token,'pricing:edit'));await admin.query("update auth.sessions set aal='aal1'");await failure('mfa_required',edit);await admin.query("update auth.sessions set aal='aal2'")});
 await test('J04 fresh ACL/session/user revocation',async()=>{await admin.query('update panokit_private.pricing_admin_acl set revoked_at=clock_timestamp()');await failure('permission_denied',edit);await admin.query('update panokit_private.pricing_admin_acl set revoked_at=null');await admin.query("update auth.sessions set not_after=clock_timestamp()-interval '1 second'");await failure('permission_denied',edit);await admin.query("update auth.sessions set not_after=clock_timestamp()+interval '1 hour'");await admin.query("update auth.users set banned_until=clock_timestamp()+interval '1 hour' where id=$1",[user]);await failure('permission_denied',edit);await admin.query('update auth.users set banned_until=null')});
 await test('J04 least privilege and no MFA secrets column grants',async()=>{await denied(()=>rd.query("update auth.sessions set aal='aal2'"));await denied(()=>rd.query('select * from j10_private.memberships'));await denied(()=>outsider.query('select * from auth.mfa_factors'));await denied(()=>outsider.query('select * from panokit_private.pricing_admin_acl'))});
 const fixtures=[['admin',user,true,true,true],['auditor',other,true,true,false],['factory','c3f2036c-cace-4f0a-a0fe-45ee148e3bcc',true,true,true],['sales','c3f2036c-cace-4f0a-a0fe-45ee148e3bcd',true,true,true]];
 const tokens={};
 for(const [kind,actor,active,cv,ce] of fixtures){const t=randomBytes(32).toString('hex');tokens[kind]=t;await admin.query('insert into j10_private.memberships values($1,$2,$3,$4,$5)',[actor,kind,active,cv,ce]);await admin.query("insert into j10_private.sessions values($1,$2,clock_timestamp()+interval '1 hour',false,true)",[hash(t),actor])}
 const portFor=async()=>{const c=await connect('j10_probe',creds.j10_probe);return {query:(q,a)=>c.query(q,a),close:()=>close(c)}};
 const probe=(kind,scope='commercial:view')=>probeCommercialLab(tokens[kind],scope,portFor);
 const status=async(p,expected)=>assert.deepEqual(await p,{status:expected,scope:'LAB',manufacturable:false});
 await test('J10 authorized admin and scoped auditor read',async()=>{await status(probe('admin'),'allowed');await status(probe('auditor'),'allowed');await status(probe('admin','commercial:export'),'allowed');await status(probe('auditor','commercial:export'),'denied')});
 await test('J10 factory and sales denied even with forged scope grants',async()=>{for(const k of ['factory','sales'])for(const s of ['commercial:view','commercial:export'])await status(probe(k,s),'denied')});
 await test('J10 token and scope injection fail closed',async()=>{await status(probeCommercialLab(randomBytes(32).toString('hex'),'commercial:view',portFor),'denied');await status(probe('admin','commercial:write'),'denied');await status(probe('admin',{role:'admin'}),'denied');await status(probeCommercialLab(tokens.admin+'x','commercial:view',portFor),'denied')});
 await test('J10 export MFA and fresh membership required',async()=>{await admin.query('update j10_private.sessions set totp_verified=false where actor=$1',[user]);await status(probe('admin','commercial:export'),'denied');await status(probe('admin'),'allowed');await admin.query('update j10_private.memberships set active=false where actor=$1',[user]);await status(probe('admin'),'denied');await admin.query('update j10_private.memberships set active=true where actor=$1',[user])});
 await test('J10 expiry and revocation denied',async()=>{await admin.query("update j10_private.sessions set expires_at=clock_timestamp()-interval '1 second' where actor=$1",[other]);await status(probe('auditor'),'denied');await admin.query("update j10_private.sessions set expires_at=clock_timestamp()+interval '1 hour',revoked=true where actor=$1",[other]);await status(probe('auditor'),'denied')});
 await test('J10 dedicated DB role cannot read or write private rows',async()=>{const c=await connect('j10_probe',creds.j10_probe);await denied(()=>c.query('select * from j10_private.sessions'));await denied(()=>c.query('update j10_private.memberships set active=true'));await denied(()=>c.query('set role j10_owner'));await denied(()=>c.query('select * from auth.users'));await denied(()=>outsider.query("select j10_private.authorize_probe($1,'commercial:view')",[hash(tokens.admin)]));await close(c)});
 await test('J10 commit-ordered probe and revocation lock, no reusable grant',async()=>{const c=await connect('j10_probe',creds.j10_probe);await c.query('begin');try{assert.equal(await scalar(c,"select j10_private.authorize_probe($1,'commercial:view')",[hash(tokens.admin)]),true);await admin.query("set lock_timeout='150ms'");await assert.rejects(()=>admin.query('update j10_private.memberships set active=false where actor=$1',[user]),e=>e?.code==='55P03');await c.query('commit');}finally{await c.query('rollback');await admin.query('reset lock_timeout');await close(c)}await admin.query('update j10_private.memberships set active=false where actor=$1',[user]);await status(probe('admin'),'denied')});
 await test('J10 DB failure and missing positive environment guard',async()=>{await status(probeCommercialLab(tokens.admin,'commercial:view',async()=>{throw Error('private fixture failure')}),'denied');delete process.env.J10_DISPOSABLE_PG17;try{await status(probeCommercialLab(tokens.admin,'commercial:view',async()=>assert.fail('connect called')),'denied')}finally{process.env.J10_DISPOSABLE_PG17='YES'}});
 assert.equal(passed,15);console.log('J10_D1A_RESULT '+JSON.stringify({passed,total:15}));
 await qualifyLedger({admin,connect,close,creds,tokens,hash,user,other,scalar,denied});
}finally{for(const c of clients)await c.end().catch(()=>{});if(started)await pg.stop();rmSync(dir,{recursive:true,force:true});console.log('J10_D1A_CLEANUP PASS')}
