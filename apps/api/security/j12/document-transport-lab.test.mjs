import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import {once} from 'node:events';
import {createAdmissionLab} from './document-transport-lab.mjs';
const MIME='application/pdf',BASE=Buffer.from('%PDF-1.7\nfixture');
async function lab(fn,opts={}){
 const {server,stats}=createAdmissionLab(opts);
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{await fn(server.address().port,stats);}
 finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
}
function request(port,{headers={},chunks=[],method='POST',path='/lab/admission',expect=false}={}){
 return new Promise((resolve,reject)=>{
  let continued=false;
  const req=http.request({host:'127.0.0.1',port,method,path,headers:{'Content-Type':MIME,...headers,...(expect?{Expect:'100-continue'}:{})}},res=>{
   const parts=[];res.on('data',c=>parts.push(c));res.on('end',()=>resolve({code:res.statusCode,body:JSON.parse(Buffer.concat(parts)),continued}));
  });
  req.on('error',reject);
  const send=()=>{for(const chunk of chunks)req.write(chunk);req.end();};
  if(expect){req.on('continue',()=>{continued=true;send();});req.flushHeaders();}
  else send();
 });
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<100;i++){if(fn())return;await wait(10);}throw Error('state deadline');}
test('fixed length valid candidate remains quarantine only',()=>lab(async(p,s)=>{
 const r=await request(p,{headers:{'Content-Length':BASE.length},chunks:[BASE]});
 assert.equal(r.code,202);assert.equal(r.body.status,'quarantine_only');assert.equal(r.body.renderable,false);assert.equal(r.body.downloadable,false);assert.equal(r.body.manufacturable,false);assert.equal(s.inspected,1);assert.equal(s.retained,0);
}));
test('oversize Content-Length refused before continue or retained body',()=>lab(async(p,s)=>{
 const r=await request(p,{headers:{'Content-Length':65},expect:true});
 assert.equal(r.code,413);assert.equal(r.continued,false);assert.equal(s.peakRetained,0);assert.equal(s.inspected,0);
},{limit:64}));
test('chunked exact limit admitted',()=>lab(async(p,s)=>{
 const b=Buffer.alloc(64,32);BASE.copy(b);const r=await request(p,{chunks:[b.subarray(0,32),b.subarray(32)]});
 assert.equal(r.code,202);assert.equal(s.peakRetained,64);assert.equal(s.retained,0);
},{limit:64}));
test('chunked overflow never retains beyond cap and never calls admission',()=>lab(async(p,s)=>{
 const r=await request(p,{chunks:[BASE,Buffer.alloc(80)]});assert.equal(r.code,413);assert(s.peakRetained<=64);assert.equal(s.retained,0);assert.equal(s.inspected,0);
},{limit:64}));
test('compressed content refused before body',()=>lab(async(p,s)=>{
 const r=await request(p,{headers:{'Content-Encoding':'gzip','Content-Length':BASE.length},expect:true});
 assert.equal(r.code,415);assert.equal(r.continued,false);assert.equal(s.peakRetained,0);
}));
test('wrong MIME refused before body',()=>lab(async(p,s)=>{
 const r=await request(p,{headers:{'Content-Type':'text/html','Content-Length':BASE.length},expect:true});assert.equal(r.code,415);assert.equal(s.inspected,0);
}));
test('malformed magic denied by admission',()=>lab(async(p,s)=>{
 const r=await request(p,{chunks:[Buffer.from('not pdf')]});assert.equal(r.code,400);assert.equal(s.inspected,1);assert.equal(s.retained,0);
}));
test('empty body denied',()=>lab(async(p,s)=>{assert.equal((await request(p,{headers:{'Content-Length':0}})).code,400);assert.equal(s.retained,0);}));
test('wrong route refused',()=>lab(async(p,s)=>{assert.equal((await request(p,{path:'/live',chunks:[BASE]})).code,404);assert.equal(s.inspected,0);}));
test('absolute body deadline releases reservation',()=>lab(async(p,s)=>{
 const sock=net.connect(p,'127.0.0.1');await once(sock,'connect');
 const data=[];sock.on('data',x=>data.push(x));
 sock.write('POST /lab/admission HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/pdf\r\nContent-Length: 60\r\n\r\n'+BASE);
 await once(sock,'close');assert.match(Buffer.concat(data).toString(),/408 Request Timeout/);
 assert.equal(s.active,0);assert.equal(s.retained,0);assert.equal(s.inspected,0);
},{limit:64,deadlineMs:300}));
test('aborted stream releases bytes and reservation',()=>lab(async(p,s)=>{
 const sock=net.connect(p,'127.0.0.1');await once(sock,'connect');
 sock.write('POST /lab/admission HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/pdf\r\nContent-Length: 60\r\n\r\n'+BASE);
 await until(()=>s.retained>0);sock.destroy();await until(()=>s.active===0);assert.equal(s.retained,0);assert.equal(s.inspected,0);
},{limit:64}));
test('concurrency capped at two in-flight streams',()=>lab(async(p,s)=>{
 const sockets=[];
 try{
  for(let i=0;i<2;i++){const sock=net.connect(p,'127.0.0.1');sockets.push(sock);await once(sock,'connect');sock.write('POST /lab/admission HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/pdf\r\nContent-Length: 60\r\n\r\n'+BASE);}
  await until(()=>s.active===2);
  const r=await request(p,{headers:{'Content-Length':BASE.length},expect:true});assert.equal(r.code,503);assert.equal(r.continued,false);assert.equal(s.peakActive,2);assert(s.peakRetained<=128);
 }finally{for(const sock of sockets)sock.destroy();}
 await until(()=>s.active===0);assert.equal(s.retained,0);
},{limit:64}));
test('valid Expect 100-continue accepted only after preflight',()=>lab(async(p,s)=>{
 const r=await request(p,{headers:{'Content-Length':BASE.length},expect:true,chunks:[BASE]});assert.equal(r.continued,true);assert.equal(r.code,202);assert.equal(s.inspected,1);
}));
test('ambiguous framing refused by HTTP parser',()=>lab(async(p,s)=>{
 const sock=net.connect(p,'127.0.0.1');await once(sock,'connect');const data=[];sock.on('data',x=>data.push(x));
 sock.write('POST /lab/admission HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/pdf\r\nContent-Length: 4\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n');
 await once(sock,'close');assert.match(Buffer.concat(data).toString(),/400 Bad Request/);assert.equal(s.inspected,0);
}));
test('exact production-candidate byte limit is exercised',()=>lab(async(p,s)=>{
 const b=Buffer.alloc(2000000,32);BASE.copy(b);
 const r=await request(p,{headers:{'Content-Length':b.length},chunks:[b]});assert.equal(r.code,202);assert.equal(s.peakRetained,b.length);assert.equal(s.retained,0);
}));
