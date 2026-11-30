import { createHash } from "node:crypto";
/** Isolated authorization probe, not an authenticated public route or a reusable
 * authorization ticket. A future data operation MUST check inside its own
 * transaction. No write, export, manufacturing or LIVE capability is exposed. */
type Connection = {
  query(sql:string, params?:readonly string[]):Promise<{rows:Record<string,unknown>[]}>;
  close():Promise<void>;
};
export type CommercialLabConnect = () => Promise<Connection>;
const denied = () => ({status:"denied" as const,scope:"LAB" as const,manufacturable:false as const});
export async function probeCommercialLab(input:unknown, requested:unknown, connect:CommercialLabConnect) {
  if (process.env.CI !== "true" || process.env.J10_DISPOSABLE_PG17 !== "YES" ||
      typeof input !== "string" || !/^[a-f0-9]{64}$/.test(input) ||
      (requested !== "commercial:view" && requested !== "commercial:export")) return denied();
  let c:Connection|undefined, begun=false;
  try {
    c=await connect();
    const identity=await c.query("select session_user::text as login,current_user::text as role,current_database() as db,current_setting('server_version_num')::int as version,host(inet_server_addr()) as host");
    const r=identity.rows[0];
    if(identity.rows.length!==1 || r.login!=="j10_probe" || r.role!=="j10_probe" ||
      r.db!=="panokit_j10_security_lab" || r.version!==170012 || r.host!=="127.0.0.1") return denied();
    await c.query("begin isolation level read committed");begun=true;
    const hash=createHash("sha256").update(input).digest("hex");
    const result=await c.query("select j10_private.authorize_probe($1,$2) as allowed",[hash,requested]);
    const allowed=result.rows.length===1&&result.rows[0].allowed===true;
    await c.query("commit");begun=false;
    return allowed ? {status:"allowed" as const,scope:"LAB" as const,manufacturable:false as const} : denied();
  } catch {return denied();}
  finally {if(c){if(begun)await c.query("rollback").catch(()=>{});await c.close().catch(()=>{});}}
}
