import { matchesFutureTariffBinding, parseIndustrialV2, readVerifiedV2 } from '../j03/industrial-contract-v2';
import { copyCanonicalQuoteData, quotePolicyDigest, type UnifiedQuotePort } from './quote-policy';
import type { QualificationPgAuthority, QualificationPgConnection } from './quote-pg-qualification';

type Client=Awaited<ReturnType<QualificationPgConnection>>;
type Selection=Parameters<UnifiedQuotePort['readSnapshot']>[0];
/** Server-only source contracts. Implementations must independently authenticate the
 * guest capability, fence session validity and read current approvals/owned routing
 * on this same SERIALIZABLE connection. No network call or second connection.
 * A session identifier alone or historical LAB lease is not authentication. */
export type QualificationAuthoritySources=Readonly<{
  lockGuestSession(client:Client,owner:string):Promise<unknown>;
  checkGuestSession(client:Client,owner:string):Promise<unknown>;
  readIndustrialV2(client:Client,formatId:string):Promise<unknown>;
  readApprovedPolicy(client:Client,formatId:string):Promise<unknown>;
  readOwnedRouting(client:Client,owner:string,destinationRef:string):Promise<unknown>;
}>;
const deny=():never=>{throw Error('QUALIFICATION_AUTHORITY_UNAVAILABLE');};
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>obj(v)&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const session=(raw:unknown,owner:string):boolean=>{const s=copyCanonicalQuoteData(raw);return exact(s,['sessionHash','active'])&&s.sessionHash===owner&&s.active===true;};
/** Composes the existing industrial V2 verifier and MET-13 authority port. This
 * cannot provision or authenticate sessions itself; absent/unverified sources deny.
 * The V2 digest is part of the approved policy document and therefore its digest
 * and the MET-11 quote fingerprint, not an unsigned sidecar. */
export function createQualificationPgAuthority(sources:QualificationAuthoritySources):QualificationPgAuthority {
  const locked=new WeakMap<Client,{owner:string;read:boolean}>();
  return Object.freeze({
    async lockVerifiedSession(client:Client,owner:string){
      if(!hash(owner)||locked.has(client))return false;
      try{if(!session(await sources.lockGuestSession(client,owner),owner))return false;locked.set(client,{owner,read:false});return true;}catch{return false;}
    },
    async checkVerifiedSession(client:Client,owner:string){
      const state=locked.get(client);locked.delete(client);
      if(!state||state.owner!==owner)return false;
      try{return session(await sources.checkGuestSession(client,owner),owner);}catch{return false;}
    },
    async readOwnedSnapshot(client:Client,owner:string,selection:Selection){
      const state=locked.get(client);
      if(!state||state.owner!==owner||state.read)return deny();
      state.read=true;
      const industrial=copyCanonicalQuoteData(await sources.readIndustrialV2(client,selection.formatId));
      if(!exact(industrial,['document','legacyApproval','v2Approval']))return deny();
      const verified=await readVerifiedV2({readSnapshot:async()=>industrial});
      const doc=parseIndustrialV2(industrial.document);
      if(!verified||!doc||verified.binding.formatId!==selection.formatId||verified.binding.modelId!==selection.modelId)return deny();
      const pricing=copyCanonicalQuoteData(await sources.readApprovedPolicy(client,selection.formatId));
      if(!exact(pricing,['policy','policyApproval'])||!obj(pricing.policy))return deny();
      const p=pricing.policy,a=pricing.policyApproval;
      if(!matchesFutureTariffBinding(verified.binding,{modelId:p.modelId,formatId:p.formatId,industrialRevision:p.industrialRevision,industrialDigest:p.industrialDigest,industrialV2Digest:p.industrialV2Digest}))return deny();
      if(!exact(a,['scope','status','revision','digest'])||a.scope!=='qualification'||a.status!=='approved'||a.revision!==p.revision||a.digest!==quotePolicyDigest(p))return deny();
      let routing:unknown=null;
      if(selection.fulfillment.mode==='delivery'){
        const ref=selection.fulfillment.destinationRef;
        const owned=copyCanonicalQuoteData(await sources.readOwnedRouting(client,owner,ref));
        if(!exact(owned,['sessionHash','routing'])||owned.sessionHash!==owner||!obj(owned.routing)||owned.routing.destinationRef!==ref)return deny();
        routing=owned.routing;
      }
      // Only the original, verified legacy approval is projected; never manufacture it.
      return {industrial:doc.legacy,industrialApproval:industrial.legacyApproval,policy:p,policyApproval:a,routing};
    }
  });
}
