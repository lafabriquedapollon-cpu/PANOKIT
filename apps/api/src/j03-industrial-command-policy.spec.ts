import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PILOT_MODEL,REQUIRED_EVIDENCE} from './j03/industrial-admission';
import {IndustrialCommandModel,type WriteAuthority,type WriteCapability,type CommandAction,type CommandResult} from './j03/industrial-command-policy';
import {parseIndustrialCommand,industrialCommandFingerprint} from './j03/industrial-write-contract';
import {createHash} from 'node:crypto';
import type {Authority,EvidenceVerifier} from './j03/industrial-management';
import type {ReadAuthority,ReadCapability} from './j03/admin-read-policy';
function fixture(id='test-format-a',revision=1) {
  return {schema:'panokit-industrial-v2',legacy:{modelId:PILOT_MODEL,formatId:id,revision,widthMm:100,heightMm:80,depthMm:20,labelFr:'TEST uniquement',labelAr:'اختبار فقط',evidence:REQUIRED_EVIDENCE.map(kind=>({kind,privateRef:'TEST_ONLY_'+kind+'_0000',sha256:'a'.repeat(64)}))},manufacturer:{reference:'TEST_ONLY',documentVersion:'TEST-1',documentDate:'2026-01-01'},details:{dimensions:{widthToleranceMm:1,heightToleranceMm:1,depthToleranceMm:1,massG:50},bom:[{id:'test-b',partRef:'TEST_B',material:'TEST_ONLY',finish:'TEST_ONLY',quantity:2,unit:'piece'},{id:'test-a',partRef:'TEST_A',material:'TEST_ONLY',finish:'TEST_ONLY',quantity:1,unit:'piece'}],electrical:{lighting:'TEST_ONLY',supply:'TEST_ONLY',ratedVoltageMv:100,ratedPowerMw:100,use:'indoor'},mounting:{method:'TEST_ONLY',allowedSupports:'TEST_ONLY',installationInstructions:'TEST_ONLY',installerResponsibility:'TEST_ONLY'},artwork:{usableWidthMm:90,usableHeightMm:70,frArRules:'TEST_ONLY',logoRules:'TEST_ONLY'},packaging:{widthMm:120,heightMm:90,depthMm:25,grossMassG:60,transportConstraints:'TEST_ONLY'},commercial:{currency:'MAD',factoryCostMinor:123,leadMinDays:1,leadMaxDays:2,conditions:'TEST_ONLY'},quality:{inspection:'TEST_ONLY',acceptanceCriteria:'TEST_ONLY',afterSalesLimits:'TEST_ONLY'}}};
}

