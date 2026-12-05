import {Pool, type PoolClient} from 'pg';
import {performance} from 'node:perf_hooks';

/** Review-only node-postgres boundary. No implicit configuration or runtime registration.
 * SQL is supplied exclusively by the trusted transaction runner, never by HTTP input.
 * Destroying a client isolates the handle; it does not prove remote termination. */
export type Statement = Readonly<{text:string;values:readonly unknown[]}>;
export type WireResult<T> = {command:string;rows:readonly T[]};
export interface WireHandle {
 execute<T>(s:Statement):Promise<WireResult<T>>;
 destroy():void;
 release():void;
}
type Client = Pick<PoolClient,'query'|'release'|'on'|'removeListener'>;
export interface Checkout {connect():Promise<Client>}
export type Expected = Readonly<{database:string;role:string;budgetMs:number}>;
const name = /^[a-z_][a-z0-9_]{0,62}$/;
const unavailable = ()=>Error('PG_WIRE_UNAVAILABLE');
export const identitySql = `SELECT current_database() AS db, session_user::text AS login, current_user::text AS role,
 r.rolsuper AS superuser, r.rolbypassrls AS bypass, r.rolcreaterole AS create_role,
 r.rolcreatedb AS create_db, r.rolreplication AS replication FROM pg_catalog.pg_roles r WHERE r.rolname=current_user`;
function checked(e:Expected):Expected {
 if(typeof e.database!=='string'||typeof e.role!=='string'||!name.test(e.database)||!name.test(e.role)||!Number.isSafeInteger(e.budgetMs)||e.budgetMs<1||e.budgetMs>5000)throw unavailable();
 return Object.freeze({database:e.database,role:e.role,budgetMs:e.budgetMs});
}
function byDeadline<T>(start:()=>Promise<T>,until:number,late?:(v:T)=>void):Promise<T>{
 return new Promise((resolve,reject)=>{
  let done=false;
  const finish=()=>{done=true;clearTimeout(timer);};
  const timer=setTimeout(()=>{finish();reject(unavailable());},Math.max(0,Math.ceil(until-performance.now())));
  Promise.resolve().then(()=>{if(done||performance.now()>=until)throw unavailable();return start();}).then(v=>{
   if(done||performance.now()>=until){if(!done){finish();reject(unavailable());}try{late?.(v);}catch{/* no success from cleanup */}return;}
   finish();resolve(v);
  },()=>{if(!done){finish();reject(unavailable());}});
 });
}
class Handle implements WireHandle {
 private closed=false;
 private busy=false;
 private readonly onError=()=>this.destroy();
 constructor(private readonly client:Client,private readonly ms:number){client.on('error',this.onError);}
 async execute<T>(s:Statement):Promise<WireResult<T>> {
  if(this.closed||this.busy){this.destroy();throw unavailable();}
  this.busy=true;
  try{
   const result=await byDeadline(()=>{if(this.closed)throw unavailable();return this.client.query(s.text,[...s.values]);},performance.now()+this.ms);
   if(this.closed||!result||Array.isArray(result)||typeof result.command!=='string'||!Array.isArray(result.rows))throw unavailable();
   return {command:result.command,rows:result.rows as T[]};
  }catch{this.destroy();throw unavailable();}
  finally{this.busy=false;}
 }
 destroy(){
  if(this.closed)return;this.closed=true;
  try{this.client.release(true);}catch{/* cannot infer remote state */}
  finally{this.client.removeListener('error',this.onError);}
 }
 // Never reuse a socket across operations or roles, even after acknowledged COMMIT.
 release(){this.destroy();}
}
export class CheckedPgWirePool {
 private readonly expected:Expected;
 constructor(private readonly pool:Checkout,expected:Expected){this.expected=checked(expected);}
 async checkout():Promise<WireHandle>{
  const e=this.expected,until=performance.now()+e.budgetMs;
  const client=await byDeadline(()=>this.pool.connect(),until,c=>c.release(true));
  const h=new Handle(client,e.budgetMs);
  try{
   const r=await byDeadline(()=>h.execute<Record<string,unknown>>({text:identitySql,values:[]}),until);
   const row=r.rows[0];
   if(r.command!=='SELECT'||r.rows.length!==1||!row||row.db!==e.database||row.login!==e.role||row.role!==e.role||
     ['superuser','bypass','create_role','create_db','replication'].some(k=>row[k]!==false))throw unavailable();
   return h;
  }catch{h.destroy();throw unavailable();}
 }
}
/** Explicit configuration only. Caller must independently authorize target and verify
 * endpoint/role membership/ACL. No connection is opened by constructing the pool. */
export type LabConfig = Expected & Readonly<{host:string;port:number;password:string;ca:string}>;
export function createLabPgWire(config:LabConfig){
 const e=checked(config);
 if(typeof config.host!=='string'||!/^[a-zA-Z0-9.-]{1,253}$/.test(config.host)||!Number.isInteger(config.port)||config.port<1||config.port>65535||
    typeof config.password!=='string'||!config.password||typeof config.ca!=='string'||!config.ca)throw unavailable();
 const pool=new Pool({host:config.host,port:config.port,database:e.database,user:e.role,password:config.password,
  ssl:{ca:config.ca,rejectUnauthorized:true},max:2,connectionTimeoutMillis:e.budgetMs,query_timeout:e.budgetMs,
  statement_timeout:e.budgetMs,lock_timeout:e.budgetMs,idle_in_transaction_session_timeout:e.budgetMs,
  idleTimeoutMillis:1000,allowExitOnIdle:true});
 pool.on('error',()=>{/* never log error objects or connection details */});
 return {wire:new CheckedPgWirePool(pool,e),close:()=>pool.end()};
}
