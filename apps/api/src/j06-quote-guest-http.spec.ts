import { test } from 'node:test';
import { strictEqual as equal, deepStrictEqual as eq, match, rejects, throws } from 'node:assert/strict';
import { createServer as httpsServer, request as httpsRequest } from 'node:https';
import { createServer as httpServer, request as httpRequest } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createQualificationGuestSessions } from './j06/quote-guest-sessions';
import { createGuestHttpTransport } from './j06/quote-guest-http-transport';
const identity={database:'qualification_test',role:'qualification_test_role'};
const actual={login:identity.role,role:identity.role,db:identity.database,superuser:false,bypassrls:false,createrole:false,createdb:false,replication:false};
const token='a'.repeat(64),base='/j06/qualification';
function fixture(mode:'available'|'exhausted'|'missing'|'broken'='available'){
  const calls:string[]=[];let args:unknown[]=[];
  const client={async query(sql:string,params:unknown[]=[]){
    calls.push(sql);
    if(sql.startsWith('select session_user'))return {command:'SELECT',rows:[actual]};
    if(sql.startsWith('with t as'))return {command:'UPDATE',rows:mode==='available'||mode==='broken'?[{singleton:true}]:[]};
    if(sql.startsWith('select singleton'))return {command:'SELECT',rows:mode==='missing'?[]:[{singleton:true}]};
    if(sql.startsWith('insert')){args=params;return {command:'INSERT',rows:mode==='broken'?[]:[{session_hash:params[0]}]};}
    return {command:sql.split(' ')[0].toUpperCase(),rows:[]};
  },async close(){}};
  return {calls,params:()=>args,store:createQualificationGuestSessions(async()=>client,identity,60)};
}
test('limited issuance consumes quota and inserts in the same transaction before commit',async()=>{const f=fixture();const t=await f.store.issueLimited();match(t!,/^[a-f0-9]{64}$/);eq(f.calls.map(s=>s.split(' ')[0]),['select','begin','with','insert','commit']);equal(f.params().includes(t),false);});
test('exhausted quota commits without session insertion',async()=>{const f=fixture('exhausted');equal(await f.store.issueLimited(),null);eq(f.calls.map(s=>s.split(' ')[0]),['select','begin','with','select','commit']);});
test('missing quota configuration fails closed and rolls back',async()=>{const f=fixture('missing');await rejects(()=>f.store.issueLimited(),/QUALIFICATION_GUEST_UNAVAILABLE/);equal(f.calls.at(-1),'rollback');});
test('session insertion failure rolls back quota consumption',async()=>{const f=fixture('broken');await rejects(()=>f.store.issueLimited(),/QUALIFICATION_GUEST_UNAVAILABLE/);equal(f.calls.at(-1),'rollback');});
test('HTTP origin must be canonical HTTPS',()=>{for(const origin of ['http://localhost','https://example.test/','https://user@example.test','null'])throws(()=>createGuestHttpTransport(origin,fixture().store,async()=>({status:'unavailable'})));});
test('real HTTP transport with ephemeral TLS, explicit bearer and fail-closed admission',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'panokit-met16-'));
  try{
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost','-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem')],{stdio:'ignore'});
    const key=readFileSync(join(dir,'key.pem')),cert=readFileSync(join(dir,'cert.pem'));
    let handle:ReturnType<typeof createGuestHttpTransport>;
    let issued=0,revoked=0,quotes=0,quota=true,broken=false;
    const store={async issueLimited(){issued++;if(broken)throw Error('PRIVATE_ERROR');return quota?token:null;},async revoke(bearer:unknown){equal(bearer,token);revoked++;return false;}};
    const server=httpsServer({key,cert},(req,res)=>{void handle(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end();}});});
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
    const address=server.address();if(!address||typeof address==='string')throw Error('bind');
    const origin='https://localhost:'+address.port;
    handle=createGuestHttpTransport(origin,store,async(input,bearer,revalidate)=>{quotes++;eq(input,{fingerprint:'x'});equal(bearer,token);return revalidate?{status:'revalidated'}:{status:'unavailable',reason:'PRIVATE_ERROR'};});
    const send=(path:string,opts:{body?:string;headers?:Record<string,string>;method?:string}={})=>new Promise<{status:number;headers:Record<string,unknown>;body:string}>((resolve,reject)=>{
      const body=opts.body??'{}';const req=httpsRequest({host:'127.0.0.1',port:address.port,servername:'localhost',ca:cert,path,method:opts.method??'POST',headers:{host:'localhost:'+address.port,origin,'content-type':'application/json','content-length':String(Buffer.byteLength(body)),...opts.headers}},res=>{let data='';res.setEncoding('utf8');res.on('data',chunk=>data+=chunk);res.on('end',()=>resolve({status:res.statusCode!,headers:res.headers,body:data}));});req.on('error',reject);req.end(body);
    });
    try{
      await t.test('issuance is POST, empty JSON, same-origin and noncacheable',async()=>{const r=await send(base+'/session');equal(r.status,201);eq(JSON.parse(r.body),{status:'issued',token});match(String(r.headers['cache-control']),/no-store/);equal(r.headers['set-cookie'],undefined);equal(issued,1);});
      await t.test('cross-origin, cookie, spoofed host and invalid bearer denied without issuance',async()=>{for(const headers of [{origin:'https://attacker.test'},{cookie:'sid=abc'},{host:'other.test'},{authorization:'Bearer '+token}] as Record<string,string>[])equal((await send(base+'/session',{headers})).status,403);equal(issued,1);});
      await t.test('wrong methods, query-string token, content type, malformed JSON and oversized body denied',async()=>{equal((await send(base+'/session',{method:'GET'})).status,404);equal((await send(base+'/session?token='+token)).status,404);equal((await send(base+'/session',{headers:{'content-type':'text/plain'}})).status,415);equal((await send(base+'/session',{body:'{'})).status,400);equal((await send(base+'/session',{body:'{"token":"'+token+'"}'})).status,400);equal((await send(base+'/session',{body:'x'.repeat(8193)})).status,413);equal(issued,1);});
      await t.test('HTTP quota exhaustion is 429; DB fault is generic 503',async()=>{quota=false;equal((await send(base+'/session')).status,429);broken=true;const r=await send(base+'/session');equal(r.status,503);equal(r.body.includes('PRIVATE_ERROR'),false);});
      await t.test('quote body cannot replace authorization; failure is generic',async()=>{equal((await send(base+'/quote',{body:'{"token":"'+token+'"}'})).status,403);const r=await send(base+'/quote',{headers:{authorization:'Bearer '+token},body:'{"fingerprint":"x"}'});equal(r.status,409);eq(JSON.parse(r.body),{status:'unavailable'});equal(quotes,1);});
      await t.test('revalidation and revocation use header bearer, no existence oracle',async()=>{const headers={authorization:'Bearer '+token};equal((await send(base+'/revalidate',{headers,body:'{"fingerprint":"x"}'})).status,200);eq(JSON.parse((await send(base+'/session/revoke',{headers})).body),{status:'revoked'});equal(revoked,1);});
    }finally{await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test('plain HTTP with forged forwarded TLS is rejected',async()=>{
  const handle=createGuestHttpTransport('https://localhost',fixture().store,async()=>({status:'unavailable'}));
  const server=httpServer((req,res)=>{void handle(req,res);});await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{const a=server.address();if(!a||typeof a==='string')throw Error('bind');const code=await new Promise<number>((resolve,reject)=>{const req=httpRequest({host:'127.0.0.1',port:a.port,path:base+'/session',method:'POST',headers:{origin:'https://localhost',host:'localhost','x-forwarded-proto':'https','content-type':'application/json'}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode!));});req.on('error',reject);req.end('{}');});equal(code,403);}finally{await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
});
