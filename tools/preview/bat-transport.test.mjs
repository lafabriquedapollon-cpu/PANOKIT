// PREVIEW-01: contract tests for the existing loopback BAT transport.
// No external I/O, database, SMS, real identity, or production documents.
import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { readBatLabStatus, readBatLabPreview, submitBatLabDecision } from '../../apps/web/src/lib/j08/bat-lab-transport.ts';

const originalFetch = globalThis.fetch;
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
let calls = [];
let response;
function setup(protocol = 'http:', hostname = '127.0.0.1') {
  Object.defineProperty(globalThis, 'window', {configurable:true, value:{location:{protocol,hostname}}});
  calls = [];
  response = undefined;
  globalThis.fetch = async (url, options) => {
    calls.push({url,options});
    assert.ok(response, 'unexpected request');
    return response();
  };
}
after(() => {
  globalThis.fetch = originalFetch;
  if (originalWindow) Object.defineProperty(globalThis,'window',originalWindow);
  else delete globalThis.window;
});
const unavailable = {status:'unavailable'};
const good = {scope:'LAB',manufacturable:false,version:2,status:'review'};
const headers = {'cache-control':'no-store','x-content-type-options':'nosniff','content-type':'application/json; charset=utf-8'};
const json = (value, overrides={}, status=200) => new Response(JSON.stringify(value),{status,headers:{...headers,...overrides}});
const decision = (result, version=2) => ({scope:'LAB',manufacturable:false,version,result});
const requestOTP = {action:'request-otp'};
const confirm = {action:'confirm',explicit:true,locale:'fr',code:'123456'};
const refuse = {action:'refuse',explicit:true,locale:'ar'};

for (const [protocol,hostname] of [['https:','preview.example.invalid'],['https:','127.0.0.1'],['http:','localhost'],['http:','example.invalid']]) {
  test('non-loopback denied: '+protocol+'//'+hostname, async () => {
    setup(protocol,hostname);
    assert.deepEqual(await readBatLabStatus(),unavailable);
    assert.deepEqual(await readBatLabPreview(),unavailable);
    assert.deepEqual(await submitBatLabDecision(confirm,2),unavailable);
    assert.equal(calls.length,0);
  });
}
test('server context denied before network', async () => {
  setup(); delete globalThis.window;
  assert.deepEqual(await readBatLabStatus(),unavailable);
  assert.equal(calls.length,0);
});
for (const status of ['review','waiting','approved','refused','expired','replaced','locked']) {
  test('valid LAB status: '+status, async () => {
    setup(); const value={...good,status}; response=()=>json(value);
    assert.deepEqual(await readBatLabStatus(),{status:'ok',value});
    assert.equal(calls.length,1);
    const {url,options}=calls[0];
    assert.equal(url,'/bat/status');
    assert.equal(options.body,'{}');
    assert.equal(options.credentials,'same-origin');
    assert.equal(options.redirect,'error');
    assert.equal(options.cache,'no-store');
    assert.equal(options.mode,'same-origin');
    assert.equal(options.method,'POST');
  });
}
for (const [label,value] of [['real scope',{...good,scope:'LIVE'}],['manufacturable',{...good,manufacturable:true}],['version zero',{...good,version:0}],['fractional version',{...good,version:1.5}],['unknown status',{...good,status:'fabricating'}],['extra field',{...good,secret:'TEST_ONLY'}],['array',[]],['null',null],['too large',{...good,status:'x'.repeat(600)}]]) {
  test('invalid status rejected: '+label, async () => {
    setup();response=()=>json(value);
    assert.deepEqual(await readBatLabStatus(),unavailable);
  });
}
for (const [label,overrides,status] of [['cache',{'cache-control':'public'},200],['nosniff',{'x-content-type-options':'none'},200],['wrong MIME',{'content-type':'text/html'},200],['403',{},403],['500',{},500]]) {
  test('invalid response rejected: '+label, async () => {
    setup();response=()=>json(good,overrides,status);
    assert.deepEqual(await readBatLabStatus(),unavailable);
  });
}
test('already aborted request never fetches', async () => {
  setup();const abort=new AbortController();abort.abort();
  assert.deepEqual(await readBatLabStatus(abort.signal),unavailable);
  assert.deepEqual(await submitBatLabDecision(confirm,2,abort.signal),unavailable);
  assert.equal(calls.length,0);
});
test('network failure fails closed', async () => {
  setup();response=()=>{throw new Error('TEST_ONLY');};
  assert.deepEqual(await readBatLabStatus(),unavailable);
});
for (const [input,result] of [[requestOTP,'otp-sent'],[confirm,'approved'],[confirm,'wrong'],[confirm,'locked'],[refuse,'refused']]) {
  test('synthetic decision response: '+result, async () => {
    setup(); const value=decision(result); response=()=>json(value);
    assert.deepEqual(await submitBatLabDecision(input,2),{status:'ok',value});
    assert.equal(calls.length,1);
    assert.equal(calls[0].url,'/bat/decision');
    assert.deepEqual(JSON.parse(calls[0].options.body),input);
  });
}
for (const [label,input] of [['no explicit agreement',{...confirm,explicit:false}],['bad OTP',{...confirm,code:'123'}],['extra input',{...confirm,caseId:'TEST_ONLY'}],['unsupported locale',{...confirm,locale:'en'}],['unknown action',{action:'manufacture'}],['OTP extra data',{...requestOTP,code:'123456'}]]) {
  test('invalid decision input never fetches: '+label,async()=>{
    setup();assert.deepEqual(await submitBatLabDecision(input,2),unavailable);assert.equal(calls.length,0);
  });
}
for (const [label,value] of [['wrong version',decision('approved',3)],['wrong result',decision('refused')],['real scope',{...decision('approved'),scope:'LIVE'}],['manufacturable',{...decision('approved'),manufacturable:true}]]) {
  test('invalid decision response rejected: '+label,async()=>{
    setup();response=()=>json(value);assert.deepEqual(await submitBatLabDecision(confirm,2),unavailable);
    assert.equal(calls.length,1,'no automatic retry');
  });
}
test('corrupt PNG is rejected',async()=>{
  setup();response=()=>new Response(new Uint8Array(64),{headers:{...headers,'content-type':'image/png','content-length':'64','x-bat-source-sha256':'a'.repeat(64),'x-bat-preview-sha256':'b'.repeat(64)}});
  assert.deepEqual(await readBatLabPreview(),unavailable);
});
