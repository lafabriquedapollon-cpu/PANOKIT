import assert from "node:assert/strict";
import {test} from "node:test";
import {probeCommercialLab,type CommercialLabConnect} from "./j10/commercial-security-lab";
test("J10 invalid scope and malformed token never reach DB",async()=>{
  const connect:CommercialLabConnect=async()=>{assert.fail("DB called");};
  for(const [token,scope] of [[null,"commercial:view"],["a".repeat(64),"commercial:write"],["a".repeat(64),{role:"admin"}],["not-a-token","commercial:view"]]){
    assert.deepEqual(await probeCommercialLab(token,scope,connect),{status:"denied",scope:"LAB",manufacturable:false});
  }
});
test("J10 unavailable or wrong DB never yields rights",async()=>{
  assert.equal((await probeCommercialLab("a".repeat(64),"commercial:view",async()=>{throw Error("private DB");})).status,"denied");
  assert.equal((await probeCommercialLab("a".repeat(64),"commercial:view",async()=>({
    async query(){return {rows:[{login:"postgres",role:"postgres",db:"wrong"}]};},async close(){}
  }))).status,"denied");
});
