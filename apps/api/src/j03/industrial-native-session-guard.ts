import type {IndustrialSessionSource} from './industrial-transaction-security';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ns = 'panokit_industrial_private.';
function epoch(value: unknown): number | null {
  if (typeof value !== 'string' || !/^[0-9]{1,16}$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
/** Candidate composition source. Call only on the dedicated transaction from AUTH-01.
 * The policy row is disabled by default. No fallback, cached decisions or native grants.
 * The installed trigger/role/config qualification remains a separate mandatory gate. */
export function createIndustrialNativeSessionGuard(): IndustrialSessionSource {
  return {async lockCurrent(tx, userId, sessionId) {
    if (!uuid.test(userId) || !uuid.test(sessionId)) return null;
    // Stable lock order. Native writers never need an industrial dossier lock.
    const p = await tx.query('select singleton from '+ns+'auth_guard_policy where singleton and enabled for share');
    if (p.rows.length !== 1) return null;
    const u = await tx.query('select user_id from '+ns+'auth_guard_users where user_id=$1 for share',[userId]);
    if (u.rows.length !== 1 || u.rows[0].user_id !== userId) return null;
    const s = await tx.query('select session_id from '+ns+'auth_guard_sessions where session_id=$1 and user_id=$2 for share',[sessionId,userId]);
    if (s.rows.length !== 1 || s.rows[0].session_id !== sessionId) return null;
    // clock_timestamp evaluated after all locks; never use transaction-start now().
    const v = await tx.query(`with tick as materialized (select clock_timestamp() as at)
      select u.user_id::text as "userId",s.session_id::text as "sessionId",s.aal,
        (u.eligible and (u.banned_until is null or u.banned_until<=tick.at)) as "userActive",
        (p.enabled and p.qualified_until>tick.at and s.native_mode_known and s.first_party
         and (s.aal='aal2' or (s.aal='aal1' and p.allow_aal1))
         and (s.not_after is null or s.not_after>tick.at)
         and ((not s.native_v2 and s.active_v1_count=1) or (s.native_v2 and p.allow_v2 and s.active_v1_count=0))) as "sessionActive",
        floor(extract(epoch from tick.at)*1000)::text as "nowMs",
        floor(extract(epoch from least(p.qualified_until,coalesce(s.not_after,p.qualified_until)))*1000)::text as "validUntilMs"
      from ${ns}auth_guard_policy p cross join tick
      join ${ns}auth_guard_users u on u.user_id=$1
      join ${ns}auth_guard_sessions s on s.user_id=u.user_id and s.session_id=$2
      where p.singleton and p.enabled`,[userId,sessionId]);
    if (v.rows.length !== 1) return null;
    const r = v.rows[0];
    const nowMs = epoch(r.nowMs), validUntilMs = epoch(r.validUntilMs);
    if (r.userId !== userId || r.sessionId !== sessionId || r.userActive !== true || r.sessionActive !== true ||
      (r.aal !== 'aal1' && r.aal !== 'aal2') || nowMs === null || validUntilMs === null || validUntilMs <= nowMs) return null;
    return Object.freeze({userId,sessionId,userActive:true,sessionActive:true,aal:r.aal,nowMs,validUntilMs});
  }};
}
