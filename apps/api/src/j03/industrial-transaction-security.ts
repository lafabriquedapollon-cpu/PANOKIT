import {recognizeVerifiedSession,type SupabaseFreshUserReader} from '../j04/live-session-readonly';
import type {SupabaseTokenVerifier} from '../j04/pricing-admin-identity-gate';
import type {IndustrialDraftConnection,IndustrialDraftSession,IndustrialDraftEvidence} from './industrial-pg-draft';
import type {IndustrialReviewBinding} from './industrial-management';
import {verifiedIndustrialProof} from './industrial-management';
import {industrialDigest} from './industrial-admission';
import {industrialV2Digest,type IndustrialV2} from './industrial-contract-v2';

type Obj=Record<string,unknown>;
const exact=(v:unknown,keys:readonly string[]):v is Obj=>!!v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&'value'in d&&d.enumerable;});
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const time=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0;
type Principal=Readonly<{userId:string;sessionId:string;aal:string;expiresAt:number}>;

/** Trusted backend source, deliberately not installed. It must lock authoritative
 * user AND session state on tx until commit, serialize revocation/disable changes,
 * enforce effective lifetime/inactivity/other configured session policy and return
 * DB clock + effective deadline. Row existence alone is insufficient. No JWT,
 * pricing ACL, caller metadata or browser-provided principal reaches this source. */
export interface IndustrialSessionSource {
 lockCurrent(tx:IndustrialDraftConnection,userId:string,sessionId:string):Promise<unknown>;
}
export function createIndustrialTransactionSession(issuer:string,verifier:SupabaseTokenVerifier,userReader:SupabaseFreshUserReader,source:IndustrialSessionSource):IndustrialDraftSession{
 const leases=new WeakMap<IndustrialDraftConnection,Principal>();
 const current=async(tx:IndustrialDraftConnection,p:Principal)=>{
  const v=await source.lockCurrent(tx,p.userId,p.sessionId);
  return exact(v,['userId','sessionId','userActive','sessionActive','aal','nowMs','validUntilMs'])&&
   v.userId===p.userId&&v.sessionId===p.sessionId&&v.userActive===true&&v.sessionActive===true&&v.aal===p.aal&&
   time(v.nowMs)&&time(v.validUntilMs)&&v.validUntilMs>v.nowMs&&p.expiresAt>v.nowMs/1000;
 };
 return {
  async lockVerifiedActor(tx,credential){
   leases.delete(tx);
   if(typeof credential!=='string'||credential.length>8192)return null;
   const match=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(credential);
   if(!match)return null;
   const p=await recognizeVerifiedSession(match[1],issuer,verifier,userReader);
   if(!p||!uuid(p.userId)||!uuid(p.sessionId)||!await current(tx,p))return null;
   leases.set(tx,p);return p.userId;
  },
  async checkVerifiedActor(tx,actor){
   const p=leases.get(tx);leases.delete(tx);
   return !!p&&p.userId===actor&&await current(tx,p);
  },
 };
}

/** Independent source must verify exact bytes/immutable object versions privately,
 * validate evidence applicability, access and revocation, and hold the authoritative
 * verification records stable on the same tx. Never infer verification from a draft.
 * No Storage access or verifier identity is installed by this contract. */
export interface IndustrialEvidenceSource {
 lockVerifiedSet(tx:IndustrialDraftConnection,document:IndustrialV2,binding:IndustrialReviewBinding):Promise<unknown>;
}
export function createIndustrialTransactionEvidence(source:IndustrialEvidenceSource):IndustrialDraftEvidence{
 return {async verify(tx,document,binding){
  if(document.legacy.formatId!==binding.formatId||document.legacy.revision!==binding.revision||
   industrialDigest(document.legacy)!==binding.legacyDigest||industrialV2Digest(document)!==binding.digest)return null;
  const v=await source.lockVerifiedSet(tx,document,binding);
  if(!exact(v,['formatId','revision','legacyDigest','digest','proofRef','verified','entries'])||
   !Array.isArray(v.entries)||v.entries.length!==document.legacy.evidence.length||Object.keys(v.entries).length!==v.entries.length)return null;
  const {entries,...proof}=v;
  if(!verifiedIndustrialProof(binding,proof))return null;
  const versions=new Set<string>();
  for(const expected of document.legacy.evidence){
   const matching=entries.filter(e=>exact(e,['kind','privateRef','sha256','version','verified','active'])&&e.kind===expected.kind);
   if(matching.length!==1)return null;
   const e=matching[0] as Obj;
   if(e.privateRef!==expected.privateRef||e.sha256!==expected.sha256||e.active!==true||e.verified!==true||
    typeof e.version!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(e.version))return null;
   const key=expected.privateRef+'\0'+e.version;if(versions.has(key))return null;versions.add(key);
  }
  return Object.freeze(proof);
 }};
}
