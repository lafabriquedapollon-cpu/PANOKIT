import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
const positive=()=>process.env.CI==='true'&&process.env.J10_DISPOSABLE_PG17==='YES';
const cap=/^[a-f0-9]{64}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const day=/^\d{4}-\d{2}-\d{2}$/;
const max=131072;
const cookieName='panokit_j10_lab';
function countHeader(req,name){return req.rawHeaders.filter((x,i)=>i%2===0&&x.toLowerCase()===name).length}
function send(res,status,body){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'X-Frame-Options':'DENY'});
 res.end(JSON.stringify(body));
}
function fail(res,status){send(res,status,{status:status===403?'denied':status===400?'invalid_request':status===404?'not_found':'unavailable',scope:'LAB',manufacturable:false})}
function target(raw){
 if(typeof raw!=='string'||raw.length>512||!raw.startsWith('/adm-lab/data/')||/[%+#\\]/.test(raw))return null;
 const [path,query,...tail]=raw.split('?');if(tail.length)return null;
 const suffix=path.slice('/adm-lab/data/'.length);
 if(suffix.startsWith('orders/')){
  if(query!==undefined||!uuid.test(suffix.slice(7)))return null;
  return '/lab/commercial/'+suffix;
 }
 if(!['summary','orders'].includes(suffix)||query===undefined)return null;
 const q=new URLSearchParams(query),keys=suffix==='summary'?['from','to']:['from','to','limit','after'];
 for(const k of q.keys())if(!keys.includes(k)||q.getAll(k).length!==1)return null;
 if(!day.test(q.get('from')??'')||!day.test(q.get('to')??''))return null;
 if(q.has('limit')&&!/^(?:[1-9]|[1-9][0-9]|100)$/.test(q.get('limit')))return null;
 if(q.has('after')&&!uuid.test(q.get('after')))return null;
 return '/lab/commercial/'+suffix+'?'+q.toString();
}
async function boundedBytes(response,limit){
 if(!response.body)throw Error('missing body');
 const reader=response.body.getReader();let size=0;const chunks=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw Error('bounded response');chunks.push(value)}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 return Buffer.concat(chunks);
}
/** LAB only. Session issuance is a server-side harness operation, never HTTP. */
export async function startAdmBroker(upstream,uiOrigin=null){
 if(uiOrigin!==null&&(typeof uiOrigin!=='string'||!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(uiOrigin)||Number(new URL(uiOrigin).port)>65535))throw Error('LAB UI denied');
 if(!positive()||typeof upstream!=='string'||!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(upstream)||Number(new URL(upstream).port)>65535)throw Error('LAB denied');
 const sessions=new Map(),inflight=new Set();let host='',closed=false;
 const server=createServer({maxHeaderSize:8192},async(req,res)=>{
  try{
   if(!positive()||closed||req.socket.remoteAddress!=='127.0.0.1'||countHeader(req,'host')!==1||req.headers.host!==host||
    req.headers.authorization!==undefined||req.headers.forwarded!==undefined||Object.keys(req.headers).some(k=>k.startsWith('x-forwarded-'))||
    (req.headers.origin!==undefined&&req.headers.origin!=='http://'+host)||
    (req.headers['sec-fetch-site']!==undefined&&!['same-origin','none'].includes(req.headers['sec-fetch-site'])))return fail(res,403);
   if(req.method!=='GET')return fail(res,404);
   if(req.headers['transfer-encoding']!==undefined||(req.headers['content-length']!==undefined&&req.headers['content-length']!=='0'))return fail(res,400);
   // Only the transient Next shell and immutable local build assets. No cookie/header is forwarded.
   if(uiOrigin&&(req.url==='/adm-lab/proof'||/^\/_next\/static\/[A-Za-z0-9._()/\-]+$/.test(req.url??''))){
    if(req.url.split('/').some(x=>x==='.'||x==='..'))return fail(res,403);
    const response=await fetch(uiOrigin+req.url,{redirect:'error',signal:AbortSignal.timeout(8000)});
    if(!response.ok){await response.body?.cancel();return fail(res,503)}
    const contentType=response.headers.get('content-type')??'';
    if(req.url==='/adm-lab/proof'?!contentType.startsWith('text/html'):!(/^(application\/javascript|text\/javascript|text\/css|font\/woff2?|application\/font-woff|application\/octet-stream)/.test(contentType)))return fail(res,503);
    const bytes=await boundedBytes(response,8*1024*1024);
    if(!positive()||closed)return fail(res,403);
    res.writeHead(200,{'content-type':contentType,'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY','cross-origin-resource-policy':'same-origin','content-security-policy':"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"});
    return res.end(bytes);
   }
   if(countHeader(req,'cookie')!==1)return fail(res,403);
   const c=req.headers.cookie??'',m=new RegExp('^'+cookieName+'=([a-f0-9]{64})$').exec(c);
   if(!m)return fail(res,403);
   const sid=m[1],s=sessions.get(sid);
   if(!s||s.expires<=Date.now()){sessions.delete(sid);return fail(res,403)}
   const path=target(req.url);
   if(!path)return fail(res,400);
   if(inflight.has(sid))return fail(res,503);
   inflight.add(sid);
   try{
    const response=await fetch(upstream+path,{headers:{authorization:'Bearer '+s.cap},redirect:'error',signal:AbortSignal.timeout(6000)});
    if(!positive()||closed||sessions.get(sid)!==s||s.expires<=Date.now()){await response.body?.cancel();return fail(res,403)}
    if(response.status!==200){await response.body?.cancel();return fail(res,[401,403].includes(response.status)?403:[400,404].includes(response.status)?response.status:503)}
    const data=JSON.parse((await boundedBytes(response,max)).toString('utf8'));
    if(!positive()||closed||sessions.get(sid)!==s||s.expires<=Date.now())return fail(res,403);
    if(!data||data.status!=='ok'||data.scope!=='LAB'||data.manufacturable!==false||!Object.hasOwn(data,'data')||
      Object.keys(data).sort().join('|')!=='data|manufacturable|scope|status')return fail(res,503);
    send(res,200,data);
   }finally{inflight.delete(sid)}
  }catch{if(!res.headersSent)fail(res,503);else res.destroy()}
 });
 server.requestTimeout=7000;server.headersTimeout=5000;server.keepAliveTimeout=1000;
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 host='127.0.0.1:'+server.address().port;
 return {baseUrl:'http://'+host,
  issue(capability,ttl=300000){
   if(!positive()||closed||!cap.test(capability)||!Number.isSafeInteger(ttl)||ttl<1||ttl>300000||sessions.size>=32)throw Error('LAB denied');
   const id=randomBytes(32).toString('hex');sessions.set(id,{cap:capability,expires:Date.now()+ttl});
   return {id,cookie:cookieName+'='+id,attributes:'HttpOnly; SameSite=Strict; Path=/adm-lab/; Max-Age='+Math.ceil(ttl/1000)};
  },
  revoke(id){sessions.delete(id)},
  async close(){closed=true;sessions.clear();server.closeAllConnections();await new Promise((resolve,reject)=>server.close(err=>err?reject(err):resolve()))}
 };
}
