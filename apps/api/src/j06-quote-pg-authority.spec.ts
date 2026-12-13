import { test } from 'node:test';
import { deepStrictEqual as eq, strictEqual as equal, ok } from 'node:assert';
import { PILOT_MODEL, REQUIRED_EVIDENCE, industrialDigest, type IndustrialRevision } from './j03/industrial-admission';
import { calculateUnifiedQuote, quotePolicyDigest, type QuotePolicy } from './j06/quote-policy';
import { persistQualificationQuote as persist, revalidateStoredQualificationQuote as revalidate, type QualificationQuoteTransaction, type StoredQualificationQuote } from './j06/quote-persistence';

import { createHash } from 'node:crypto';
import { createQualificationPgRepository, type QualificationPgAuthority, type QualificationPgConnection } from './j06/quote-pg-qualification';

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
const identity={database:'panokit_qualification_test',role:'j06_qualification_test'};
const actual={login:identity.role,role:identity.role,db:identity.database,superuser:false,bypassrls:false,createrole:false,createdb:false,replication:false};
const ownerOf=(s:string)=>createHash('sha256').update('panokit:j06:qualification-session:v1:').update(s).digest('hex');
const ownerA=ownerOf(sessionA),ownerB=ownerOf(sessionB);
/** SQL protocol double. Not PostgreSQL, not an authentication provider. */
class Fixture {
  rows=new Map<string,StoredQualificationQuote>();
  events:string[]=[];
  statements:{sql:string;args:unknown[]}[]=[];
  current:unknown=snap();
  identityRows:Record<string,unknown>[]=[actual];
  locked=true;checked=true;denyDestination=false;commitFails=false;rollbackFails=false;beginFails=false;closeFails=false;
  wrongInsert=false;duplicateRead=false;writeFails=false;commitTag="COMMIT";rollbackTag="ROLLBACK";
  connectionCount=0;
  client:Awaited<ReturnType<QualificationPgConnection>>|undefined;
  connect:QualificationPgConnection=async()=>{
    this.connectionCount++;const pending=new Map(this.rows);let started=false;
    const client={query:async(sql:string,args:unknown[]=[])=>{
      this.statements.push({sql,args});
      if(sql.startsWith('select session_user')){this.events.push('identity');return {rows:this.identityRows,command:"SELECT"};}
      if(sql==='begin isolation level serializable'){this.events.push('begin');if(this.beginFails)throw Error('begin uncertain');started=true;return {rows:[],command:"BEGIN"};}
      if(sql==='rollback'){this.events.push('rollback');if(this.rollbackFails)throw Error('rollback uncertain');started=false;return {rows:[],command:this.rollbackTag};}
      if(sql==='commit'){this.events.push('commit');if(this.commitFails)throw Error('commit uncertain');equal(started,true);if(this.commitTag==="COMMIT")this.rows=pending;started=false;return {rows:[],command:this.commitTag};}
      equal(started,true);
      if(sql.startsWith('insert into panokit_quote_private.qualification_quotes')){
        this.events.push('insert');if(this.writeFails)throw Error('private DB detail');eq(args.length,3);
        const row=JSON.parse(String(args[2])) as StoredQualificationQuote;eq([args[0],args[1]],[row.sessionHash,row.quote.fingerprint]);
        const key=args[0]+':'+args[1];if(pending.has(key))return {rows:[],command:"INSERT"};pending.set(key,row);
        return {rows:[{fingerprint:this.wrongInsert?'bad':row.quote.fingerprint}],command:"INSERT"};
      }
      if(sql.startsWith('select document from panokit_quote_private.qualification_quotes')){
        this.events.push('read');eq(args.length,2);const row=pending.get(args[0]+':'+args[1]);return {rows:row?this.duplicateRead?[{document:row},{document:row}]:[{document:structuredClone(row)}]:[],command:"SELECT"};
      }
      throw Error('unexpected SQL');
    },close:async()=>{this.events.push('close');if(this.closeFails)throw Error('close failed');}};
    this.client=client;return client;
  };
  authority:QualificationPgAuthority={
    lockVerifiedSession:async(c,owner)=>{equal(c,this.client);ok(owner===ownerA||owner===ownerB);this.events.push('lock');return this.locked;},
    checkVerifiedSession:async(c,owner)=>{equal(c,this.client);ok(owner===ownerA||owner===ownerB);this.events.push('check');return this.checked;},
    readOwnedSnapshot:async(c,owner,selection)=>{equal(c,this.client);ok(owner===ownerA||owner===ownerB);this.events.push('snapshot');if(this.denyDestination&&selection.fulfillment.mode==='delivery')throw Error('destination denied');return this.current;}
  };
  repo(){return createQualificationPgRepository(this.connect,identity,this.authority);}
}
async function saved(f:Fixture,input:unknown=request,session=sessionA){const r=await persist(input,session,f.repo());ok(r.status==='stored',JSON.stringify(r));return r.quote;}
const check=(f:Fixture,fp:string,session=sessionA)=>revalidate({fingerprint:fp},session,f.repo());
import { industrialV2Digest } from './j03/industrial-contract-v2';
import { createQualificationPgAuthority, type QualificationAuthoritySources } from './j06/quote-pg-authority';
// Synthetic qualification documents only, no industrial or commercial approval.
const document={schema:'panokit-industrial-v2',legacy:industrial,manufacturer:{reference:'TEST',documentVersion:'1',documentDate:'2026-01-01'},details:{dimensions:{widthToleranceMm:1,heightToleranceMm:1,depthToleranceMm:1,massG:1},bom:[{id:'test',partRef:'TEST',material:'TEST',finish:'TEST',quantity:1,unit:'piece'}],electrical:{lighting:'TEST',supply:'TEST',ratedVoltageMv:1,ratedPowerMw:1,use:'indoor'},mounting:{method:'TEST',allowedSupports:'TEST',installationInstructions:'TEST',installerResponsibility:'TEST'},artwork:{usableWidthMm:1,usableHeightMm:1,frArRules:'TEST',logoRules:'TEST'},packaging:{widthMm:1,heightMm:1,depthMm:1,grossMassG:1,transportConstraints:'TEST'},commercial:{currency:'MAD',factoryCostMinor:1,leadMinDays:1,leadMaxDays:1,conditions:'TEST'},quality:{inspection:'TEST',acceptanceCriteria:'TEST',afterSalesLimits:'TEST'}}};
function industrialSource(d:unknown=document){return {document:d,legacyApproval:approval,v2Approval:{schema:'panokit-industrial-v2',modelId:PILOT_MODEL,formatId:industrial.formatId,revision:industrial.revision,legacyDigest:ind,digest:industrialV2Digest(d),status:'approved'}};}
function policySource(p:QuotePolicy={...policy,industrialV2Digest:industrialV2Digest(document)}){return {policy:p,policyApproval:{scope:'qualification',status:'approved',revision:p.revision,digest:quotePolicyDigest(p)}};}
class AuthorityFixture extends Fixture {
  industrialData:unknown=industrialSource();
  pricingData:unknown=policySource();
  routingData:unknown=undefined;
  sessionData:unknown=undefined;
  checkData:unknown=undefined;
  sources:QualificationAuthoritySources={
    lockGuestSession:async(c,owner)=>{equal(c,this.client);this.events.push('guest-lock');return this.sessionData===undefined?{sessionHash:owner,active:this.locked}:this.sessionData;},
    checkGuestSession:async(c,owner)=>{equal(c,this.client);this.events.push('guest-check');return this.checkData===undefined?{sessionHash:owner,active:this.checked}:this.checkData;},
    readIndustrialV2:async(c,format)=>{equal(c,this.client);equal(format,industrial.formatId);this.events.push('industry-v2');return this.industrialData;},
    readApprovedPolicy:async(c,format)=>{equal(c,this.client);equal(format,industrial.formatId);this.events.push('approved-policy');return this.pricingData;},
    readOwnedRouting:async(c,owner,destination)=>{equal(c,this.client);equal(destination,destinationRef);this.events.push('owned-routing');return this.routingData===undefined?{sessionHash:owner,routing:route}:this.routingData;}
  };
  override repo(){return createQualificationPgRepository(this.connect,identity,createQualificationPgAuthority(this.sources));}
}
test('authority reuses V2 and legacy approvals before storing, same connection',async()=>{const f=new AuthorityFixture();const q=await saved(f);eq(f.events,['identity','begin','guest-lock','industry-v2','approved-policy','insert','read','guest-check','commit','close']);equal(q.policyDigest,quotePolicyDigest(policySource().policy));equal(q.tax.totalMinor,1065);equal(q.orderable,false);ok(!JSON.stringify(q).includes('synthetic-evidence'));});
test('authority reads owned delivery resolution only for delivery',async()=>{const f=new AuthorityFixture();const q=await saved(f,delivery);equal(q.destinationRef,destinationRef);equal(q.destinationPrecision,'address');equal(q.tax.totalMinor,1090);ok(f.events.includes('owned-routing'));});
test('revalidation repeats authority checks on fresh connection',async()=>{const f=new AuthorityFixture();const q=await saved(f);f.events=[];equal((await check(f,q.fingerprint)).status,'revalidated');eq(f.events,['identity','begin','guest-lock','read','industry-v2','approved-policy','guest-check','commit','close']);});
test('session recognition without bound guest authority fails',async()=>{const f=new AuthorityFixture();f.sessionData={userId:'test',sessionId:'test',aal:'aal2',expiresAt:1};eq(await persist(request,sessionA,f.repo()),no('storage_unavailable'));eq(f.events,['identity','begin','guest-lock','rollback','close']);});
test('guest session wrong owner or inactive denies',async()=>{for(const x of [{sessionHash:ownerB,active:true},{sessionHash:ownerA,active:false},null,true]){const f=new AuthorityFixture();f.sessionData=x;eq(await persist(request,sessionA,f.repo()),no('storage_unavailable'));equal(f.rows.size,0);}});
test('precommit guest revocation denies inserted row',async()=>{const f=new AuthorityFixture();f.checked=false;eq(await persist(request,sessionA,f.repo()),no('storage_unavailable'));equal(f.rows.size,0);eq(f.events.slice(-3),['guest-check','rollback','close']);});
test('precommit owner mismatch rolls back',async()=>{const f=new AuthorityFixture();f.checkData={sessionHash:ownerB,active:true};eq(await persist(request,sessionA,f.repo()),no('storage_unavailable'));equal(f.rows.size,0);});
test('legacy-only industry approval cannot create V2 authority',async()=>{const f=new AuthorityFixture();f.industrialData={revision:industrial,approval};eq(await persist(request,sessionA,f.repo()),no('calculation_unavailable'));ok(!f.events.includes('approved-policy'));});
test('both approvals must remain approved',async()=>{for(const x of [{...industrialSource(),legacyApproval:{...approval,status:'withdrawn'}},{...industrialSource(),v2Approval:{...industrialSource().v2Approval,status:'withdrawn'}}]){const f=new AuthorityFixture();f.industrialData=x;eq(await persist(request,sessionA,f.repo()),no('calculation_unavailable'));equal(f.rows.size,0);}});
test('modified V2 document and incorrect binding denied',async()=>{const f=new AuthorityFixture();f.industrialData={...industrialSource(),document:{...document,manufacturer:{...document.manufacturer,reference:'CHANGED'}}};eq(await persist(request,sessionA,f.repo()),no('calculation_unavailable'));});
test('legacy-only tariff is refused even if its digest is approved',async()=>{const f=new AuthorityFixture();f.pricingData=policySource(policy);eq(await persist(request,sessionA,f.repo()),no('calculation_unavailable'));equal(f.rows.size,0);});
test('wrong V2 binding in approved policy denies',async()=>{const f=new AuthorityFixture();f.pricingData=policySource({...policy,industrialV2Digest:'b'.repeat(64)});eq(await persist(request,sessionA,f.repo()),no('calculation_unavailable'));});
test('policy digest must cover the exact V2 binding',async()=>{const f=new AuthorityFixture();f.pricingData={...policySource(),policyApproval:policySource(policy).policyApproval};eq(await persist(request,sessionA,f.repo()),no('calculation_unavailable'));});
test('withdrawn or missing approved policy fails closed',async()=>{for(const x of [null,{...policySource(),policyApproval:{...policySource().policyApproval,status:'withdrawn'}}]){const f=new AuthorityFixture();f.pricingData=x;eq(await persist(request,sessionA,f.repo()),no('calculation_unavailable'));}});
test('legacy LAB policy never substituted',async()=>{const f=new AuthorityFixture();f.pricingData={tariff:{scope:'LAB'},tariffApproval:{status:'approved'}};eq(await persist(request,sessionA,f.repo()),no('calculation_unavailable'));});
test('foreign or missing destination resolution denies before storage',async()=>{for(const x of [null,{sessionHash:ownerB,routing:route},{sessionHash:ownerA,routing:{...route,destinationRef:'synthetic-destination-2'}}]){const f=new AuthorityFixture();f.routingData=x;eq(await persist(delivery,sessionA,f.repo()),no('calculation_unavailable'));equal(f.rows.size,0);}});
test('V2-only changes with newly approved policy change fingerprint',async()=>{const f=new AuthorityFixture();const q=await saved(f);const newer={...document,manufacturer:{...document.manufacturer,reference:'TEST2'}};f.industrialData=industrialSource(newer);f.pricingData=policySource({...policy,industrialV2Digest:industrialV2Digest(newer)});eq(await check(f,q.fingerprint),no('quote_changed'));const next=await saved(f);ok(q.fingerprint!==next.fingerprint);equal(q.tax.totalMinor,next.tax.totalMinor);equal(f.rows.size,2);});
test('source exception or absent sources fail closed',async()=>{const f=new AuthorityFixture();f.sources={...f.sources,readIndustrialV2:async()=>{throw Error('private detail');}};eq(await persist(request,sessionA,f.repo()),no('calculation_unavailable'));equal(f.rows.size,0);});
test('copy rejects getters in upstream data without invoking them',async()=>{const f=new AuthorityFixture();let called=false;const malicious={...industrialSource()};Object.defineProperty(malicious,'document',{enumerable:true,get(){called=true;return document;}});f.industrialData=malicious;eq(await persist(request,sessionA,f.repo()),no('calculation_unavailable'));equal(called,false);});
test('direct use of engine with malformed optional V2 digest rejects policy',async()=>{const f=new Fixture();f.current=snap({...policy,industrialV2Digest:'bad'});eq(await persist(request,sessionA,f.repo()),no('policy_unavailable'));});
test('authority denies before lock, foreign connection and duplicate snapshot',async()=>{const f=new AuthorityFixture();const c=await f.connect();const a=createQualificationPgAuthority(f.sources);const selection={modelId:PILOT_MODEL,formatId:industrial.formatId,fulfillment:{mode:'pickup' as const,depotId:'a'}};let denied=false;try{await a.readOwnedSnapshot(c,ownerA,selection);}catch{denied=true;}ok(denied);equal(await a.lockVerifiedSession(c,ownerA),true);equal(await a.lockVerifiedSession(c,ownerA),false);const other={...c};denied=false;try{await a.readOwnedSnapshot(other,ownerA,selection);}catch{denied=true;}ok(denied);await a.readOwnedSnapshot(c,ownerA,selection);denied=false;try{await a.readOwnedSnapshot(c,ownerA,selection);}catch{denied=true;}ok(denied);equal(await a.checkVerifiedSession(c,ownerA),true);equal(await a.checkVerifiedSession(c,ownerA),false);});
test('existing engine still accepts legacy qualification only in isolated core path',async()=>{const r=await calculateUnifiedQuote(request,{readSnapshot:async()=>snap()});equal(r.status,'quoted');if(r.status==='quoted')equal(r.quote.orderable,false);});