const f='test-format-a',g='test-format-b';
const users:Record<string,{actorId:string;role:string}>={ed:{actorId:'editor-1',role:'editor'},ed2:{actorId:'editor-2',role:'editor'},ap:{actorId:'reviewer-1',role:'approver'},self:{actorId:'editor-1',role:'approver'},rv:{actorId:'revoker-1',role:'revoker'},rd:{actorId:'reader-1',role:'reader'}};
function full(){const {legacy,manufacturer,details}=fixture();const {modelId:_m,formatId:_f,revision:_r,...fields}=legacy;void [_m,_f,_r];return {legacy:fields,manufacturer,details};}
function setup(){
 const caps=new Set<WriteCapability>(['replace_technical','replace_commercial','replace_evidence','submit','approve','reject','withdraw']);const ids=new Set([f,g]);const reads=new Set<ReadCapability>(['list','summary','technical','commercial','evidence','history']);let fail=false,wrong=false,deniedBase=false,malformed=false,proofBad=false;let writeCalls=0;let hook:()=>void=()=>{};let proofHook:()=>void=()=>{};
 const base:Authority={authorize(c,action,formatId){if(deniedBase||!ids.has(formatId)||typeof c!=='string'||!users[c])return null;return {...users[c],action,formatId};}};
 const write:WriteAuthority={authorizeCommand(c,r){writeCalls++;hook();if(fail)throw Error('PRIVATE_TOKEN');if(typeof c!=='string'||!users[c]||!r.required.every(x=>caps.has(x)))return null;return {actorId:wrong?'wrong':users[c].actorId,action:r.action,formatId:r.formatId,capabilities:malformed?[...r.required,'approve']:r.required};}};
 const evidence:EvidenceVerifier={verify(_d,b){proofHook();return proofBad?null:{...b,verified:true,proofRef:'TEST_ONLY_PROOF'};}};
 const read:ReadAuthority={authorizeRead(c,capability,formatId){if(typeof c!=='string'||!users[c]||!reads.has(capability))return null;return capability==='list'?{actorId:users[c].actorId,capability,formatId,formatIds:[...ids]}:{actorId:users[c].actorId,capability,formatId};}};
 const m=new IndustrialCommandModel(base,write,evidence,read);
 return {m,caps,ids,reads,writeCalls:()=>writeCalls,fail:()=>fail=true,wrong:()=>wrong=true,denyBase:()=>deniedBase=true,malformed:()=>malformed=true,badProof:()=>proofBad=true,hook:(h:()=>void)=>hook=h,proofHook:(h:()=>void)=>proofHook=h};
}
const cmd=(action:CommandAction,expectedSequence:number,n=1,extra:Record<string,unknown>={},formatId=f)=>JSON.stringify({commandId:'TEST_COMMAND_'+String(n).padStart(4,'0'),formatId,expectedSequence,action,...extra});
const edit=(seq=0,n=1,draft:unknown=full(),id=f)=>cmd('edit',seq,n,{draft},id);
const ok=(r:CommandResult)=>{assert(r.ok,JSON.stringify(r));return r;};
const bad=(r:CommandResult,reason:string)=>assert.deepEqual(r,{ok:false,reason});
function detail(m:IndustrialCommandModel,section='summary',id=f){const r=m.adminDetail('rd',id,section);assert(r.ok);return r.value;}
function submit(m:IndustrialCommandModel){ok(m.execute('ed',edit()));ok(m.execute('ed',cmd('submit',1,2)));const d=detail(m,'evidence');return {revision:d.summary.revision,legacyDigest:d.data.legacyDigest,digest:d.data.digest};}
test('D1C-01 successful receipt has only minimal fields, immutable',()=>{const {m}=setup();const r=ok(m.execute('ed',edit()));assert.deepEqual(r,{ok:true,receipt:{formatId:f,sequence:1,revision:1,state:'draft',orderable:false},replayed:false});assert(Object.isFrozen(r));assert(Object.isFrozen(r.receipt));assert(!JSON.stringify(r).includes('TEST_ONLY'));});
test('D1C-02 exact replay no second revision',()=>{const {m}=setup();const raw=edit();const a=ok(m.execute('ed',raw));const b=ok(m.execute('ed',raw));assert(b.replayed);assert.deepEqual(a.receipt,b.receipt);assert.equal(detail(m).summary.sequence,1);});
test('D1C-03 same scoped key different bytes conflict',()=>{const {m}=setup();ok(m.execute('ed',edit()));bad(m.execute('ed',edit(1,1,{})),'conflict');assert.equal(detail(m).summary.sequence,1);});
test('D1C-04 stale sequence with new key conflict',()=>{const {m}=setup();ok(m.execute('ed',edit()));bad(m.execute('ed',edit(0,2,{})),'conflict');});
test('D1C-05 denied if technical capability missing',()=>{const {m,caps}=setup();caps.delete('replace_technical');bad(m.execute('ed',edit()),'denied');});
test('D1C-06 omission cannot erase hidden commercial data',()=>{const {m,caps}=setup();ok(m.execute('ed',edit()));caps.delete('replace_commercial');bad(m.execute('ed',edit(1,2,{})),'denied');assert.equal(detail(m,'commercial').data.factoryCostMinor,123);});
test('D1C-07 omission cannot erase hidden evidence',()=>{const {m,caps}=setup();ok(m.execute('ed',edit()));caps.delete('replace_evidence');bad(m.execute('ed',edit(1,2,{})),'denied');assert.equal((detail(m,'evidence').data.evidence as unknown[]).length,8);});
test('D1C-08 full replacement permitted with all rights',()=>{const {m}=setup();ok(m.execute('ed',edit()));ok(m.execute('ed',edit(1,2,{})));assert.equal(detail(m).summary.revision,2);assert.deepEqual(detail(m,'commercial').data,{});});
test('D1C-09 role cannot be supplied by client',()=>{const {m}=setup();bad(m.execute('rd',edit()),'denied');bad(m.execute({actorId:'editor-1',role:'editor'},edit()),'denied');bad(m.execute('ed',cmd('edit',0,1,{draft:{},role:'editor'})),'invalid');});
test('D1C-10 unauthorized existing and missing indistinguishable',()=>{const {m,ids}=setup();ok(m.execute('ed',edit()));ids.delete(f);ids.delete(g);bad(m.execute('ed',edit(1,2,{},f)),'denied');bad(m.execute('ed',edit(0,2,{},g)),'denied');});
test('D1C-11 revocation blocks receipt replay',()=>{const {m,caps}=setup();ok(m.execute('ed',edit()));caps.delete('replace_evidence');bad(m.execute('ed',edit()),'denied');});
test('D1C-12 base revocation blocks receipt replay',()=>{const {m,denyBase}=setup();ok(m.execute('ed',edit()));denyBase();bad(m.execute('ed',edit()),'denied');});
test('D1C-13 actor mismatch and malformed grant rejected',()=>{let s=setup();s.wrong();bad(s.m.execute('ed',edit()),'denied');s=setup();s.malformed();bad(s.m.execute('ed',edit()),'denied');});
test('D1C-14 issuer exception generic, not secret',()=>{const {m,fail}=setup();fail();bad(m.execute('ed',edit()),'unavailable');});
test('D1C-15 key isolated by actor and format',()=>{const {m}=setup();ok(m.execute('ed',edit()));assert(!ok(m.execute('ed2',edit(1,1,{}))).replayed);assert(!ok(m.execute('ed',edit(0,1,{},g))).replayed);});
test('D1C-16 historical replay is not current snapshot',()=>{const {m}=setup();ok(m.execute('ed',edit()));ok(m.execute('ed',edit(1,2,{})));const r=ok(m.execute('ed',edit()));assert.equal(r.receipt.sequence,1);assert.equal(detail(m).summary.sequence,2);});
test('D1C-17 strict wire schema including duplicate keys, noncompact and oversized',()=>{const {m,writeCalls}=setup();const raw=edit();for(const v of [null,{},'not json',raw+' ',raw.replace('"action":"edit"','"action":"edit","action":"edit"'),cmd('edit',-1,1,{draft:{}}),cmd('edit',0,1,{draft:{x:'a'.repeat(300001)}}),cmd('submit',0,1,{draft:{}}),cmd('approve',0,1,{}),cmd('edit',0,1,{draft:{}},'../x')])bad(m.execute('ed',v),'invalid');assert.equal(writeCalls(),0);});
test('D1C-18 failed validation not cached, corrected retry can succeed',()=>{const {m}=setup();bad(m.execute('ed',edit(0,1,{unknown:1})),'invalid');ok(m.execute('ed',edit(0,1,{})));});
test('D1C-19 full lifecycle, fail-closed next revision',()=>{const {m}=setup();const b=submit(m);const a=ok(m.execute('ap',cmd('approve',2,3,{binding:b})));assert.equal(a.receipt.state,'approved');const r=ok(m.execute('rv',cmd('withdraw',3,4,{binding:b,reason:'TEST_ONLY'})));assert.equal(r.receipt.state,'withdrawn');const d=ok(m.execute('ed',edit(4,5,{})));assert.equal(d.receipt.state,'draft');assert.equal(d.receipt.orderable,false);});
test('D1C-20 approval and rejection cannot be self decisions',()=>{const {m}=setup();const b=submit(m);bad(m.execute('self',cmd('approve',2,3,{binding:b})),'denied');bad(m.execute('self',cmd('reject',2,4,{binding:b,reason:'TEST_ONLY'})),'denied');assert.equal(detail(m).summary.state,'submitted');});
test('D1C-21 approve capability distinct from reject',()=>{const {m,caps}=setup();const b=submit(m);caps.delete('approve');bad(m.execute('ap',cmd('approve',2,3,{binding:b})),'denied');assert.equal(ok(m.execute('ap',cmd('reject',2,4,{binding:b,reason:'TEST_ONLY'}))).receipt.state,'rejected');});
test('D1C-22 stale digest and missing proof block approval',()=>{const {m,badProof}=setup();const b=submit(m);bad(m.execute('ap',cmd('approve',2,3,{binding:{...b,digest:'b'.repeat(64)}})),'conflict');badProof();bad(m.execute('ap',cmd('approve',2,3,{binding:b})),'unverified');assert.equal(detail(m).summary.state,'submitted');});
test('D1C-23 permission change during proof port blocks append',()=>{const {m,caps,proofHook}=setup();const b=submit(m);proofHook(()=>caps.delete('approve'));bad(m.execute('ap',cmd('approve',2,3,{binding:b})),'unavailable');assert.equal(detail(m).summary.state,'submitted');});
test('D1C-24 permission change before model mutation denied',()=>{const {m,caps,hook,writeCalls}=setup();hook(()=>{if(writeCalls()===2)caps.delete('replace_commercial');});bad(m.execute('ed',edit()),'denied');assert.deepEqual(m.adminDetail('rd',f,'summary'),{ok:false,reason:'missing'});});
test('D1C-25 reentrancy rejected during authority call',()=>{const {m,hook}=setup();hook(()=>{bad(m.execute('ed',edit(0,2,{},g)),'unavailable');assert.deepEqual(m.adminDetail('rd',f,'summary'),{ok:false,reason:'unavailable'});});ok(m.execute('ed',edit()));assert.deepEqual(m.adminDetail('rd',g,'summary'),{ok:false,reason:'missing'});});
test('D1C-26 no raw mutation or publication method exposed',()=>{const {m}=setup();for(const k of ['saveDraft','transition','inspect','history','publicFormats','model','base','write'])assert(!(k in m));ok(m.execute('ed',edit()));const v=m.adminHistory('rd',f,{limit:50,cursor:null});assert(v.ok);assert.deepEqual(v.value.items,[{sequence:1,revision:1,state:'draft'}]);});
test('D1C-27 restart is not durable idempotence, explicit limitation',()=>{const a=setup(),b=setup();ok(a.m.execute('ed',edit()));const r=ok(b.m.execute('ed',edit()));assert(!r.replayed);});
test('D1C-28 missing versus wrong state both conflict for authorized action',()=>{const {m}=setup();bad(m.execute('ed',cmd('submit',0,2)),'conflict');ok(m.execute('ed',edit()));bad(m.execute('rv',cmd('withdraw',1,3,{binding:{},reason:'TEST_ONLY'})),'conflict');});

