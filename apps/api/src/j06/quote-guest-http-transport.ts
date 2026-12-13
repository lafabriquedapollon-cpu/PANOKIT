import type { IncomingMessage, ServerResponse } from 'node:http';
import { TLSSocket } from 'node:tls';
import { TextDecoder } from 'node:util';
import type { createQualificationGuestSessions } from './quote-guest-sessions';

const base='/j06/qualification';
const routes=new Set([base+'/session',base+'/session/revoke',base+'/quote',base+'/revalidate']);
const MAX=8192; // technical request limit, not industrial or commercial data
const tokenPattern=/^[a-f0-9]{64}$/;
const response=(res:ServerResponse,status:number,body:unknown)=>{
  res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store, private','pragma':'no-cache','x-content-type-options':'nosniff','referrer-policy':'no-referrer','vary':'Origin'});
  res.end(JSON.stringify(body));
};
const unavailable={status:'unavailable'};
const empty=(v:unknown)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===0;
const header=(req:IncomingMessage,key:string)=>{
  const values=req.rawHeaders.flatMap((v,i)=>i%2===0&&v.toLowerCase()===key?[req.rawHeaders[i+1]]:[]);
  return values.length===1?values[0]:undefined;
};
const hasHeader=(req:IncomingMessage,key:string)=>req.rawHeaders.some((v,i)=>i%2===0&&v.toLowerCase()===key);
const exactOrigin=(origin:string)=>{try{const u=new URL(origin);return u.protocol==='https:'&&u.origin===origin&&!u.username&&!u.password;}catch{return false;}};

type Store=ReturnType<typeof createQualificationGuestSessions>;
type QuoteResult=Readonly<{status:'stored'|'revalidated'|'unavailable';reason?:string}>;
/** Raw HTTP boundary, registered before body parsers. Explicit HTTPS and same-origin
 * browser policy; no cookie auth, no CORS, no proxy header trust. A TLS-terminating
 * deployment needs separate reviewed configuration; this candidate refuses it. */
export function createGuestHttpTransport(origin:string,store:Pick<Store,'issueLimited'|'revoke'>,quote:(input:unknown,bearer:string,revalidate:boolean)=>Promise<QuoteResult>){
  if(!exactOrigin(origin))throw Error('QUALIFICATION_HTTP_CONFIGURATION');
  return async function handle(req:IncomingMessage,res:ServerResponse):Promise<boolean>{
    const path=req.url??'';
    // Claim this namespace, including invalid suffixes/query strings, never fall through.
    if(!path.startsWith(base))return false;
    try{
      if(!(req.socket instanceof TLSSocket)||req.socket.encrypted!==true){response(res,403,unavailable);return true;}
      if(header(req,'origin')!==origin||header(req,'host')!==new URL(origin).host||hasHeader(req,'cookie')){response(res,403,unavailable);return true;}
      if(!routes.has(path)||req.method!=='POST'){response(res,404,unavailable);return true;}
      if(header(req,'content-type')!=='application/json'||hasHeader(req,'content-encoding')){response(res,415,unavailable);return true;}
      const issuance=path===base+'/session';
      const auth=header(req,'authorization');
      const token=typeof auth==='string'&&auth.startsWith('Bearer ')&&tokenPattern.test(auth.slice(7))?auth.slice(7):null;
      if(issuance?hasHeader(req,'authorization'):token===null){response(res,403,unavailable);return true;}
      const declared=header(req,'content-length');
      if(declared!==undefined&&(!/^\d+$/.test(declared)||Number(declared)>MAX)){response(res,413,unavailable);return true;}
      const chunks:Buffer[]=[];let bytes=0;
      // Stop buffering above the bound; drain remaining bytes without storing them.
      for await(const chunk of req.iterator({destroyOnReturn:false})){const b=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);bytes+=b.length;if(bytes>MAX){req.resume();response(res,413,unavailable);return true;}chunks.push(b);}
      let input:unknown;
      try{input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{response(res,400,unavailable);return true;}
      if(issuance||path===base+'/session/revoke'){
        if(!empty(input)){response(res,400,unavailable);return true;}
        if(issuance){const issued=await store.issueLimited();response(res,issued===null?429:201,issued===null?unavailable:{status:'issued',token:issued});return true;}
        // Same response whether revoked or already absent; no session-existence oracle.
        await store.revoke(token);response(res,200,{status:'revoked'});return true;
      }
      const value=await quote(input,token!,path===base+'/revalidate');
      // Never expose internal failure reasons or distinguish invalid/foreign sessions.
      if(value.status==='unavailable'){response(res,409,unavailable);return true;}
      response(res,200,value);return true;
    }catch{if(!res.headersSent)response(res,503,unavailable);else res.end();return true;}
  };
}
