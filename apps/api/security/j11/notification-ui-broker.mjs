import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
const allowed=()=>process.env.CI==='true'&&process.env.J11_DISPOSABLE_PG17==='YES'&&process.env.J11_WORKER_LAB==='YES'&&process.env.J11_UI_LAB==='YES';
const roles=['adm','client','workshop'],langs=['fr','ar'];
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join('|')===[...keys].sort().join('|');
const iso=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const sts=['PENDING','CLAIMED','RETRY_WAIT','SUPPRESSED','CANCELLED_STALE','SIMULATED_ACCEPTED','FAILED_FINAL','DELIVERY_UNKNOWN'];
const events=['order.registered.v1','workshop.case.opened.v1','bat.correction.required.v1','bat.infeasible.v1','bat.action.required.v1','bat.approved.v1','bat.refused.v1','bat.expired.v1','bat.superseded.v1','payment.simulated.v1'];
function valid(role,x){
 if(role==='client')return exact(x,['state','openedAt','issuedAt','changedAt'])&&['normal','approved','refused','expired','replaced'].includes(x.state)&&iso(x.openedAt)&&iso(x.issuedAt)&&iso(x.changedAt);
 if(!exact(x,['rows','bounded'])||x.bounded!==100||!Array.isArray(x.rows)||x.rows.length>100)return false;
 return x.rows.every(r=>role==='adm'?exact(r,['ref','type','recipient','state','channel','version','occurredAt','lastAttempt','correlation'])&&/^NTF-[A-F0-9]{12}$/.test(r.ref)&&events.includes(r.type)&&['client','workshop','admin'].includes(r.recipient)&&sts.includes(r.state)&&[null,'INTERNAL','WHATSAPP_FAKE','SMS_FAKE'].includes(r.channel)&&Number.isSafeInteger(r.version)&&r.version>=0&&iso(r.occurredAt)&&(r.lastAttempt===null||iso(r.lastAttempt))&&/^COR-[A-F0-9]{12}$/.test(r.correlation):
 exact(r,['ref','state','version','decision','manufacturable'])&&/^DOS-[A-F0-9]{12}$/.test(r.ref)&&['normal','correction','infeasible','review'].includes(r.state)&&Number.isSafeInteger(r.version)&&r.version>=0&&[null,'approved','refused'].includes(r.decision)&&r.manufacturable===false);
}
const headers={'cache-control':'no-store, max-age=0','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY','cross-origin-resource-policy':'same-origin','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"};
const html=(role,lang)=>'<!doctype html><html lang="'+lang+'" dir="'+(lang==='ar'?'rtl':'ltr')+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>PANOKIT LAB</title><link rel="stylesheet" href="/j11-lab/style.css"><script type="module" src="/j11-lab/ui.mjs"></script></head><body data-role="'+role+'"><div id="root" aria-live="polite"></div></body></html>';
export async function startNotificationBroker(read){
 if(!allowed())throw Error('LAB only');
 const sessions=new Map(),busy=new Map(),host='127.0.0.1:39191';let closed=false;
 const maxSessions=32,readBudgetMs=5000;
 const purge=()=>{const now=performance.now();for(const [id,s] of sessions)if(s.expires<=now){sessions.delete(id);busy.get(id)?.abort();}};

 const assets={'/j11-lab/ui.mjs':['application/javascript; charset=utf-8',readFileSync(new URL('./notification-ui-lab.mjs',import.meta.url))],'/j11-lab/style.css':['text/css; charset=utf-8',readFileSync(new URL('./notification-ui-lab.css',import.meta.url))]};
 const send=(res,status,body,type='application/json; charset=utf-8')=>{res.writeHead(status,{...headers,'content-type':type});res.end(type.startsWith('application/json')?JSON.stringify(body):body)};
 const fail=(res,status)=>send(res,status,{status:status===403?'denied':'unavailable',scope:'LAB',manufacturable:false});
 const server=createServer({maxHeaderSize:8192},async(req,res)=>{
  try{
   const hc=name=>req.rawHeaders.filter((x,i)=>i%2===0&&x.toLowerCase()===name).length;
   if(!allowed()||closed||req.socket.remoteAddress!=='127.0.0.1'||hc('host')!==1||req.headers.host!==host||req.headers.authorization||req.headers.forwarded||Object.keys(req.headers).some(k=>k.startsWith('x-forwarded-'))||(req.headers.origin&&req.headers.origin!=='http://'+host)||(req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site'])))return fail(res,403);
   if(req.method!=='GET'||req.headers['transfer-encoding']||(req.headers['content-length']&&req.headers['content-length']!=='0'))return fail(res,403);
   if(Object.hasOwn(assets,req.url)){const [type,bytes]=assets[req.url];return send(res,200,bytes,type);}
   const page=/^\/j11-lab\/(adm|client|workshop)\/(fr|ar)$/.exec(req.url??'');
   if(page)return send(res,200,html(page[1],page[2]),'text/html; charset=utf-8');
   const route=/^\/j11-lab\/data\/(adm|client|workshop)$/.exec(req.url??'');if(!route)return fail(res,403);
   if(hc('cookie')!==1)return fail(res,403);
   const m=/^panokit_j11_lab=([a-f0-9]{64})$/.exec(req.headers.cookie??'');if(!m)return fail(res,403);
   const id=m[1],s=sessions.get(id),live=()=>allowed()&&!closed&&sessions.get(id)===s&&s.expires>performance.now();
   if(!s||!live()||s.role!==route[1])return fail(res,403);
   if(busy.has(id)||busy.size>=maxSessions)return fail(res,503);
   const controller=new AbortController(),signal=controller.signal,deadline=performance.now()+readBudgetMs;
   busy.set(id,controller);
   const timer=setTimeout(()=>controller.abort(),readBudgetMs);
   // Expiry must invalidate the session before cancellation, even at a timer boundary.
   // A monotonic clock prevents wall-clock adjustments from extending the TTL.
   const expiry=setTimeout(()=>{sessions.delete(id);controller.abort();},Math.max(0,Math.ceil(s.expires-performance.now())));
   const disconnect=()=>controller.abort();
   res.once('close',disconnect);
   const check=()=>{if(!live()||performance.now()>=deadline)controller.abort();signal.throwIfAborted();};
   const stopped=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('read stopped')),{once:true}));
   // Keep the concurrency slot until the actual reader settles, even if it ignores cancellation.
   const work=(async()=>{
    check();
    const first=await read(s.binding,signal);check();
    if(first===null)return null;
    const data=await read(s.binding,signal);check();
    return data;
   })().finally(()=>{busy.delete(id);});
   try{
    const data=await Promise.race([work,stopped]);check();
    if(data===null)return fail(res,403);
    if(!valid(s.role,data))return fail(res,503);
    const body={status:'ok',scope:'LAB',manufacturable:false,data};
    if(Buffer.byteLength(JSON.stringify(body))>65536)return fail(res,503);
    check();return send(res,200,body);
   }catch{
    if(!res.destroyed&&!res.writableEnded)return fail(res,live()?503:403);
   }finally{clearTimeout(timer);clearTimeout(expiry);res.removeListener('close',disconnect);}

  }catch{if(!res.headersSent)fail(res,503);else res.destroy();}
 });
 server.requestTimeout=5000;server.headersTimeout=3000;server.keepAliveTimeout=500;
 await new Promise((ok,bad)=>{server.once('error',bad);server.listen(39191,'127.0.0.1',ok)});
 return {baseUrl:'http://'+host,issue(role,binding,ttl=300000){
  if(!allowed()||closed||!roles.includes(role)||!Number.isInteger(ttl)||ttl<1||ttl>300000)throw Error('denied');
  purge();if(sessions.size>=maxSessions)throw Error('denied');
  const id=randomBytes(32).toString('hex');sessions.set(id,{role,binding:Object.freeze({...binding}),expires:performance.now()+ttl});return id;
 },revoke(id){sessions.delete(id);busy.get(id)?.abort();},async close(){closed=true;sessions.clear();for(const c of busy.values())c.abort();server.closeAllConnections();await new Promise((ok,bad)=>server.close(e=>e?bad(e):ok()));}};
}
