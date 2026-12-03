import {createHash} from 'node:crypto';

// LAB only: server-mediated read, independent of SQL RLS. Dependencies are
// trusted server adapters, never browser-provided role, order, key or policy.
const denied=()=>Object.freeze({status:'denied'});
const kinds=Object.freeze({guest:Object.freeze(['logo','bat']),workshop:Object.freeze(['production_preview'])});
const validTime=t=>Number.isSafeInteger(t)&&t>=0;
export function createDocumentReadLab({verifyIdentity,lookupScope,lookupDocument,lookupGrant,download,now}){
 function authorized(uid,id){
  const s=lookupScope(uid),d=lookupDocument(id),g=lookupGrant(uid,id),t=now();
  if(!s||!d||!g||!validTime(t)||s.active!==true||s.uid!==uid||
    !Object.hasOwn(kinds,s.role)||!kinds[s.role].includes(d.kind)||
    d.id!==id||s.order!==d.order||typeof s.order!=='string'||!s.order||
    (s.role==='workshop'&&(!s.factory||s.factory!==d.factory))||
    d.state!=='ready'||!validTime(d.retainUntil)||d.retainUntil<=t||
    !Number.isSafeInteger(d.generation)||d.generation<1||
    g.uid!==uid||g.doc!==id||g.generation!==d.generation||g.revoked!==false||
    !validTime(g.expires)||g.expires<=t||
    !/^fixture\/[a-z0-9-]+\.pdf$/.test(d.key)||!(/^[a-f0-9]{64}$/).test(d.digest)||
    !Number.isSafeInteger(d.size)||d.size<1||d.size>2000000)return null;
  return {key:d.key,digest:d.digest,size:d.size,generation:d.generation,kind:d.kind,order:d.order,factory:d.factory,role:s.role};
 }
 return async function read(token,id){
  try{
   if(typeof token!=='string'||!token||typeof id!=='string'||!(/^[a-z0-9-]{1,64}$/).test(id))return denied();
   const uid=await verifyIdentity(token);
   if(typeof uid!=='string'||!uid)return denied();
   const first=authorized(uid,id);
   if(!first)return denied();
   const bytes=await download(first.key);
   if(!Buffer.isBuffer(bytes)||bytes.length!==first.size||createHash('sha256').update(bytes).digest('hex')!==first.digest)return denied();
   // Recheck before handing bytes to caller; this is not a DB lease or a
   // transactional guarantee against later revocation of already delivered bytes.
   const last=authorized(uid,id);
   if(!last||JSON.stringify(first)!==JSON.stringify(last))return denied();
   return Object.freeze({status:'allowed',mime:'application/pdf',bytes:Buffer.from(bytes)});
  }catch{return denied();}
 };
}
