// LAB only, no token in browser, no user-selected scope.
export type Technical="review"|"feasible"|"correction"|"infeasible";
export type Bat="draft"|"awaiting"|"approved"|"refused"|"expired"|"replaced"|"locked";
export type Case={caseId:string;version:number;technical:Technical;bat:Bat;production:"not-released";manufacturable:false};
export type Queue={scope:"LAB";manufacturable:false;cases:Case[]};
const technical=["review","feasible","correction","infeasible"];
const bat=["draft","awaiting","approved","refused","expired","replaced","locked"];
function exact(v:unknown,keys:string[]):v is Record<string,unknown>{return !!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));}
export function parseQueue(v:unknown):Queue|null{
 if(!exact(v,["scope","manufacturable","cases"])||v.scope!=="LAB"||v.manufacturable!==false||!Array.isArray(v.cases)||v.cases.length>100)return null;
 const cases:Case[]=[];let previous="";
 for(const c of v.cases){
  if(!exact(c,["caseId","version","technical","bat","production","manufacturable"])||typeof c.caseId!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(c.caseId)||c.caseId<=previous||typeof c.version!=="number"||!Number.isSafeInteger(c.version)||c.version<0||typeof c.technical!=="string"||!technical.includes(c.technical)||typeof c.bat!=="string"||!bat.includes(c.bat)||c.production!=="not-released"||c.manufacturable!==false)return null;
  if(c.version===0&&c.bat!=="draft"||["approved","refused","awaiting","locked"].includes(c.bat)&&(c.version===0||c.technical!=="feasible"))return null;
  previous=c.caseId;cases.push({caseId:c.caseId,version:c.version,technical:c.technical as Technical,bat:c.bat as Bat,production:"not-released",manufacturable:false});
 }
 return {scope:"LAB",manufacturable:false,cases};
}
export async function readQueue(signal:AbortSignal):Promise<Queue|null>{
 try{
  if(typeof window==="undefined"||window.location.protocol!=="http:"||window.location.hostname!=="127.0.0.1"||signal.aborted)return null;
  const r=await fetch("/workshop/queue",{method:"POST",credentials:"same-origin",mode:"same-origin",redirect:"error",cache:"no-store",signal});
  if(r.status!==200||r.headers.get("content-type")!=="application/json; charset=utf-8"||r.headers.get("cache-control")!=="no-store"||r.headers.get("x-content-type-options")!=="nosniff")return null;
  const reader=r.body?.getReader();if(!reader)return null;
  let total=0;const chunks:Uint8Array[]=[];
  try{for(;;){const x=await reader.read();if(x.done)break;total+=x.value.length;if(total>40000||signal.aborted)return null;chunks.push(x.value);}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  const bytes=new Uint8Array(total);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}
  return signal.aborted?null:parseQueue(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)));
 }catch{return null;}
}
