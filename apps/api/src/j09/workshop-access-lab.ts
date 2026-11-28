import {createHash,randomBytes} from "node:crypto";
import {createServer,type IncomingMessage,type ServerResponse} from "node:http";
import type {AddressInfo} from "node:net";
import type {WorkshopQueue} from "./workshop-queue-lab";

type Workshop="a"|"b";
type Assignment={workshop:Workshop};
type Session={actor:string;assignment:Assignment;expires:number};
type QueueResult={status:"ok";value:WorkshopQueue}|{status:"unavailable"};
type Reader={read():Promise<QueueResult>};
const tokenPattern=/^[a-f0-9]{64}$/;
const hash=(token:string)=>createHash("sha256").update(token).digest("hex");
const unavailable=()=>({status:"unavailable" as const,manufacturable:false as const});

/** Synthetic, process-local LAB authority. Not Supabase Auth or MFA.
 * Only the trusted harness can provision assignments or sessions.
 * No browser-controlled role, user id, or workshop is accepted by transport. */
export function createWorkshopLabSessions(now=Date.now){
 const assignments=new Map<string,Assignment>(), sessions=new Map<string,Session>();
 function assign(actor:string,workshop:Workshop|null){
  if(!/^[a-z0-9-]{1,80}$/.test(actor))throw Error("LAB_ACTOR");
  if(workshop===null)assignments.delete(actor);
  else{if(workshop!=="a"&&workshop!=="b")throw Error("LAB_WORKSHOP");assignments.set(actor,{workshop});}
  for(const [key,value] of sessions)if(value.actor===actor)sessions.delete(key);
 }
 function issue(actor:string,ttl=60000){
  const assignment=assignments.get(actor);
  if(!assignment||!Number.isSafeInteger(ttl)||ttl<1||ttl>300000)throw Error("LAB_SESSION");
  for(const [key,value] of sessions)if(value.expires<=now())sessions.delete(key);
  if(sessions.size>=1000)throw Error("LAB_CAPACITY");
  const token=randomBytes(32).toString("hex");
  sessions.set(hash(token),{actor,assignment,expires:now()+ttl});return token;
 }
 function resolve(token:string):Session|null{
  if(!tokenPattern.test(token))return null;
  const key=hash(token),s=sessions.get(key);
  if(!s)return null;
  if(s.expires<=now()||assignments.get(s.actor)!==s.assignment){sessions.delete(key);return null;}
  return s;
 }
 return {assign,issue,revoke(token:string){if(tokenPattern.test(token))sessions.delete(hash(token));},resolve};
}

export function createWorkshopLabGate(sessions:ReturnType<typeof createWorkshopLabSessions>,readers:Readonly<Record<Workshop,Reader>>){
 return {async read(authorization:unknown){
  try{
   if(typeof authorization!=="string"||!/^Bearer [a-f0-9]{64}$/.test(authorization))return unavailable();
   const token=authorization.slice(7),before=sessions.resolve(token);
   if(!before)return unavailable();
   const result=await readers[before.assignment.workshop].read();
   if(sessions.resolve(token)!==before||result.status!=="ok")return unavailable();
   return result.value;
  }catch{return unavailable();}
 }};
}

/** Explicitly started only in isolated tests. Never registered in AppModule. */
export async function startWorkshopLabBroker(gate:ReturnType<typeof createWorkshopLabGate>){
 let origin="";
 function respond(res:ServerResponse,status:number,body:unknown){
  res.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff","cross-origin-resource-policy":"same-origin"});
  res.end(JSON.stringify(body));
 }
 function exactlyOne(req:IncomingMessage,name:string){
  let count=0;for(let i=0;i<req.rawHeaders.length;i+=2)if(req.rawHeaders[i].toLowerCase()===name)count++;
  return count===1;
 }
 const server=createServer(async(req,res)=>{
  try{
   if(req.method!=="POST"||req.url!=="/workshop/queue"||req.headers.host!==new URL(origin).host||
    req.headers.origin!==origin||!exactlyOne(req,"origin")||!exactlyOne(req,"authorization")||
    req.headers["transfer-encoding"]!==undefined||req.headers["content-length"]!=="0"||
    !exactlyOne(req,"content-length")){respond(res,403,unavailable());return;}
   const result=await gate.read(req.headers.authorization);
   respond(res,"status" in result?403:200,result);
  }catch{respond(res,403,unavailable());}
 });
 server.requestTimeout=5000;server.headersTimeout=5000;
 await new Promise<void>((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",()=>{server.off("error",reject);resolve();});});
 origin="http://127.0.0.1:"+(server.address() as AddressInfo).port;
 return {origin,close:()=>new Promise<void>((resolve,reject)=>{server.close(e=>e?reject(e):resolve());server.closeAllConnections();})};
}
