import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {PILOT_MODEL,REQUIRED_EVIDENCE} from './j03/industrial-admission';
import {IndustrialManagementModel,type Result} from './j03/industrial-management';
import {verifyOfflineLedger} from './j03/verify-ledger';
function fixture(id='test-format-a',revision=1) {
  return {schema:'panokit-industrial-v2',legacy:{modelId:PILOT_MODEL,formatId:id,revision,widthMm:100,heightMm:80,depthMm:20,labelFr:'TEST uniquement',labelAr:'اختبار فقط',evidence:REQUIRED_EVIDENCE.map(kind=>({kind,privateRef:'TEST_ONLY_'+kind+'_0000',sha256:'a'.repeat(64)}))},manufacturer:{reference:'TEST_ONLY',documentVersion:'TEST-1',documentDate:'2026-01-01'},details:{dimensions:{widthToleranceMm:1,heightToleranceMm:1,depthToleranceMm:1,massG:50},bom:[{id:'test-b',partRef:'TEST_B',material:'TEST_ONLY',finish:'TEST_ONLY',quantity:2,unit:'piece'},{id:'test-a',partRef:'TEST_A',material:'TEST_ONLY',finish:'TEST_ONLY',quantity:1,unit:'piece'}],electrical:{lighting:'TEST_ONLY',supply:'TEST_ONLY',ratedVoltageMv:100,ratedPowerMw:100,use:'indoor'},mounting:{method:'TEST_ONLY',allowedSupports:'TEST_ONLY',installationInstructions:'TEST_ONLY',installerResponsibility:'TEST_ONLY'},artwork:{usableWidthMm:90,usableHeightMm:70,frArRules:'TEST_ONLY',logoRules:'TEST_ONLY'},packaging:{widthMm:120,heightMm:90,depthMm:25,grossMassG:60,transportConstraints:'TEST_ONLY'},commercial:{currency:'MAD',factoryCostMinor:123,leadMinDays:1,leadMaxDays:2,conditions:'TEST_ONLY'},quality:{inspection:'TEST_ONLY',acceptanceCriteria:'TEST_ONLY',afterSalesLimits:'TEST_ONLY'}}};
}

const id='test-format-a';
const good=(r:Result)=>{if(!r.ok)throw Error(r.reason);return r.value;};
const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
function make(state:'draft'|'submitted'|'approved'|'rejected'|'withdrawn'|'masked'='approved'){
 const m=new IndustrialManagementModel({authorize(c,a,f){const actorId=String(c);return {actorId,role:a==='inspect'?'reader':a==='edit'||a==='submit'?'editor':a==='withdraw'?'revoker':'approver',action:a,formatId:f};}},{verify(_d,b){return {...b,verified:true,proofRef:'TEST_ONLY_PROOF'};}});
 const {legacy,manufacturer,details}=fixture();const {modelId:_m,formatId:_f,revision:_r,...fields}=legacy;void [_m,_f,_r];const draft={legacy:fields,manufacturer,details};
 let h=good(m.saveDraft('ed',id,0,draft));
 if(state!=='draft')h=good(m.transition('ed',id,h.sequence,'submit'));
 const bind=()=>({revision:h.revision,legacyDigest:h.legacyDigest,digest:h.digest});
 if(state==='rejected')h=good(m.transition('ap',id,h.sequence,'reject',bind(),'TEST reject'));
 if(['approved','withdrawn','masked'].includes(state))h=good(m.transition('ap',id,h.sequence,'approve',bind()));
 if(state==='withdrawn')h=good(m.transition('rv',id,h.sequence,'withdraw',bind(),'TEST withdrawal'));
 if(state==='masked')h=good(m.saveDraft('ed',id,h.sequence,{}));
 return JSON.parse(JSON.stringify({schema:'panokit-j03-ledger-review-v1',formatId:id,head:{sequence:h.sequence,revision:h.revision,state:h.state},...m.history('reader',id)}));
}
function check(v:ReturnType<typeof make>){const s=JSON.stringify(v);return verifyOfflineLedger(s,{formatId:id,sequence:v.head.sequence,sha256:sha(s)});}
for(const state of ['draft','submitted','approved','rejected','withdrawn','masked'] as const)test('D1B replay '+state,()=>{const v=make(state);assert.deepEqual(check(v),{status:'structure_consistent',events:v.events.length,revisions:v.revisions.length});});
const cases:[string,(v:ReturnType<typeof make>)=>void][]=[
 ['changed draft',v=>{v.revisions[0].draft.legacy.widthMm=101;}],
 ['changed draft digest',v=>{v.revisions[0].draftDigest='0'.repeat(64);}],
 ['forged contributors',v=>{v.revisions[0].contributors=['different'];}],
 ['forged revision author',v=>{v.revisions[0].author='other';}],
 ['wrong event sequence',v=>{v.events[1].sequence=5;}],
 ['wrong revision binding',v=>{v.events[2].revision=2;}],
 ['wrong legacy digest',v=>{v.events[2].legacyDigest='0'.repeat(64);}],
 ['wrong V2 digest',v=>{v.events[2].digest='0'.repeat(64);}],
 ['approval by editor',v=>{v.events[2].actor='ed';}],
 ['missing proof ref',v=>{v.events[2].proofRef=null;}],
 ['wrong head state',v=>{v.head.state='draft';}],
 ['wrong head revision',v=>{v.head.revision=2;}],
 ['orphan revision',v=>{v.revisions.push(v.revisions[0]);}],
 ['missing submitted event',v=>{v.events.splice(1,1);v.events[1].sequence=2;v.head.sequence=2;}],
 ['unexpected event field',v=>{v.events[0].orderable=true;}],
 ['unexpected revision field',v=>{v.revisions[0].extra=true;}],
];
for(const [name,mutate] of cases)test('D1B rejects '+name,()=>{const v=make();mutate(v);assert.equal(check(v).status,'rejected');});
test('D1B prior checkpoint detects truncation',()=>{const a=make(), b=make('submitted');const s=JSON.stringify(a);assert.deepEqual(verifyOfflineLedger(JSON.stringify(b),{formatId:id,sequence:a.head.sequence,sha256:sha(s)}),{status:'rejected',reason:'checkpoint_mismatch'});});
test('D1B checkpoint bound to format',()=>{const v=make(),s=JSON.stringify(v);assert.equal(verifyOfflineLedger(s,{formatId:'other',sequence:v.head.sequence,sha256:sha(s)}).status,'rejected');});
test('D1B duplicate JSON key rejected',()=>{const v=make();const s=JSON.stringify(v).replace('"schema":','"schema":"ignored","schema":');assert.equal(verifyOfflineLedger(s,{formatId:id,sequence:v.head.sequence,sha256:sha(s)}).status,'rejected');});
test('D1B malformed checkpoint and size limit',()=>{assert.equal(verifyOfflineLedger('{}',{}).status,'rejected');assert.deepEqual(verifyOfflineLedger('x'.repeat(16*1024*1024+1),{formatId:id,sequence:1,sha256:'a'.repeat(64)}),{status:'rejected',reason:'limit'});});
test('D1B limitation: rewritten valid history plus attacker-created anchor is not authenticity proof',()=>{const v=make();v.events[2].actor='other-reviewer';assert.deepEqual(check(v),{status:'structure_consistent',events:3,revisions:1});});
