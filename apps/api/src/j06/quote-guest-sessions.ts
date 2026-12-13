import { createHash, randomBytes } from 'node:crypto';

// Structural subset of the existing MET-13 dedicated PostgreSQL connection.
type Client = {query(sql:string,args?:unknown[]):Promise<{rows:Record<string,unknown>[];command:string}>;close():Promise<void>};
type Identity = Readonly<{database:string;role:string}>;
const hex=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const name=(value:unknown):value is string=>typeof value==='string'&&/^[a-z][a-z0-9_]{0,62}$/.test(value);
const fail=():never=>{throw Error('QUALIFICATION_GUEST_UNAVAILABLE');};
// Exact existing MET-12 owner derivation. The digest is an identifier, never a bearer credential.
const ownerOf=(token:unknown):string|null=>hex(token)?createHash('sha256').update('panokit:j06:qualification-session:v1:').update(token).digest('hex'):null;
const identitySql="select session_user::text as login,current_user::text as role,current_database() as db, r.rolsuper as superuser,r.rolbypassrls as bypassrls,r.rolcreaterole as createrole,r.rolcreatedb as createdb,r.rolreplication as replication from pg_catalog.pg_roles r where r.rolname=current_user";
const table='panokit_quote_private.guest_sessions';
const insertSql=`insert into ${table}(session_hash,issued_at,expires_at) select $1,t,t+$2::integer*interval '1 second' from (select clock_timestamp() as t) s returning session_hash`;
const quotaTable='panokit_quote_private.guest_issue_budget';
// One DB-wide fixed window, configured outside the request. UPDATE serializes writers.
const quotaSql=`with t as (select clock_timestamp() as now) update ${quotaTable} q set window_start=case when q.window_start+q.window_seconds*interval '1 second'<=t.now then t.now else q.window_start end, used=case when q.window_start+q.window_seconds*interval '1 second'<=t.now then 1 else q.used+1 end from t where q.singleton and (q.window_start+q.window_seconds*interval '1 second'<=t.now or q.used<q.max_issues) returning singleton`;
const revokeSql=`update ${table} set revoked_at=clock_timestamp() where session_hash=$1 and revoked_at is null returning session_hash`;
const activeSql=`select session_hash,(revoked_at is null and expires_at>clock_timestamp()) as active from ${table} where session_hash=$1`;
const result=(owner:string,active:boolean)=>Object.freeze({sessionHash:owner,active});
const one=(rows:Record<string,unknown>[],owner:string)=>rows.length===1&&rows[0].session_hash===owner;

/** Concrete qualification-only capability store. No route, grants, credentials, default
 * lifetime or activation. A request adapter must supply the actual bearer separately
 * from the quote payload; a digest alone never authorizes a transaction. */
export function createQualificationGuestSessions(connect:()=>Promise<Client>,identity:Identity,lifetimeSeconds:number){
  const {database,role}=identity;
  if(!name(database)||!name(role)||['postgres','j06_runtime'].includes(role)||['postgres','template0','template1'].includes(database)||!Number.isSafeInteger(lifetimeSeconds)||lifetimeSeconds<=0||lifetimeSeconds>2147483647)return fail();
  async function transaction<T>(work:(client:Client)=>Promise<T>):Promise<T>{
    let client:Client|undefined,started=false;
    try{
      client=await connect();
      const rows=(await client.query(identitySql)).rows,a=rows[0];
      if(rows.length!==1||a.login!==role||a.role!==role||a.db!==database||a.superuser!==false||a.bypassrls!==false||a.createrole!==false||a.createdb!==false||a.replication!==false)return fail();
      started=true;
      if((await client.query('begin isolation level serializable')).command!=='BEGIN')return fail();
      const value=await work(client);
      if((await client.query('commit')).command!=='COMMIT')return fail();
      started=false;return value;
    }catch{
      if(client&&started){try{await client.query('rollback');}catch{/* discard connection */}}
      return fail();
    }finally{if(client){try{await client.close();}catch{/* dedicated connection never reused */}}}
  }
  async function insertSession(client:Client):Promise<string>{
    const token=randomBytes(32).toString('hex'),owner=ownerOf(token)!;
    const r=await client.query(insertSql,[owner,lifetimeSeconds]);
    if(r.command!=='INSERT'||!one(r.rows,owner))return fail();
    return token;
  }
  return Object.freeze({
    // Compatibility for internal MET-15 callers; HTTP must use issueLimited only.
    async issue():Promise<string>{return transaction(insertSession);},
    async issueLimited():Promise<string|null>{
      return transaction(async client=>{
        const q=await client.query(quotaSql);
        if(q.command!=='UPDATE'||q.rows.length>1)return fail();
        if(q.rows.length===1){
          if(q.rows[0].singleton!==true)return fail();
          return insertSession(client);
        }
        const configured=await client.query(`select singleton from ${quotaTable} where singleton`);
        if(configured.command!=='SELECT'||configured.rows.length!==1||configured.rows[0].singleton!==true)return fail();
        return null;
      });
    },
    async revoke(token:unknown):Promise<boolean>{
      const owner=ownerOf(token);if(owner===null)return false;
      return transaction(async client=>{
        const r=await client.query(revokeSql,[owner]);
        if(r.command!=='UPDATE'||r.rows.length>1||(r.rows.length===1&&!one(r.rows,owner)))return fail();
        return r.rows.length===1;
      });
    },
    // One request / one bearer. These methods satisfy the existing MET-14 source contract.
    forBearer(token:unknown){
      const expected=ownerOf(token),locked=new WeakMap<Client,'pending'|'locked'>();
      return Object.freeze({
        async lockGuestSession(client:Client,owner:string){
          if(expected===null||owner!==expected||locked.has(client))return result(owner,false);
          locked.set(client,'pending');
          try{
            const r=await client.query(activeSql+' for share',[owner]);
            if(r.command==='SELECT'&&one(r.rows,owner)&&r.rows[0].active===true){locked.set(client,'locked');return result(owner,true);}
          }catch{/* fail closed */}
          locked.delete(client);return result(owner,false);
        },
        async checkGuestSession(client:Client,owner:string){
          if(expected===null||owner!==expected||locked.get(client)!=='locked')return result(owner,false);
          locked.delete(client);
          try{
            const r=await client.query(activeSql,[owner]);
            return result(owner,r.command==='SELECT'&&one(r.rows,owner)&&r.rows[0].active===true);
          }catch{return result(owner,false);}
        }
      });
    }
  });
}
