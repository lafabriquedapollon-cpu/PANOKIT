import {test} from "node:test";
import assert from "node:assert/strict";
import {EVENT_TYPES,ATTENTION_TYPE,eventIdentity,normalizeEvent,compareReplay,routeEvent,localAttention,type EventType} from "./j11/notification-engine-lab";
const id="11111111-1111-4111-8111-111111111111";
const corr="22222222-2222-4222-8222-222222222222";
const client="33333333-3333-4333-8333-333333333333";
const workshop="44444444-4444-4444-8444-444444444444";
const admin="55555555-5555-4555-8555-555555555555";
const other="66666666-6666-4666-8666-666666666666";
const occurredAt="2026-11-30T12:00:00.000Z",now=Date.parse(occurredAt)+1000;
const fixtures=[
 ["order.registered.v1","j10.commercial_audit","order","ORDER_REGISTERED",0,["client","admin"]],
 ["workshop.case.opened.v1","j08.events","case","opened",0,["workshop"]],
 ["bat.correction.required.v1","j08.events","case","correction",0,["workshop","admin"]],
 ["bat.infeasible.v1","j08.events","case","infeasible",0,["workshop","admin"]],
 ["bat.action.required.v1","j08.link_events","case","issued",2,["client"]],
 ["bat.approved.v1","j08.bat_decisions","case","approved",2,["client","workshop"]],
 ["bat.refused.v1","j08.bat_decisions","case","refused",2,["client","workshop","admin"]],
 ["bat.expired.v1","j08.bat_expirations","case","expired",2,["client","admin"]],
 ["bat.superseded.v1","j08.events","case","superseded",2,["workshop","admin"]],
 ["payment.simulated.v1","j10.commercial_audit","order","SIMULATED_PAYMENT_RECORDED",0,["admin"]],
] as const;
function event(type:EventType="bat.action.required.v1"){
  const [eventType,sourceNamespace,aggregateType,code,aggregateVersion]=fixtures.find(row=>row[0]===type)!;
  const sourceId=sourceNamespace==="j08.bat_decisions"||sourceNamespace==="j08.bat_expirations"?id+":"+aggregateVersion:"7";
  return {schemaVersion:1,environment:"LAB",eventId:eventIdentity(sourceNamespace,sourceId,eventType),eventType,sourceNamespace,sourceId,aggregateType,aggregateId:id,aggregateVersion,correlationId:corr,occurredAt,payload:{code}};
}
function person(role:string,recipientRef:string,locale="fr",whatsappOptIn=true,smsAdmissible=true){
  return {recipientRef,role,locale,active:true,bound:true,whatsappOptIn,smsAdmissible};
}
function facts(e=event(),recipients=[person("client",client),person("workshop",workshop),person("admin",admin)]){
  return {environment:"LAB",eventId:e.eventId,aggregateId:e.aggregateId,aggregateVersion:e.aggregateVersion,current:true,
    invitation:e.eventType==="bat.action.required.v1"?{generationId:e.sourceId,pending:true,feasible:true,linkValid:true,expiresAt:now+10_000}:null,recipients};
}
function planned(e:unknown,f:unknown,t:unknown=now){
  const r=routeEvent(e,f,t);assert.equal(r.status,"planned");if(r.status!=="planned")throw Error("not planned");return r.intents;
}
test("J11 U00 exact dispatchable allowlist; local alert excluded",()=>{
  assert.deepEqual(EVENT_TYPES,fixtures.map(x=>x[0]));assert.equal(EVENT_TYPES.length,10);assert.equal(normalizeEvent({...event(),eventType:ATTENTION_TYPE}).status,"invalid");
});
for(const [type,source,aggregate,code,version,roles] of fixtures){
  test("J11 normalize "+type,()=>{
    const e=event(type),n=normalizeEvent(e);assert.equal(n.status,"valid");
    if(n.status!=="valid")throw Error("invalid");
    assert.equal(n.event.sourceNamespace,source);assert.equal(n.event.aggregateType,aggregate);assert.equal(n.event.payload.code,code);assert.equal(n.event.aggregateVersion,version);assert.match(n.digest,/^[a-f0-9]{64}$/);
    assert.ok(Object.isFrozen(n.event));assert.ok(Object.isFrozen(n.event.payload));
  });
  for(const locale of ["fr","ar"]){
    test("J11 roles/templates "+type+" "+locale,()=>{
      const e=event(type);const f=facts(e,[person("admin",admin,locale),person("client",client,locale),person("workshop",workshop,locale)]);
      const r=planned(e,f);
      assert.deepEqual(r.map(i=>i.role).sort(),[...roles].sort());
      for(const i of r){assert.equal(i.locale,locale);assert.equal(i.policyVersion,1);assert.equal(i.templateVersion,1);assert.equal(i.state,"PENDING");assert.ok(i.message?.startsWith("[LAB] "));assert.equal(i.channel,i.role==="client"?"WHATSAPP_FAKE":"INTERNAL");assert.ok(!i.message?.includes(id));assert.ok(Object.isFrozen(i));if(locale==="ar")assert.match(i.message??"",/\p{Script=Arabic}/u);}
      assert.ok(Object.isFrozen(r));
    });
  }
}
const invalids: Array<[string,()=>unknown]>=[
 ["null",()=>null],["array",()=>[event()]],["LIVE",()=>({...event(),environment:"LIVE"})],
 ["schema",()=>({...event(),schemaVersion:2})],["type",()=>({...event(),eventType:"toString"})],
 ["event identity",()=>({...event(),eventId:"0".repeat(64)})],["namespace",()=>({...event(),sourceNamespace:"j10.commercial_audit"})],
 ["aggregate kind",()=>({...event(),aggregateType:"order"})],["invalid reference",()=>({...event(),aggregateId:"+212600000000"})],
 ["correlation URL",()=>({...event(),correlationId:"https://example.invalid/"})],["unsafe version",()=>({...event(),aggregateVersion:Number.MAX_SAFE_INTEGER+1})],
 ["negative zero",()=>({...event(),aggregateVersion:-0})],["negative version",()=>({...event(),aggregateVersion:-1})],
 ["zero invitation",()=>({...event(),aggregateVersion:0})],["version fraction",()=>({...event(),aggregateVersion:1.5})],
 ["zero source",()=>({...event(),sourceId:"0"})],["source leading zero",()=>({...event(),sourceId:"07"})],
 ["source overflow",()=>({...event(),sourceId:"9223372036854775808"})],["wrong time zone",()=>({...event(),occurredAt:"2026-11-30T13:00:00+01:00"})],
 ["impossible date",()=>({...event(),occurredAt:"2026-02-30T12:00:00.000Z"})],["bad time",()=>({...event(),occurredAt:"invalid"})],
 ["extra phone",()=>({...event(),phone:"synthetic"})],["token payload",()=>({...event(),payload:{code:"issued",token:"synthetic"}})],
 ["OTP code",()=>({...event(),payload:{code:"123456"}})],["free text",()=>({...event(),payload:{code:"x".repeat(5000)}})],
 ["null payload",()=>({...event(),payload:null})],["missing payload",()=>{const e:Partial<ReturnType<typeof event>>=event();delete e.payload;return e;}],
 ["inherited",()=>Object.assign(Object.create({inherited:true}),event())],
 ["symbol",()=>({...event(),[Symbol("x")]:1})],["non-enumerable",()=>Object.defineProperty(event(),"payload",{enumerable:false})],
 ["getter",()=>Object.defineProperty(event(),"payload",{get(){throw Error("must not run");}})],
 ["wrong decision binding",()=>{const e=event("bat.approved.v1");return {...e,sourceId:other+":2",eventId:eventIdentity(e.sourceNamespace,other+":2",e.eventType)};}],
 ["wrong opening version",()=>({...event("workshop.case.opened.v1"),aggregateVersion:1})],
 ["wrong order version",()=>({...event("order.registered.v1"),aggregateVersion:1})],
];
for(const [name,make] of invalids)test("J11 reject "+name,()=>assert.deepEqual(normalizeEvent(make()),{status:"invalid"}));
test("J11 reject accessors without executing getter",()=>{
 let read=false;const e=Object.defineProperty(event(),"payload",{get(){read=true;return {code:"issued"};}});
 assert.equal(normalizeEvent(e).status,"invalid");assert.equal(read,false);
});
test("J11 canonical digest and replay/conflict",()=>{
 const e=event(), reverse=Object.fromEntries(Object.entries(e).reverse());
 assert.equal(compareReplay(e,reverse),"duplicate");assert.equal(compareReplay(e,{...e,correlationId:other}),"conflict");
 assert.equal(compareReplay(e,{...e,aggregateVersion:3}),"conflict");assert.equal(compareReplay(e,event("bat.approved.v1")),"distinct");
 assert.equal(compareReplay(event("bat.approved.v1"),event("bat.refused.v1")),"conflict");
 assert.equal(compareReplay(e,null),"invalid");assert.equal(compareReplay(e,{...e,occurredAt:"2026-11-30T12:00:01.000Z"}),"conflict");
 assert.notEqual(eventIdentity("a","bc","bat.action.required.v1"),eventIdentity("ab","c","bat.action.required.v1"));
});
test("J11 full int64 sequence remains exact",()=>{
 const e=event(),sourceId="9223372036854775807";assert.equal(normalizeEvent({...e,sourceId,eventId:eventIdentity(e.sourceNamespace,sourceId,e.eventType)}).status,"valid");
});
for(const wa of [false,true])for(const sms of [false,true])test("J11 consent "+wa+"/"+sms,()=>{
 const e=event();const [i]=planned(e,facts(e,[person("client",client,"fr",wa,sms)]));
 assert.equal(i.channel,wa?"WHATSAPP_FAKE":sms?"SMS_FAKE":null);
 assert.equal(i.state,wa||sms?"PENDING":"SUPPRESSED");assert.equal(i.message===null,!wa&&!sms);
});
test("J11 no dispatch to revoked, unbound or irrelevant recipient",()=>{
 const e=event();assert.deepEqual(planned(e,facts(e,[{...person("client",client),active:false},{...person("client",other),bound:false},person("admin",admin),person("workshop",workshop)])),[]);
});
test("J11 internal channel irrespective of client opt-in",()=>{
 const e=event("payment.simulated.v1"),r=planned(e,facts(e,[person("admin",admin,"fr",false,false)]));
 assert.equal(r[0].channel,"INTERNAL");assert.match(r[0].message??"",/SIMULÉ/);
});
test("J11 same intent across locale, channel and recipient order",()=>{
 const e=event("bat.refused.v1"),f=facts(e),a=planned(e,f),b=planned(e,{...f,recipients:[...f.recipients].reverse().map(r=>({...r,locale:"ar",whatsappOptIn:false}))});
 assert.deepEqual(a.map(x=>x.intentId),b.map(x=>x.intentId));assert.notEqual(a.find(x=>x.role==="client")?.channel,b.find(x=>x.role==="client")?.channel);
});
test("J11 distinct link renewal has distinct event and intent",()=>{
 const e=event(),sourceId="8",renewed={...e,sourceId,eventId:eventIdentity(e.sourceNamespace,sourceId,e.eventType)};
 assert.notEqual(planned(e,facts(e))[0].intentId,planned(renewed,facts(renewed))[0].intentId);
 assert.equal(routeEvent(renewed,{...facts(renewed),invitation:facts(e).invitation},now).status,"denied");
});
test("J11 duplicate or ambiguous recipients rejected",()=>{
 const e=event("bat.refused.v1");
 for(const recipients of [[person("client",client),person("admin",client)],[person("client",client),person("client",other)],[person("workshop",workshop),person("workshop",other)]]){
  assert.deepEqual(routeEvent(e,facts(e,recipients),now),{status:"denied",reason:"ambiguous"});
 }
 assert.equal(planned(e,facts(e,[person("admin",admin),person("admin",other)])).length,2);
});
test("J11 fail closed malformed authority facts",()=>{
 const e=event(),f=facts(e);
 for(const bad of [null,{...f,environment:"LIVE"},{...f,eventId:"0".repeat(64)},{...f,aggregateId:other},{...f,aggregateVersion:3},{...f,current:"true"},{...f,recipients:[person("client",client,"en")]},{...f,recipients:[{...person("client",client),phone:"synthetic"}]},{...f,recipients:[{...person("client",client),whatsappOptIn:1}]},{...f,recipients:Array(101).fill(person("client",client))},{...f,recipients:Array(1)},{...f,invitation:null},{...f,invitation:{...f.invitation,linkValid:"yes"}},{...f,invitation:{...f.invitation,generationId:"8"}}]){
  assert.deepEqual(routeEvent(e,bad,now),{status:"denied",reason:"invalid"});
 }
 assert.equal(routeEvent(e,f,NaN).status,"denied");assert.equal(routeEvent(e,f,now-2000).status,"denied");
});
test("J11 stale guards and TTL",()=>{
 const e=event(),f=facts(e);
 for(const bad of [{...f,current:false},...["pending","feasible","linkValid"].map(k=>({...f,invitation:{...f.invitation,[k]:false}})),{...f,invitation:{...f.invitation,expiresAt:now}}]){
  assert.deepEqual(routeEvent(e,bad,now),{status:"denied",reason:"stale"});
 }
 assert.equal(planned(e,f)[0].expiresAt,now+10_000);
 assert.equal(routeEvent(e,f,Date.parse(occurredAt)+86_400_000).status,"denied");
 const o=event("order.registered.v1");assert.equal(planned(o,facts(o))[0].expiresAt,Date.parse(occurredAt)+86_400_000);
});
test("J11 alert is local and deduplicable, never dispatchable",()=>{
 const e=event(),i=planned(e,facts(e))[0],a=localAttention({environment:"LAB",intentId:i.intentId,state:"DELIVERY_UNKNOWN"}),b=localAttention({environment:"LAB",intentId:i.intentId,state:"FAILED_FINAL"});
 assert.ok(a&&b);assert.equal(a.alertId,b.alertId);assert.equal(a.dispatchable,false);assert.equal(a.type,ATTENTION_TYPE);
 assert.equal(routeEvent(a,facts(e),now).status,"denied");
 for(const state of ["PENDING","CLAIMED","SIMULATED_ACCEPTED","RETRY_WAIT","SUPPRESSED","CANCELLED_STALE"])assert.equal(localAttention({environment:"LAB",intentId:i.intentId,state}),null);
 assert.equal(localAttention({environment:"LIVE",intentId:i.intentId,state:"FAILED_FINAL"}),null);
 assert.equal(localAttention({environment:"LAB",intentId:i.intentId,state:"FAILED_FINAL",extra:"no"}),null);
});
