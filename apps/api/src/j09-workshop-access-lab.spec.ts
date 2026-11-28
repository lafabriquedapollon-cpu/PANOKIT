import {test} from "node:test";
import assert from "node:assert/strict";
import {createWorkshopLabSessions,createWorkshopLabGate,startWorkshopLabBroker} from "./j09/workshop-access-lab";
import type {WorkshopQueue} from "./j09/workshop-queue-lab";
const queue:WorkshopQueue={scope:"LAB",manufacturable:false,cases:[]};
const deny={status:"unavailable",manufacturable:false};
function setup(){
 let now=1000,a=0,b=0;
 const s=createWorkshopLabSessions(()=>now);
 s.assign("operator-a","a");s.assign("operator-b","b");
 const gate=createWorkshopLabGate(s,{a:{async read(){a++;return {status:"ok",value:queue};}},b:{async read(){b++;return {status:"ok",value:queue};}}});
 return {s,gate,t:s.issue("operator-a"),u:s.issue("operator-b"),counts:()=>[a,b],advance:()=>{now+=60001;}};
}
test("J09-A2 U01 server assignment selects only the correct reader",async()=>{
 const f=setup();assert.deepEqual(await f.gate.read("Bearer "+f.t),queue);assert.deepEqual(f.counts(),[1,0]);
 assert.deepEqual(await f.gate.read("Bearer "+f.u),queue);assert.deepEqual(f.counts(),[1,1]);
});
test("J09-A2 U02 invalid missing and forged credentials never reach SQL",async()=>{
 const f=setup();for(const x of [undefined,[],f.t,"Bearer "+"0".repeat(64),"Bearer "+f.t+" a"])assert.deepEqual(await f.gate.read(x),deny);
 assert.deepEqual(f.counts(),[0,0]);assert.throws(()=>f.s.issue("unassigned"));
});
test("J09-A2 U03 expiry revocation and reassignment invalidate existing sessions",async()=>{
 const f=setup();f.s.revoke(f.t);assert.deepEqual(await f.gate.read("Bearer "+f.t),deny);
 f.s.assign("operator-b","a");assert.deepEqual(await f.gate.read("Bearer "+f.u),deny);
 const t=f.s.issue("operator-b");assert.deepEqual(await f.gate.read("Bearer "+t),queue);assert.deepEqual(f.counts(),[1,0]);
 f.advance();assert.deepEqual(await f.gate.read("Bearer "+t),deny);
});
test("J09-A2 U04 revocation during database read discards projection",async()=>{
 const f=setup();const gate=createWorkshopLabGate(f.s,{a:{async read(){f.s.revoke(f.t);return {status:"ok",value:queue};}},b:{async read(){throw Error("wrong");}}});
 assert.deepEqual(await gate.read("Bearer "+f.t),deny);
});
test("J09-A2 U05 reader failure is generic and fails closed",async()=>{
 const f=setup();const gate=createWorkshopLabGate(f.s,{a:{async read(){throw Error("private database error");}},b:{async read(){return {status:"unavailable"};}}});
 assert.deepEqual(await gate.read("Bearer "+f.t),deny);assert.deepEqual(await gate.read("Bearer "+f.u),deny);
});
test("J09-A2 U06 loopback HTTP rejects spoofed scope, origin, method and missing credentials",async()=>{
 const f=setup(),broker=await startWorkshopLabBroker(f.gate);
 try{
 const headers={origin:broker.origin,authorization:"Bearer "+f.t};
 for(const [path,init] of [["/workshop/queue?workshop=b",{method:"POST",headers}],["/workshop/queue",{method:"POST",headers,body:'{"workshop":"b"}'}],["/workshop/queue",{method:"POST",headers:{...headers,origin:"https://foreign.invalid"}}],["/workshop/queue",{method:"GET",headers}],["/workshop/queue",{method:"POST",headers:{origin:broker.origin}}]] as const){
 const r=await fetch(broker.origin+path,init);assert.equal(r.status,403);assert.deepEqual(await r.json(),deny);assert.equal(r.headers.get("cache-control"),"no-store");
 }
 assert.deepEqual(f.counts(),[0,0]);
 const r=await fetch(broker.origin+"/workshop/queue",{method:"POST",headers});assert.equal(r.status,200);assert.deepEqual(await r.json(),queue);
 }finally{await broker.close();}
});
