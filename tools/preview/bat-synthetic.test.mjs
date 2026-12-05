import {test} from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {createSyntheticTransport,previewEnabled,TEST_CODE,fetchSyntheticPreview} from '../../apps/web/src/lib/j08/synthetic-preview.ts';
const fixture=async()=>({blob:new Blob(['TEST_ONLY']),sourceDigest:'a'.repeat(64),previewDigest:'b'.repeat(64)});
const deny={status:'unavailable'};
const request={action:'request-otp'};
const confirm=(code=TEST_CODE)=>({action:'confirm',explicit:true,locale:'fr',code});
const refuse={action:'refuse',explicit:true,locale:'ar'};
test('only preview environment',()=>{for(const x of [undefined,'production','development',''])assert.equal(previewEnabled(x),false);assert.equal(previewEnabled('preview'),true);});
test('preview required, OTP required, version checked, consent explicit, one decision',async()=>{const t=createSyntheticTransport('review',fixture);assert.deepEqual(await t.decision(request,2),deny);await t.preview();assert.deepEqual(await t.decision(confirm(),2),deny);assert.deepEqual(await t.decision(request,1),deny);assert.equal((await t.decision(request,2)).value.result,'otp-sent');assert.deepEqual(await t.decision(request,2),deny);assert.deepEqual(await t.decision({...confirm(),explicit:false},2),deny);assert.equal((await t.decision(confirm(),2)).value.result,'approved');assert.deepEqual(await t.decision(confirm(),2),deny);assert.deepEqual(await t.preview(),deny);assert.deepEqual((await t.status()).value,{scope:'LAB',manufacturable:false,version:2,status:'approved'});});
test('five wrong attempts lock',async()=>{const t=createSyntheticTransport('review',fixture);await t.preview();await t.decision(request,2);for(let i=0;i<5;i++)assert.equal((await t.decision(confirm('000000'),2)).value.result,i===4?'locked':'wrong');assert.deepEqual(await t.decision(confirm(),2),deny);assert.equal((await t.status()).value.status,'locked');});
test('expiry boundary',async()=>{let now=1;const t=createSyntheticTransport('review',fixture,()=>now);await t.preview();await t.decision(request,2);now=300001;assert.deepEqual(await t.decision(confirm(),2),deny);});
test('refusal and session independence',async()=>{const t=createSyntheticTransport('review',fixture),u=createSyntheticTransport('review',fixture);await t.preview();assert.equal((await t.decision(refuse,2)).value.result,'refused');assert.equal((await u.status()).value.status,'review');assert.deepEqual(await t.decision(request,2),deny);});
for(const scenario of ['waiting','expired','replaced','locked','unavailable'])test('closed '+scenario,async()=>{const t=createSyntheticTransport(scenario,fixture);assert.deepEqual(await t.preview(),deny);assert.deepEqual(await t.decision(request,2),deny);assert.deepEqual(await t.decision(refuse,2),deny);});
test('failed fixture and abort fail closed',async()=>{const t=createSyntheticTransport('review',async()=>{throw Error('TEST');});assert.deepEqual(await t.preview(),deny);assert.deepEqual(await t.decision(request,2),deny);const a=new AbortController();a.abort();assert.deepEqual(await t.status(a.signal),deny);});

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=','base64');
const headers={'content-type':'image/png','cache-control':'no-store','x-content-type-options':'nosniff','x-bat-source-sha256':'a'.repeat(64),'x-bat-preview-sha256':createHash('sha256').update(png).digest('hex'),'x-bat-fixture-length':String(png.length)};
async function withFixture(overrides,body,fn){
 const prior=globalThis.fetch;
 globalThis.fetch=async(url,options)=>{assert.equal(url,'/preview/bat/fixture');assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');const h=new Headers(headers);for(const [k,v] of Object.entries(overrides)){if(v===null)h.delete(k);else h.set(k,v);}return new Response(body,{headers:h});};
 try{await fn();}finally{globalThis.fetch=prior;}
}
test('synthetic PNG succeeds without HTTP Content-Length',async()=>withFixture({},png,async()=>{const v=await fetchSyntheticPreview();assert.equal(v.blob.size,png.length);assert.equal(v.previewDigest,headers['x-bat-preview-sha256']);}));
for(const [name,h] of [['missing decoded length',{'x-bat-fixture-length':null}],['wrong decoded length',{'x-bat-fixture-length':String(png.length+1)}],['oversize',{'x-bat-fixture-length':'1000001'}],['wrong digest',{'x-bat-preview-sha256':'b'.repeat(64)}],['bad MIME',{'content-type':'text/html'}]])test('fixture rejects '+name,async()=>withFixture(h,png,async()=>assert.rejects(fetchSyntheticPreview())));
test('fixture rejects body above decoded size cap',async()=>withFixture({},new Uint8Array(1000001),async()=>assert.rejects(fetchSyntheticPreview(),/FIXTURE_LIMIT/)));
