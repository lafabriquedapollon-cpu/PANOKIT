import type { QuoteLabConnection } from './quote-pg-lab';
import { quotePolicyDigest, type UnifiedQuotePort } from './quote-policy';
import type { QualificationQuoteRepository, QualificationQuoteTransaction } from './quote-persistence';

// Reuse only the dedicated connection shape, not the historical LAB implementation or SQL.
type LegacyClient = Awaited<ReturnType<QuoteLabConnection>>;
// Require the real PostgreSQL command tag: COMMIT on an aborted transaction can return ROLLBACK.
type Client = Omit<LegacyClient,'query'> & {query(sql:string,args?:unknown[]):Promise<{rows:Record<string,unknown>[];command:string}>};
export type QualificationPgConnection = ()=>Promise<Client>;
type Selection = Parameters<UnifiedQuotePort['readSnapshot']>[0];
export type QualificationPgIdentity = Readonly<{database:string;role:string}>;
/** Trusted, unimplemented providers. Independent authentication must lock a valid session
 * and bind destination ownership and all current approvals on this very connection.
 * No network lookup or second connection may supply the approved snapshot mid-transaction. */
export type QualificationPgAuthority = {
  lockVerifiedSession(client:Client,sessionHash:string):Promise<boolean>;
  checkVerifiedSession(client:Client,sessionHash:string):Promise<boolean>;
  readOwnedSnapshot(client:Client,sessionHash:string,selection:Selection):Promise<unknown>;
};
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const name=(v:unknown):v is string=>typeof v==='string'&&/^[a-z][a-z0-9_]{0,62}$/.test(v);
const deny=():never=>{throw Error('QUALIFICATION_PG_UNAVAILABLE');};
const identitySql="select session_user::text as login,current_user::text as role,current_database() as db, r.rolsuper as superuser,r.rolbypassrls as bypassrls,r.rolcreaterole as createrole,r.rolcreatedb as createdb,r.rolreplication as replication from pg_catalog.pg_roles r where r.rolname=current_user";
const insertSql='insert into panokit_quote_private.qualification_quotes(session_hash,fingerprint,document) values($1,$2,$3::jsonb) on conflict(session_hash,fingerprint) do nothing returning fingerprint';
const readSql='select document from panokit_quote_private.qualification_quotes where session_hash=$1 and fingerprint=$2';

/** Unwired adapter candidate. Caller supplies a fresh connection (close must destroy it),
 * fixed server identity and trusted authority. No credential, route, grant or migration here.
 * Never use the historical j06_runtime or disposable legacy quote schema. */
export function createQualificationPgRepository(connect:QualificationPgConnection,identity:QualificationPgIdentity,authority:QualificationPgAuthority):QualificationQuoteRepository {
  const {database,role}=identity;
  if(!name(database)||!name(role)||role==='postgres'||role==='j06_runtime'||database==='postgres'||database==='template0'||database==='template1')return deny();
  return {async inTransaction<T>(owner:string,work:(tx:QualificationQuoteTransaction)=>Promise<T>):Promise<T>{
    if(!hash(owner))return deny();
    let c:Client|undefined,started=false,active=false;
    try{
      c=await connect();const client=c;
      const identityRows=(await client.query(identitySql)).rows;
      const actual=identityRows[0];
      if(identityRows.length!==1||actual.login!==role||actual.role!==role||actual.db!==database||actual.superuser!==false||actual.bypassrls!==false||actual.createrole!==false||actual.createdb!==false||actual.replication!==false)return deny();
      // Treat BEGIN error as uncertain state as well: close the dedicated connection.
      started=true;if((await client.query('begin isolation level serializable')).command!=='BEGIN')return deny();
      if(await authority.lockVerifiedSession(client,owner)!==true)return deny();
      active=true;
      const tx:QualificationQuoteTransaction={
        async readSnapshot(selection){if(!active)return deny();return authority.readOwnedSnapshot(client,owner,selection);},
        async insertIfAbsent(record){
          if(!active||record.schemaVersion!==1||record.sessionHash!==owner||record.quote.scope!=='qualification'||record.quote.orderable!==false||!hash(record.quote.fingerprint))return deny();
          // Validate plain canonical JSON before sending. MET-12 verifies exact read-back.
          quotePolicyDigest(record);
          const rows=(await client.query(insertSql,[owner,record.quote.fingerprint,JSON.stringify(record)])).rows;
          if(rows.length===0)return 'existing';
          if(rows.length!==1||rows[0].fingerprint!==record.quote.fingerprint)return deny();
          return 'inserted';
        },
        async readStored(fp){
          if(!active||!hash(fp))return deny();
          const rows=(await client.query(readSql,[owner,fp])).rows;
          if(rows.length>1)return deny();return rows.length===0?null:rows[0].document;
        }
      };
      let result:T;
      try{result=await work(tx);}finally{active=false;}
      if(await authority.checkVerifiedSession(client,owner)!==true)return deny();
      if((await client.query('commit')).command!=='COMMIT')return deny();
      started=false;return result;
    }catch(e){
      // Preserve domain rejection only after confirmed rollback. No automatic retry on conflict or ambiguous commit.
      if(c&&started){try{if((await c.query('rollback')).command!=='ROLLBACK')return deny();}catch{return deny();}}
      throw e;
    }finally{active=false;if(c){try{await c.close();}catch{/* dedicated connection never reused; no retry */}}}
  }};
}
