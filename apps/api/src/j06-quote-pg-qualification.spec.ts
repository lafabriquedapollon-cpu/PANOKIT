import { test } from 'node:test';
import { deepStrictEqual as eq, strictEqual as equal, ok } from 'node:assert';
import { PILOT_MODEL, REQUIRED_EVIDENCE, industrialDigest, type IndustrialRevision } from './j03/industrial-admission';
import { quotePolicyDigest, type QuotePolicy } from './j06/quote-policy';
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
test('PG adapter uses one fresh serializable transaction and same connection for authority',async()=>{const f=new Fixture();const q=await saved(f);eq(f.events,['identity','begin','lock','snapshot','insert','read','check','commit','close']);equal(f.connectionCount,1);equal(q.tax.totalMinor,1065);equal(q.orderable,false);});
test('SQL parameters include scoped owner and fingerprint but never raw capability',async()=>{const f=new Fixture();const q=await saved(f);const insert=f.statements.find(x=>x.sql.startsWith('insert'))!;const read=f.statements.find(x=>x.sql.startsWith('select document'))!;eq(insert.args.slice(0,2),[ownerA,q.fingerprint]);eq(read.args,[ownerA,q.fingerprint]);ok(!JSON.stringify(f.statements).includes(sessionA));ok(insert.sql.includes('on conflict(session_hash,fingerprint) do nothing'));ok(read.sql.includes('where session_hash=$1 and fingerprint=$2'));});
test('fresh connections and immutable replay; owner key is independent',async()=>{const f=new Fixture();const q=await saved(f);equal((await saved(f)).fingerprint,q.fingerprint);equal((await saved(f,request,sessionB)).fingerprint,q.fingerprint);equal(f.rows.size,2);equal(f.connectionCount,3);});
test('stored quote revalidation rereads snapshot without insert',async()=>{const f=new Fixture();const q=await saved(f);f.events=[];equal((await check(f,q.fingerprint)).status,'revalidated');eq(f.events,['identity','begin','lock','read','snapshot','check','commit','close']);});
test('cross-session lookup does not reveal stored quote',async()=>{const f=new Fixture();const q=await saved(f);f.events=[];eq(await check(f,q.fingerprint,sessionB),no('stored_quote_unavailable'));eq(f.events,['identity','begin','lock','read','rollback','close']);});
test('wrong database or switched role refuses before transaction',async()=>{for(const row of [{...actual,db:'wrong'},{...actual,role:'other'},{...actual,login:'other'}]){const f=new Fixture();f.identityRows=[row];eq(await persist(request,sessionA,f.repo()),no('storage_unavailable'));eq(f.events,['identity','close']);}});
test('privileged and malformed connection identity denied',async()=>{for(const rows of [[],[actual,actual],...["superuser","bypassrls","createrole","createdb","replication"].map(k=>[{...actual,[k]:true}]),[{...actual,bypassrls:null}]]){const f=new Fixture();f.identityRows=rows;eq(await persist(request,sessionA,f.repo()),no('storage_unavailable'));eq(f.events,['identity','close']);}});
test('legacy runtime and invalid configured identities rejected without connection',()=>{const f=new Fixture();for(const bad of [{...identity,role:'j06_runtime'},{...identity,role:'postgres'},{...identity,database:'postgres'},{...identity,role:'bad;sql'}]){let threw=false;try{createQualificationPgRepository(f.connect,bad,f.authority);}catch{threw=true;}equal(threw,true);}equal(f.connectionCount,0);});
test('invalid capability never opens connection',async()=>{const f=new Fixture();eq(await persist(request,'bad',f.repo()),no('invalid_request'));eq(f.events,[]);});
test('unverified session denies before snapshot and storage',async()=>{const f=new Fixture();f.locked=false;eq(await persist(request,sessionA,f.repo()),no('storage_unavailable'));eq(f.events,['identity','begin','lock','rollback','close']);});
test('revocation at pre-commit check rolls back inserted quote',async()=>{const f=new Fixture();f.checked=false;eq(await persist(request,sessionA,f.repo()),no('storage_unavailable'));eq(f.events,['identity','begin','lock','snapshot','insert','read','check','rollback','close']);equal(f.rows.size,0);});
test('unowned destination cannot reach insert',async()=>{const f=new Fixture();f.denyDestination=true;f.current=snap(policy,route);eq(await persist(delivery,sessionA,f.repo()),no('calculation_unavailable'));eq(f.events,['identity','begin','lock','snapshot','rollback','close']);});
test('stale approved tariff refuses readback and preserves historical quote',async()=>{const f=new Fixture();const q=await saved(f);f.current=snap({...policy,revision:5});eq(await check(f,q.fingerprint),no('stale_selection'));equal(f.rows.size,1);});
test('invalid inserted fingerprint rolls back',async()=>{const f=new Fixture();f.wrongInsert=true;eq(await persist(request,sessionA,f.repo()),no('storage_unavailable'));equal(f.rows.size,0);equal(f.events.at(-2),'rollback');});
test('unexpected duplicate read rows rolls back',async()=>{const f=new Fixture();const q=await saved(f);f.duplicateRead=true;eq(await check(f,q.fingerprint),no('storage_unavailable'));equal(f.rows.size,1);});
test('write error fails closed without leaking private detail',async()=>{const f=new Fixture();f.writeFails=true;eq(await persist(request,sessionA,f.repo()),no('storage_unavailable'));equal(f.rows.size,0);eq(f.events.slice(-2),['rollback','close']);});
test('commit ambiguity never returns success or automatically retries',async()=>{const f=new Fixture();f.commitFails=true;eq(await persist(request,sessionA,f.repo()),no('storage_unavailable'));eq(f.events.slice(-3),['commit','rollback','close']);equal(f.connectionCount,1);});
test('rollback failure supersedes domain rejection and closes connection',async()=>{const f=new Fixture();f.rollbackFails=true;eq(await persist({...request,totalMinor:0},sessionA,f.repo()),no('storage_unavailable'));eq(f.events.slice(-2),['rollback','close']);});
test('begin failure still rolls back and closes dedicated connection',async()=>{const f=new Fixture();f.beginFails=true;eq(await persist(request,sessionA,f.repo()),no('storage_unavailable'));eq(f.events,['identity','begin','rollback','close']);});
test('city preview remains history and is never accepted',async()=>{const f=new Fixture();f.current=snap(policy,{...route,precision:'city'});const q=await saved(f,delivery);equal(q.destinationPrecision,'city');eq(await check(f,q.fingerprint),no('address_required'));equal(f.rows.size,1);});
test('escaped transaction reference cannot be used after callback completion',async()=>{const f=new Fixture();let escaped:QualificationQuoteTransaction|undefined;await f.repo().inTransaction(ownerA,async tx=>{escaped=tx;return true;});let denied=false;try{await escaped!.readStored('a'.repeat(64));}catch{denied=true;}equal(denied,true);eq(f.events,['identity','begin','lock','check','commit','close']);});
test('adapter rejects callback writing record for a foreign owner',async()=>{const f=new Fixture();const q=await saved(f);const row=[...f.rows.values()][0];let rejected=false;try{await f.repo().inTransaction(ownerB,tx=>tx.insertIfAbsent({...row,quote:q}));}catch{rejected=true;}equal(rejected,true);equal(f.rows.size,1);});
test('PostgreSQL ROLLBACK command tag on COMMIT is not success',async()=>{const f=new Fixture();f.commitTag='ROLLBACK';eq(await persist(request,sessionA,f.repo()),no('storage_unavailable'));equal(f.rows.size,0);eq(f.events.slice(-3),['commit','rollback','close']);});
test('rollback without expected command tag cannot preserve domain rejection',async()=>{const f=new Fixture();f.rollbackTag='UNKNOWN';eq(await persist({...request,totalMinor:0},sessionA,f.repo()),no('storage_unavailable'));equal(f.rows.size,0);});
