import {test} from "node:test";
import assert from "node:assert/strict";
import {createWorkshopQueueLabReader} from "./j09/workshop-queue-lab";
const row={caseId:"11111111-1111-4111-8111-111111111111",version:2,technical:"feasible",bat:"approved",production:"not-released",manufacturable:false};
const queue={scope:"LAB",manufacturable:false,cases:[row]};
const unavailable={status:"unavailable"};
function fixture(value:unknown=queue,login="j09_reader_a",db="panokit_j03_industrial_lab",loseCommit=false){
 const calls:string[]=[];
 const reader=createWorkshopQueueLabReader(async()=>({query:async(sql:string)=>{calls.push(sql);if(sql.startsWith("select session_user"))return {rows:[{login,role:login,db}]};if(sql.startsWith("select j08_private"))return {rows:[{value}]};if(loseCommit&&sql==="commit")throw Error("lost ACK");return {rows:[]};},close:async()=>{calls.push("close");}}),"j09_reader_a");
 return {reader,calls};
}
test("J09-A1 U01 approved BAT never grants fabrication",async()=>{const f=fixture();assert.deepEqual(await f.reader.read(),{status:"ok",value:queue});assert.deepEqual(f.calls.slice(1),["begin isolation level serializable read only","select j08_private.read_workshop_queue_lab() as value","commit","close"]);});
test("J09-A1 U02 empty scoped workshop is not an error",async()=>{const value={...queue,cases:[]};assert.deepEqual(await fixture(value).reader.read(),{status:"ok",value});});
test("J09-A1 U03 deny wrong role or non-LAB DB before query",async()=>{for(const f of [fixture(queue,"j09_reader_b"),fixture(queue,"j09_reader_a","production")]){assert.deepEqual(await f.reader.read(),unavailable);assert.equal(f.calls.length,2);}});
test("J09-A1 U04 reject secret/extra fields, duplicate and inconsistent cases",async()=>{
 for(const value of [null,{...queue,scope:"LIVE"},{...queue,manufacturable:true},{...queue,cases:[{...row,receiptId:"private"}]},{...queue,cases:[{...row,digest:"private"}]},{...queue,cases:[{...row,manufacturable:true}]},{...queue,cases:[{...row,production:"released"}]},{...queue,cases:[{...row,version:0}]},{...queue,cases:[{...row,technical:"review"}]},{...queue,cases:[row,row]},{...queue,cases:Array(101).fill(row)}]){const f=fixture(value);assert.deepEqual(await f.reader.read(),unavailable);assert.ok(f.calls.includes("rollback"));}
});
test("J09-A1 U05 lost commit acknowledgement fails closed",async()=>{const f=fixture(queue,"j09_reader_a","panokit_j03_industrial_lab",true);assert.deepEqual(await f.reader.read(),unavailable);assert.equal(f.calls.filter(x=>x==="commit").length,1);assert.ok(f.calls.includes("rollback"));});
