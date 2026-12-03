import {createServer} from 'node:http';
import {inspectOriginal,MAX_ORIGINAL_BYTES} from './document-admission-lab.mjs';

// LAB-only raw-body endpoint; never attach to AppModule or public routing.
// Limits apply before retaining any body chunk. HTTP parsing/kernel buffers are separate.
export function createAdmissionLab({limit=MAX_ORIGINAL_BYTES,maxActive=2,deadlineMs=2000,inspect=inspectOriginal}={}){
 if(!Number.isSafeInteger(limit)||limit<1||limit>MAX_ORIGINAL_BYTES||
    !Number.isSafeInteger(maxActive)||maxActive<1||maxActive>2||
    !Number.isSafeInteger(deadlineMs)||deadlineMs<1||deadlineMs>10000)throw Error('invalid LAB policy');
 const stats={active:0,peakActive:0,retained:0,peakRetained:0,inspected:0,accepted:0,rejected:0};
 const reply=(req,res,status,data)=>{
  if(res.destroyed||res.writableEnded)return;
  req.pause();
  res.writeHead(status,{'Content-Type':'application/json','Connection':'close','Cache-Control':'no-store'});
  res.end(JSON.stringify(data));
 };
 function handle(req,res,expectContinue=false){
  const reject=(code)=>{stats.rejected++;reply(req,res,code,{status:'denied'});};
  if(req.method!=='POST'||req.url!=='/lab/admission')return reject(404);
  const mime=req.headers['content-type'];
  if(mime!=='image/svg+xml'&&mime!=='application/pdf')return reject(415);
  const encoding=req.headers['content-encoding'];
  if(encoding!==undefined&&encoding!=='identity')return reject(415);
  const len=req.headers['content-length'];
  const transfer=req.headers['transfer-encoding'];
  if(len!==undefined&&(!/^(0|[1-9][0-9]*)$/.test(len)||!Number.isSafeInteger(Number(len))))return reject(400);
  if(transfer!==undefined&&transfer!=='chunked')return reject(400);
  if(len!==undefined&&transfer!==undefined)return reject(400);
  if(len!==undefined&&Number(len)>limit)return reject(413);
  if(stats.active>=maxActive)return reject(503);
  stats.active++;stats.peakActive=Math.max(stats.peakActive,stats.active);
  let done=false,bytes=0,chunks=[];
  function finish(code,result,send=true){
   if(done)return;done=true;
   clearTimeout(timer);
   req.removeListener('data',onData);
   req.removeListener('end',onEnd);
   stats.retained-=bytes;chunks=[];stats.active--;
   if(code===202)stats.accepted++;else stats.rejected++;
   if(send)reply(req,res,code,result);
  }
  const denied={status:'denied'};
  const timer=setTimeout(()=>finish(408,denied),deadlineMs);
  function onData(chunk){
   if(done)return;
   if(!Buffer.isBuffer(chunk)||chunk.length>limit-bytes){finish(413,denied);return;}
   chunks.push(chunk);bytes+=chunk.length;stats.retained+=chunk.length;
   stats.peakRetained=Math.max(stats.peakRetained,stats.retained);
  }
  function onEnd(){
   if(done)return;
   if(!req.complete||(len!==undefined&&Number(len)!==bytes)){finish(400,denied);return;}
   try{
    // Allocation only after the bounded complete stream. Admission itself snapshots.
    stats.inspected++;
    const verdict=inspect(mime,Buffer.concat(chunks,bytes));
    finish(verdict.status==='quarantine_only'?202:400,verdict);
   }catch{finish(400,denied);}
  }
  req.on('error',()=>finish(400,denied,false));
  req.on('aborted',()=>finish(400,denied,false));
  res.on('close',()=>finish(400,denied,false));
  req.on('data',onData);req.on('end',onEnd);
  if(expectContinue)res.writeContinue();
 }
 const server=createServer({maxHeaderSize:8192,requestTimeout:10000,headersTimeout:5000,keepAliveTimeout:1000},handle);
 server.on('checkContinue',(req,res)=>handle(req,res,true));
 server.on('checkExpectation',(req,res)=>reply(req,res,417,{status:'denied'}));
 server.on('clientError',(err,socket)=>{if(socket.writable)socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');});
 return {server,stats};
}
