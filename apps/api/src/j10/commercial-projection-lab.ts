import { Controller, Get, Post, Req, Res, Inject, Module, type INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse, Server } from "node:http";
import type { AddressInfo } from "node:net";

type Connection={query(sql:string,params?:readonly (string|number|null)[]):Promise<{rows:Record<string,unknown>[]}>;close():Promise<void>};
export type ProjectionConnect=()=>Promise<Connection>;
type Operation="summary"|"orders"|"detail"|"export";
type Period={from:string;to:string};
const CONNECT=Symbol("J10_LAB_READER");
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const minor=/^(0|[1-9][0-9]{0,17})$/;
const enabled=()=>process.env.CI==="true"&&process.env.J10_DISPOSABLE_PG17==="YES";
class ApiFault extends Error {constructor(readonly status:number,readonly label:string){super(label)}}
const bad=()=>new ApiFault(400,"invalid_request");
const denied=()=>new ApiFault(403,"denied");
const unavailable=()=>new ApiFault(503,"unavailable");
function object(x:unknown):Record<string,unknown>{
 if(!x||typeof x!=="object"||Array.isArray(x))throw unavailable();
 return x as Record<string,unknown>;
}
function exact(x:Record<string,unknown>,keys:string[]){if(Object.keys(x).sort().join("|")!==keys.sort().join("|"))throw unavailable();}
function isUuid(x:unknown):x is string{return typeof x==="string"&&uuid.test(x)}
function isMinor(x:unknown):x is string{return typeof x==="string"&&minor.test(x)}
function isCount(x:unknown):x is number{return typeof x==="number"&&Number.isSafeInteger(x)&&x>=0}
function nullableCount(x:unknown){return x===null||isCount(x)}
function nullableMinor(x:unknown){return x===null||isMinor(x)}
function parseDay(x:string|null):number{
 if(!x||!/^\d{4}-\d{2}-\d{2}$/.test(x))throw bad();
 const n=Date.parse(x+"T00:00:00.000Z");
 if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==x||x<"2000-01-01"||x>"2100-01-01")throw bad();
 return n;
}
function period(q:URLSearchParams):Period{
 const from=q.get("from"),to=q.get("to"),a=parseDay(from),b=parseDay(to);
 if(!from||!to||b-a<86400000||b-a>31*86400000)throw bad();
 return {from,to};
}
function parse(req:IncomingMessage,op:Operation){
 const raw=req.url??"";
 if(raw.length>512||!raw.startsWith("/lab/commercial/")||raw.includes("#")||raw.includes("%")||raw.includes("+"))throw bad();
 const u=new URL(raw,"http://127.0.0.1"),q=u.searchParams;
 const keys=op==="detail"?[]:op==="orders"?["from","to","limit","after"]:["from","to"];
 for(const k of q.keys())if(!keys.includes(k)||q.getAll(k).length!==1)throw bad();
 if(op==="detail"){const id=u.pathname.split("/").at(-1);if(!isUuid(id))throw bad();return {id,params:[] as (string|number|null)[]}}
 const p=period(q);
 if(op==="orders"){
  const l=q.get("limit")??"20",after=q.get("after");
  if(!/^(?:[1-9]|[1-9][0-9]|100)$/.test(l)||(after!==null&&!isUuid(after)))throw bad();
  return {params:[p.from,p.to,after,Number(l)]};
 }
 return {params:[p.from,p.to]};
}
function item(value:unknown){
 const x=object(value);exact(x,["id","origin","acceptedMinor","simulatedPaidMinor","currency","contact","manufacturable"]);
 if(!isUuid(x.id)||x.origin!=="PANOKIT_WEB"||!isMinor(x.acceptedMinor)||!isMinor(x.simulatedPaidMinor)||
  BigInt(x.simulatedPaidMinor)>BigInt(x.acceptedMinor)||x.currency!=="MAD"||x.contact!==null||x.manufacturable!==false)throw unavailable();
 return x;
}
function projection(value:unknown,op:Operation,limit:number){
 const x=object(value);
 if(op==="detail")return item(x);
 if(op==="orders"){
  exact(x,["items","nextCursor"]);
  if(!Array.isArray(x.items)||x.items.length>limit||!(x.nextCursor===null||isUuid(x.nextCursor)))throw unavailable();
  const items=x.items.map(item);
  if(items.some((r,i)=>i>0&&String(items[i-1].id)>=String(r.id))||(x.nextCursor!==null&&(items.length!==limit||x.nextCursor!==items.at(-1)?.id)))throw unavailable();
  return {items,nextCursor:x.nextCursor};
 }
 if(op==="summary"){
  exact(x,["registeredOrders","invoicedHtMinor","confirmedOrders","simulatedReceivedTtcMinor","receivedTtcMinor","reconciliationGaps","basis","financeEvidence","paymentBasis"]);
  if(!isCount(x.registeredOrders)||!nullableMinor(x.invoicedHtMinor)||!nullableCount(x.confirmedOrders)||
   !isMinor(x.simulatedReceivedTtcMinor)||x.receivedTtcMinor!==null||!nullableCount(x.reconciliationGaps)||
   (typeof x.confirmedOrders==="number"&&x.confirmedOrders>x.registeredOrders)||
   x.basis!=="ORDER_CREATION_COHORT_UTC"||x.financeEvidence!=="SYNTHETIC_ONLY"||x.paymentBasis!=="GROSS_SIMULATED_NO_REFUNDS")throw unavailable();
  return x;
 }
 exact(x,["csv","sha256","rowCount","auditId"]);
 if(typeof x.csv!=="string"||x.csv.length>20000||!isCount(x.rowCount)||x.rowCount>100||!isUuid(x.auditId)||
  typeof x.sha256!=="string"||createHash("sha256").update(x.csv).digest("hex")!==x.sha256)throw unavailable();
 const lines=x.csv.split("\n");
 if(lines.shift()!=="order_id,origin,accepted_minor,simulated_paid_minor,currency"||lines.pop()!==""||lines.length!==x.rowCount||
  lines.some(line=>{const [id,origin,accepted,paid,currency,...rest]=line.split(",");return rest.length!==0||!isUuid(id)||origin!=="PANOKIT_WEB"||!isMinor(accepted)||!isMinor(paid)||BigInt(paid)>BigInt(accepted)||currency!=="MAD"}))throw unavailable();
 return x;
}
function headers(req:IncomingMessage,name:string){return req.rawHeaders.filter((_,i)=>i%2===0&&req.rawHeaders[i].toLowerCase()===name).length}
function bearer(req:IncomingMessage){
 const auth=req.headers.authorization;
 if(headers(req,"authorization")!==1||typeof auth!=="string"||!/^Bearer [a-f0-9]{64}$/.test(auth))throw new ApiFault(401,"authentication_required");
 return createHash("sha256").update(auth.slice(7)).digest("hex");
}
function send(res:ServerResponse,status:number,body:unknown){
 res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","no-store");
 res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Referrer-Policy","no-referrer");
 res.setHeader("Content-Security-Policy","default-src 'none'");res.end(JSON.stringify(body));
}
function failure(res:ServerResponse,e:unknown){
 const code=(e as {code?:unknown}|null)?.code;
 const f=e instanceof ApiFault?e:code==="42501"?denied():code==="22023"?bad():unavailable();
 send(res,f.status,{status:f.label,scope:"LAB",manufacturable:false});
}
@Controller("lab/commercial")
class CommercialController{
 constructor(@Inject(CONNECT) private readonly connect:ProjectionConnect){}
 @Get("summary") summary(@Req() req:IncomingMessage,@Res() res:ServerResponse){return this.handle(req,res,"summary")}
 @Get("orders") orders(@Req() req:IncomingMessage,@Res() res:ServerResponse){return this.handle(req,res,"orders")}
 @Get("orders/:id") detail(@Req() req:IncomingMessage,@Res() res:ServerResponse){return this.handle(req,res,"detail")}
 @Post("export") export(@Req() req:IncomingMessage,@Res() res:ServerResponse){return this.handle(req,res,"export")}
 private async handle(req:IncomingMessage,res:ServerResponse,op:Operation){
  let c:Connection|undefined,begun=false;
  try{
   if(!enabled())throw unavailable();
   const hash=bearer(req),input=parse(req,op);
   c=await this.connect();
   const id=await c.query("select session_user::text as login,current_user::text as role,current_database() as db,current_setting('server_version_num')::int as version,host(inet_server_addr()) as host");
   const r=id.rows[0];
   if(id.rows.length!==1||r.login!=="j10_probe"||r.role!=="j10_probe"||(r.db!=="panokit_j10_security_lab"&&!(process.env.J10_COMPOSE_J07==="YES"&&r.db==="panokit_j03_industrial_lab"))||r.version!==170012||r.host!=="127.0.0.1")throw unavailable();
   await c.query("begin isolation level read committed");begun=true;
   let data:unknown;
   if(op==="detail"){
    const q=await c.query("select id,origin,accepted_minor::text as \"acceptedMinor\",paid_minor::text as \"simulatedPaidMinor\",currency,null::text as contact,manufacturable from j10_private.read_commercial_order($1,$2)",[hash,input.id??null]);
    if(q.rows.length===0)throw new ApiFault(404,"not_found");
    if(q.rows.length!==1)throw unavailable();data=q.rows[0];
   }else{
    const sql=op==="summary"?"select j10_private.commercial_summary($1,$2,$3) as data":op==="orders"?"select j10_private.commercial_page($1,$2,$3,$4,$5) as data":"select j10_private.commercial_export($1,$2,$3) as data";
    const q=await c.query(sql,[hash,...input.params]);if(q.rows.length!==1)throw unavailable();data=q.rows[0].data;
   }
   const payload=projection(data,op,Number(input.params[3]??20));
   await c.query("commit");begun=false;
   send(res,200,{status:"ok",scope:"LAB",manufacturable:false,data:payload});
  }catch(e){if(c&&begun)await c.query("rollback").catch(()=>{});failure(res,e)}
  finally{if(c)await c.close().catch(()=>{})}
 }
}
@Module({})
class CommercialProjectionModule{}
/** Explicit CI-only bootstrap; never imported by AppModule or main. */
export async function startCommercialHttpLab(connect:ProjectionConnect):Promise<{baseUrl:string;close:()=>Promise<void>}>{
 if(!enabled())throw unavailable();
 let app:INestApplication|undefined;
 try{
  app=await NestFactory.create({module:CommercialProjectionModule,controllers:[CommercialController],providers:[{provide:CONNECT,useValue:connect}]},{logger:false,bodyParser:false,abortOnError:false});
  let host="";
  app.use((req:IncomingMessage,res:ServerResponse,next:()=>void)=>{
   try{
    if(!enabled()||req.socket.remoteAddress!=="127.0.0.1"||headers(req,"host")!==1||req.headers.host!==host||
      req.headers.origin!==undefined||req.headers.cookie!==undefined||req.headers["x-forwarded-for"]!==undefined||
      req.headers["x-forwarded-host"]!==undefined||req.headers.forwarded!==undefined)throw denied();
    if(req.headers["transfer-encoding"]!==undefined||(req.headers["content-length"]!==undefined&&req.headers["content-length"]!=="0"))throw bad();
    const path=(req.url??"").split("?")[0];
    const get=path==="/lab/commercial/summary"||path==="/lab/commercial/orders"||/^\/lab\/commercial\/orders\/[0-9a-f-]+$/.test(path);
    if(!(req.method==="GET"&&get)&&!(req.method==="POST"&&path==="/lab/commercial/export"))throw new ApiFault(404,"not_found");
    next();
   }catch(e){failure(res,e)}
  });
  await app.listen(0,"127.0.0.1");
  const server=app.getHttpServer() as Server;
  server.requestTimeout=5000;server.headersTimeout=5000;server.keepAliveTimeout=1000;
  host="127.0.0.1:"+(server.address() as AddressInfo).port;
  const active=app;
  return {baseUrl:"http://"+host,close:async()=>{server.closeAllConnections();await active.close()}};
 }catch(e){if(app)await app.close().catch(()=>{});throw e}
}
