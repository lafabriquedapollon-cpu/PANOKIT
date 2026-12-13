import { createHash } from 'node:crypto';
import { calculateUnifiedQuote, quotePolicyDigest, revalidateUnifiedQuote, type UnifiedQuotePort, type UnifiedQuoteResult } from './quote-policy';

type Quote = Extract<UnifiedQuoteResult, {status:'quoted'}>['quote'];
type Failure = Extract<UnifiedQuoteResult, {status:'unavailable'}> | Readonly<{status:'unavailable';reason:'storage_unavailable'|'stored_quote_unavailable'}>;
export type StoredQualificationQuote = Readonly<{schemaVersion:1;sessionHash:string;quote:Quote}>;
/** Trusted server transaction contract. The adapter MUST authorize the session independently,
 * bind destination ownership, use one serializable transaction/current approved snapshot,
 * insert immutably with unique (sessionHash,fingerprint), and return only after commit.
 * A rejected callback MUST roll back. No LAB SQL, public route, expiry or payment capability.
 */
export type QualificationQuoteTransaction = UnifiedQuotePort & {
  insertIfAbsent(record:StoredQualificationQuote):Promise<'inserted'|'existing'>;
  readStored(fingerprint:string):Promise<unknown>;
};
export type QualificationQuoteRepository = {
  inTransaction<T>(sessionHash:string,work:(tx:QualificationQuoteTransaction)=>Promise<T>):Promise<T>;
};
export type PersistedQuoteResult = Failure | Readonly<{status:'stored'|'revalidated';quote:Quote}>;
const fail=(reason:Failure['reason']):Failure=>Object.freeze({status:'unavailable',reason});
class Rollback extends Error { constructor(readonly result:Failure){super('QUOTE_ROLLBACK');} }
const abort=(reason:Failure['reason']):never=>{throw new Rollback(fail(reason));};
const fingerprint=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const sessionHash=(trustedSession:unknown):string|null=>fingerprint(trustedSession)?createHash('sha256').update('panokit:j06:qualification-session:v1:').update(trustedSession).digest('hex'):null;
function exact(v:unknown,keys:readonly string[]):v is Record<string,unknown>{
  return v!==null&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null)&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return d!==undefined&&Object.hasOwn(d,'value')&&d.enumerable;});
}
const quoteKeys=['scope','orderable','currency','modelId','formatId','industrialRevision','industrialDigest','policyRevision','policyDigest','options','fulfillment','destinationRef','destinationPrecision','routingDigest','tax','fingerprint'] as const;
/** Historical records are not trusted price authority. Check their integrity before fresh recalculation. */
function stored(v:unknown,owner:string,fp:string):StoredQualificationQuote|null{
  try{
    if(!exact(v,['schemaVersion','sessionHash','quote'])||v.schemaVersion!==1||v.sessionHash!==owner||!exact(v.quote,quoteKeys))return null;
    const q=v.quote;
    if(q.scope!=='qualification'||q.orderable!==false||q.currency!=='MAD'||q.fingerprint!==fp)return null;
    // Digest validation rejects getters, custom objects, non-canonical data and altered amounts.
    const body=Object.fromEntries(quoteKeys.filter(k=>k!=='fingerprint').map(k=>[k,q[k]]));
    if(quotePolicyDigest(body)!==fp)return null;
    return v as unknown as StoredQualificationQuote;
  }catch{return null;}
}
function selection(q:Quote):unknown{
  return {modelId:q.modelId,formatId:q.formatId,industrialRevision:q.industrialRevision,policyRevision:q.policyRevision,taxRevision:q.tax.revision,options:q.options,fulfillment:q.fulfillment.mode==='pickup'?{mode:'pickup',depotId:q.fulfillment.pickup.depotId}:{mode:'delivery',destinationRef:q.destinationRef}};
}
async function run(repo:QualificationQuoteRepository,owner:string,work:(tx:QualificationQuoteTransaction)=>Promise<PersistedQuoteResult>):Promise<PersistedQuoteResult>{
  try{return await repo.inTransaction(owner,work);}catch(e){return e instanceof Rollback?e.result:fail('storage_unavailable');}
}
/** trustedSession is injected by an authenticated server adapter, never accepted from quote JSON.
 * City previews may be stored for history; they cannot be revalidated for acceptance.
 */
export async function persistQualificationQuote(input:unknown,trustedSession:unknown,repo:QualificationQuoteRepository):Promise<PersistedQuoteResult>{
  const owner=sessionHash(trustedSession);if(owner===null)return fail('invalid_request');
  return run(repo,owner,async tx=>{
    const result=await calculateUnifiedQuote(input,tx);
    if(result.status==='unavailable')throw new Rollback(result);
    const record:StoredQualificationQuote=Object.freeze({schemaVersion:1,sessionHash:owner,quote:result.quote});
    const outcome=await tx.insertIfAbsent(record);
    if(outcome!=='inserted'&&outcome!=='existing')return abort('storage_unavailable');
    const saved=stored(await tx.readStored(result.quote.fingerprint),owner,result.quote.fingerprint);
    if(!saved||quotePolicyDigest(saved)!==quotePolicyDigest(record))return abort('storage_unavailable');
    return Object.freeze({status:'stored',quote:result.quote});
  });
}
/** Fingerprint is an identifier, not an authorization token. Never reads another session's quote.
 * Revalidates in the same transaction and never updates history or authorizes an order.
 */
export async function revalidateStoredQualificationQuote(input:unknown,trustedSession:unknown,repo:QualificationQuoteRepository):Promise<PersistedQuoteResult>{
  const owner=sessionHash(trustedSession);
  if(owner===null)return fail('invalid_request');
  let fp:string;
  try{if(!exact(input,['fingerprint'])||!fingerprint(input.fingerprint))return fail('invalid_request');fp=input.fingerprint;}catch{return fail('invalid_request');}
  return run(repo,owner,async tx=>{
    const record=stored(await tx.readStored(fp),owner,fp);
    if(!record)return abort('stored_quote_unavailable');
    if(record.quote.destinationPrecision==='city')return abort('address_required');
    const fresh=await revalidateUnifiedQuote(selection(record.quote),fp,tx);
    if(fresh.status==='unavailable')throw new Rollback(fresh);
    if(quotePolicyDigest(fresh.quote)!==quotePolicyDigest(record.quote))return abort('stored_quote_unavailable');
    return Object.freeze({status:'revalidated',quote:fresh.quote});
  });
}