test('D1C-29 detailed reads require summary independently',()=>{const {m,reads}=setup();ok(m.execute('ed',edit()));reads.delete('summary');for(const section of ['technical','commercial','evidence'])assert.deepEqual(m.adminDetail('rd',f,section),{ok:false,reason:'denied'});});
test('D1C-30 mutation acknowledgment grants no right to read cost or evidence',()=>{const {m,reads}=setup();reads.delete('commercial');reads.delete('evidence');ok(m.execute('ed',edit()));for(const section of ['commercial','evidence'])assert.deepEqual(m.adminDetail('ed',f,section),{ok:false,reason:'denied'});assert(detail(m,'technical').data);});

test('LOT2-D shared command wire contract preserves all five command envelopes',()=>{
 const binding={revision:1,legacyDigest:'a'.repeat(64),digest:'b'.repeat(64)};
 for(const raw of [edit(0,1,{}),cmd('submit',1,2),cmd('approve',2,3,{binding}),cmd('reject',2,4,{binding,reason:'TEST_ONLY'}),cmd('withdraw',3,5,{binding,reason:'TEST_ONLY'})]){
  const parsed=parseIndustrialCommand(raw);assert.deepEqual(parsed,JSON.parse(raw));assert(Object.isFrozen(parsed));
  assert.equal(industrialCommandFingerprint(raw),createHash('sha256').update('PANOKIT/J03/COMMAND/V1\0').update(raw).digest('hex'));
 }
});
test('LOT2-D shared contract rejects caller authority and ambiguous request bytes',()=>{
 const raw=edit(0,1,{});
 for(const invalid of [null,{},raw+' ',raw.replace('"action":"edit"','"action":"edit","action":"edit"'),cmd('edit',0,1,{draft:{},actorId:'test-actor'}),cmd('edit',0,1,{draft:{},role:'editor'}),cmd('edit',0,1,{draft:{},capabilities:['replace_technical']}),cmd('submit',0,1,{binding:{}}),cmd('approve',1,1,{}),cmd('edit',4097,1,{draft:{}})]){
  assert.equal(parseIndustrialCommand(invalid),null);
 }
 assert.notEqual(industrialCommandFingerprint(raw),industrialCommandFingerprint(edit(0,2,{})));
});
test('LOT2-D wire validity is not draft validity, permission or commit',()=>{
 const raw=edit(0,1,{});
 assert(parseIndustrialCommand(raw));
 const {m}=setup();
 bad(m.execute('rd',raw),'denied');
 assert.deepEqual(m.adminDetail('rd',f,'summary'),{ok:false,reason:'missing'});
 assert.equal(ok(m.execute('ed',raw)).receipt.orderable,false);
});
