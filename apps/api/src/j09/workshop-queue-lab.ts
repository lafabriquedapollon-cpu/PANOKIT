import type {QuoteLabConnection} from "../j06/quote-pg-lab";
type Reader="j09_reader_a"|"j09_reader_b";
type Technical="review"|"feasible"|"correction"|"infeasible";
type Bat="draft"|"awaiting"|"approved"|"refused"|"expired"|"replaced"|"locked";
export type WorkshopCase={caseId:string;version:number;technical:Technical;bat:Bat;production:"not-released";manufacturable:false};
export type WorkshopQueue={scope:"LAB";manufacturable:false;cases:WorkshopCase[]};
type Outcome={status:"ok";value:WorkshopQueue}|{status:"unavailable"};
const fail=():Outcome=>({status:"unavailable"});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
function exact(v:unknown,keys:string[]):v is Record<string,unknown>{
 return !!v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(v,k)??{},"value"));
}
function project(v:unknown):WorkshopQueue|null{
 if(!exact(v,["scope","manufacturable","cases"])||v.scope!=="LAB"||v.manufacturable!==false||!Array.isArray(v.cases)||v.cases.length>100)return null;
 const cases:WorkshopCase[]=[];let previous="";
 for(const row of v.cases){
  if(!exact(row,["caseId","version","technical","bat","production","manufacturable"])||typeof row.caseId!=="string"||!uuid.test(row.caseId)||row.caseId<=previous||typeof row.version!=="number"||!Number.isSafeInteger(row.version)||row.version<0||typeof row.technical!=="string"||!["review","feasible","correction","infeasible"].includes(row.technical)||typeof row.bat!=="string"||!["draft","awaiting","approved","refused","expired","replaced","locked"].includes(row.bat)||row.production!=="not-released"||row.manufacturable!==false)return null;
  if(row.version===0&&row.bat!=="draft")return null;
  if(["approved","refused","awaiting","locked"].includes(row.bat)&&(row.version===0||row.technical!=="feasible"))return null;
  previous=row.caseId;cases.push({caseId:row.caseId,version:row.version,technical:row.technical as Technical,bat:row.bat as Bat,production:"not-released",manufacturable:false});
 }
 return {scope:"LAB",manufacturable:false,cases};
}
/** Server-only dedicated reader. Constructor arguments are trusted deployment
 * configuration, NOT a browser role or request body. No J04 user session
 * integration yet; no controller or public route. The DB enforces workshop
 * isolation independently. No write port, no client capabilities. */
export function createWorkshopQueueLabReader(connect:QuoteLabConnection,role:Reader){
 if(role!=="j09_reader_a"&&role!=="j09_reader_b")throw Error("LAB_ROLE");
 return {async read():Promise<Outcome>{
  let c:Awaited<ReturnType<QuoteLabConnection>>|undefined,started=false;
  try{
   c=await connect();
   const check=await c.query("select session_user::text as login,current_user::text as role,current_database() as db");
   if(check.rows.length!==1||check.rows[0].login!==role||check.rows[0].role!==role||check.rows[0].db!=="panokit_j03_industrial_lab")return fail();
   await c.query("begin isolation level serializable read only");started=true;
   const rows=await c.query("select j08_private.read_workshop_queue_lab() as value");
   const value=rows.rows.length===1?project(rows.rows[0].value):null;
   if(!value)return fail();
   await c.query("commit");started=false;return {status:"ok",value};
  }catch{return fail();}
  finally{if(c){if(started)await c.query("rollback").catch(()=>{});await c.close().catch(()=>{});}}
 }};
}
