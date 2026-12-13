import { test } from 'node:test';
import { deepStrictEqual as eq, strictEqual as equal, ok } from 'node:assert';
import { PILOT_MODEL, REQUIRED_EVIDENCE, industrialDigest, type IndustrialRevision } from './j03/industrial-admission';
import { quotePolicyDigest, type QuotePolicy } from './j06/quote-policy';
import { persistQualificationQuote as persist, revalidateStoredQualificationQuote as revalidate, type QualificationQuoteRepository, type QualificationQuoteTransaction, type StoredQualificationQuote } from './j06/quote-persistence';

// All values are synthetic test fixtures, never industrial/commercial approval.
const industrial:IndustrialRevision={modelId:PILOT_MODEL,formatId:'test-format',revision:2,widthMm:100,heightMm:100,depthMm:10,labelFr:'Test',labelAr:'اختبار',evidence:REQUIRED_EVIDENCE.map(kind=>({kind,privateRef:'synthetic-evidence-'+kind,sha256:'a'.repeat(64)}))};
const ind=industrialDigest(industrial);
const approval={modelId:PILOT_MODEL,formatId:industrial.formatId,revision:2,digest:ind,status:'approved'};
const destinationRef='synthetic-destination-1';
const policy:QuotePolicy={scope:'qualification',modelId:PILOT_MODEL,formatId:industrial.formatId,industrialRevision:2,industrialDigest:ind,revision:3,currency:'MAD',base:{categoryId:'kit',netMinor:800},options:[{id:'option-a',categoryId:'kit',netMinor:80},{id:'option-b',categoryId:'service',netMinor:40}],fulfillment:{depots:[{id:'a',active:true,priority:1,products:[PILOT_MODEL],zones:['zone']},{id:'b',active:true,priority:2,products:[PILOT_MODEL],zones:['zone']}],deliveryRules:[{depotId:'a',productId:null,zoneId:null,charge:{kind:'fixed',netMinor:90}},{depotId:'b',productId:null,zoneId:null,charge:{kind:'distance',bands:[{minMeters:0,maxMeters:1000,netMinor:40},{minMeters:1000,maxMeters:2000,netMinor:120}]}}],pickupConfigs:[{depotId:'a',enabled:true,label:'Test A',address:'Test address',hours:'Test hours',conditions:'Test conditions',charge:{kind:'fixed',netMinor:20}},{depotId:'b',enabled:true,label:'Test B',address:'Test address',hours:'Test hours',conditions:'Test conditions',charge:{kind:'included'}}]},fulfillmentCategories:{pickup:'service',delivery:'service'},tax:{revision:4,currency:'MAD',rounding:'category-half-up',rates:[{categoryId:'kit',vatBps:1250},{categoryId:'service',vatBps:2500}]}};
const request={modelId:PILOT_MODEL,formatId:industrial.formatId,industrialRevision:2,policyRevision:3,taxRevision:4,options:['option-b','option-a'],fulfillment:{mode:'pickup',depotId:'a'}};
const delivery={...request,fulfillment:{mode:'delivery',destinationRef}};
const route={destinationRef,precision:'address',zoneId:'zone',distancesMeters:{a:500,b:500},revision:1,override:null};
function snap(p:QuotePolicy=policy,routing:unknown=null){return {industrial,industrialApproval:approval,policy:p,policyApproval:{scope:'qualification',status:'approved',revision:p.revision,digest:quotePolicyDigest(p)},routing};}
const sessionA='1'.repeat(64),sessionB='2'.repeat(64);
const no=(reason:string)=>({status:'unavailable',reason});
/** Test double only: transaction semantics are asserted, not a database proof. */
class Repo implements QualificationQuoteRepository {
  records=new Map<string,StoredQualificationQuote>();
  current:unknown=snap();
  events:string[]=[];
  commitFails=false;
  writeFails=false;
  wrongRead:unknown=undefined;
  async inTransaction<T>(owner:string,work:(tx:QualificationQuoteTransaction)=>Promise<T>):Promise<T>{
    this.events.push('begin');const pending=new Map(this.records), current=this.current;
    const tx:QualificationQuoteTransaction={
      readSnapshot:async()=>{this.events.push('snapshot');return current;},
      insertIfAbsent:async r=>{this.events.push('insert');if(this.writeFails)throw Error('private DB detail');equal(r.sessionHash,owner);const key=owner+':'+r.quote.fingerprint;if(pending.has(key))return 'existing';pending.set(key,structuredClone(r));return 'inserted';},
      readStored:async fp=>{this.events.push('read');return this.wrongRead!==undefined?this.wrongRead:structuredClone(pending.get(owner+':'+fp)??null);}
    };
    try{const result=await work(tx);if(this.commitFails)throw Error('commit uncertain');this.records=pending;this.events.push('commit');return result;}catch(e){this.events.push('rollback');throw e;}
  }
}
async function saved(repo:Repo,input:unknown=request,session=sessionA){const r=await persist(input,session,repo);ok(r.status==='stored',JSON.stringify(r));return r.quote;}
const check=(repo:Repo,fp:string,session=sessionA)=>revalidate({fingerprint:fp},session,repo);
test('one transaction reads current snapshot inserts verifies then commits',async()=>{const r=new Repo();const q=await saved(r);eq(r.events,['begin','snapshot','insert','read','commit']);equal(q.tax.totalMinor,1065);equal(q.orderable,false);equal(r.records.size,1);});
test('raw session never stored or returned; owner hash is separated from fingerprint',async()=>{const r=new Repo();const q=await saved(r);const row=[...r.records.values()][0];ok(/^[a-f0-9]{64}$/.test(row.sessionHash));ok(row.sessionHash!==sessionA&&row.sessionHash!==q.fingerprint);ok(!JSON.stringify([row,q]).includes(sessionA));});
test('identical replay deduplicates within one session',async()=>{const r=new Repo();const a=await saved(r);const b=await saved(r,{...request,options:['option-a','option-b']});equal(a.fingerprint,b.fingerprint);equal(r.records.size,1);});
test('same quote across sessions persists independently',async()=>{const r=new Repo();const a=await saved(r);const b=await saved(r,request,sessionB);equal(a.fingerprint,b.fingerprint);equal(r.records.size,2);});
test('cross-session read fails closed',async()=>{const r=new Repo();const q=await saved(r);eq(await check(r,q.fingerprint,sessionB),no('stored_quote_unavailable'));equal(r.events.at(-1),'rollback');});
test('adapter accidentally returns another session record: denied',async()=>{const r=new Repo();const q=await saved(r);r.wrongRead=[...r.records.values()][0];eq(await check(r,q.fingerprint,sessionB),no('stored_quote_unavailable'));});
test('valid revalidation reads current snapshot and never writes',async()=>{const r=new Repo();const q=await saved(r);r.events=[];const v=await check(r,q.fingerprint);ok(v.status==='revalidated');eq(v.quote,q);eq(r.events,['begin','read','snapshot','commit']);});
test('invalid trusted session blocks all transactions',async()=>{const r=new Repo();for(const v of [null,'invalid',{},undefined]){eq(await persist(request,v,r),no('invalid_request'));eq(await revalidate({fingerprint:'a'.repeat(64)},v,r),no('invalid_request'));}eq(r.events,[]);});
test('extra revalidation fields and malformed fingerprints denied before transaction',async()=>{const r=new Repo();for(const x of [{fingerprint:'bad'},{fingerprint:'a'.repeat(64),totalMinor:0},null,[]])eq(await revalidate(x,sessionA,r),no('invalid_request'));eq(r.events,[]);});
test('revalidation getter is not executed',async()=>{const r=new Repo();const x={};Object.defineProperty(x,'fingerprint',{get(){throw Error('getter');},enumerable:true});eq(await revalidate(x,sessionA,r),no('invalid_request'));eq(r.events,[]);});
test('client supplied amounts refused without insert',async()=>{const r=new Repo();eq(await persist({...request,totalMinor:1},sessionA,r),no('invalid_request'));eq(r.events,['begin','rollback']);equal(r.records.size,0);});
test('unapproved policy rolls back without insert',async()=>{const r=new Repo();r.current={...snap(),policyApproval:null};eq(await persist(request,sessionA,r),no('policy_unavailable'));eq(r.events,['begin','snapshot','rollback']);});
test('stale policy revision leaves immutable historical quote',async()=>{const r=new Repo();const q=await saved(r);r.current=snap({...policy,revision:5});eq(await check(r,q.fingerprint),no('stale_selection'));equal(r.records.size,1);eq([...r.records.values()][0].quote,q);});
test('withdrawn industrial approval rejects historical quote',async()=>{const r=new Repo();const q=await saved(r);r.current={...snap(),industrialApproval:{...approval,status:'withdrawn'}};eq(await check(r,q.fingerprint),no('industrial_unavailable'));});
test('new policy digest at same revision invalidates prior fingerprint',async()=>{const r=new Repo();const q=await saved(r);r.current=snap({...policy,base:{...policy.base,netMinor:801}});eq(await check(r,q.fingerprint),no('quote_changed'));});
test('city preview stored as history but never accepted',async()=>{const r=new Repo();r.current=snap(policy,{...route,precision:'city'});const q=await saved(r,delivery);equal(q.destinationPrecision,'city');eq(await check(r,q.fingerprint),no('address_required'));});
test('address recalculation creates distinct quote; prior city quote still invalid',async()=>{const r=new Repo();r.current=snap(policy,{...route,precision:'city'});const city=await saved(r,delivery);r.current=snap(policy,route);const address=await saved(r,delivery);ok(city.fingerprint!==address.fingerprint);eq(await check(r,city.fingerprint),no('address_required'));equal((await check(r,address.fingerprint)).status,'revalidated');equal(r.records.size,2);});
test('routing revision change rejects previous address quote',async()=>{const r=new Repo();r.current=snap(policy,route);const q=await saved(r,delivery);r.current=snap(policy,{...route,revision:2});eq(await check(r,q.fingerprint),no('quote_changed'));});
test('record corruption detected even if old fingerprint retained',async()=>{const r=new Repo();const q=await saved(r);const row=structuredClone([...r.records.values()][0]);r.wrongRead={...row,quote:{...row.quote,tax:{...row.quote.tax,totalMinor:1}}};eq(await check(r,q.fingerprint),no('stored_quote_unavailable'));});
test('foreign scope, orderable and schema records rejected',async()=>{const r=new Repo();const q=await saved(r);const row=[...r.records.values()][0];for(const v of [{...row,schemaVersion:2},{...row,quote:{...row.quote,scope:'LAB'}},{...row,quote:{...row.quote,orderable:true}}]){r.wrongRead=v;eq(await check(r,q.fingerprint),no('stored_quote_unavailable'));}});
test('missing stored record after insert rolls back',async()=>{const r=new Repo();r.wrongRead=null;eq(await persist(request,sessionA,r),no('storage_unavailable'));equal(r.records.size,0);equal(r.events.at(-1),'rollback');});
test('DB exception fails closed without leaking private error',async()=>{const r=new Repo();r.writeFails=true;eq(await persist(request,sessionA,r),no('storage_unavailable'));equal(r.records.size,0);equal(r.events.at(-1),'rollback');});
test('commit failure never returns success',async()=>{const r=new Repo();r.commitFails=true;eq(await persist(request,sessionA,r),no('storage_unavailable'));equal(r.records.size,0);equal(r.events.at(-1),'rollback');});
test('missing or unknown quote never recalculates',async()=>{const r=new Repo();eq(await check(r,'a'.repeat(64)),no('stored_quote_unavailable'));eq(r.events,['begin','read','rollback']);});
test('persisted record contains no private industrial evidence',async()=>{const r=new Repo();await saved(r);ok(!JSON.stringify([...r.records.values()]).includes('synthetic-evidence'));});
test('hostile proxy revalidation fails closed before opening transaction',async()=>{const r=new Repo();const input=new Proxy({fingerprint:'a'.repeat(64)},{ownKeys(){throw Error('invalid');}});eq(await revalidate(input,sessionA,r),no('invalid_request'));eq(r.events,[]);});
test('duplicate insert with nonidentical stored content refuses success',async()=>{const r=new Repo();await saved(r);const row=[...r.records.values()][0];r.wrongRead={...row,quote:{...row.quote,orderable:true}};eq(await persist(request,sessionA,r),no('storage_unavailable'));equal(r.records.size,1);equal(r.events.at(-1),'rollback');});
test('tax revision change refuses previous quote without updating history',async()=>{const r=new Repo();const q=await saved(r);r.current=snap({...policy,tax:{...policy.tax,revision:5}});eq(await check(r,q.fingerprint),no('stale_selection'));eq([...r.records.values()][0].quote,q);});
test('read snapshot failure cannot create a record',async()=>{const r:QualificationQuoteRepository={async inTransaction<T>(_owner:string,work:(tx:QualificationQuoteTransaction)=>Promise<T>):Promise<T>{return work({readSnapshot:async()=>{throw Error('offline');},insertIfAbsent:async()=>{throw Error('unexpected write');},readStored:async()=>null});}};eq(await persist(request,sessionA,r),no('calculation_unavailable'));});
