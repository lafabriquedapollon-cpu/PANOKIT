const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseDraftSaveCommand,parseDraftResult,parseDraftImport,saveAndReopenDraft,emptyDraft,createDescriptiveDraftPort}=require('../build/draft-contract.js');
const id='test-integrated-01';
const fixture=()=>({formatId:id,fields:{'legacy.labelFr':'TEST ONLY - fiche fictive','legacy.labelAr':'اختبار فقط','manufacturer.reference':'TEST-ONLY-001','legacy.widthMm':'1000','legacy.heightMm':'400','legacy.depthMm':'100'},rows:[{id:'test-row-01',partRef:'TEST-ONLY',material:'FICTIF',quantity:'1',unit:'piece'}]});
const command=()=>({formatId:id,expectedSequence:0,commandId:'00000000-0000-4000-8000-000000000001',draft:{...parseDraftImport(fixture(),id),evidence:[]}});
test('TEST_ONLY fiche round-trips the save command without granting authority',()=>{const x=command(),y=parseDraftSaveCommand(JSON.parse(JSON.stringify(x)));assert.deepEqual(y,x);assert.equal(y.draft.fields['legacy.widthMm'],'1000');assert.equal(y.draft.evidence.length,0);y.draft.rows[0].quantity='2';assert.equal(x.draft.rows[0].quantity,'1');});
test('rejects caller-supplied authority and publication fields',()=>{for(const key of ['role','actorId','approval','orderable','permissions','revision'])assert.throws(()=>parseDraftSaveCommand({...command(),[key]:true}),/invalid draft/);});
test('rejects invalid command IDs and format IDs',()=>{for(const v of [null,[],42,'bad','00000000-0000-1000-8000-000000000001'])assert.throws(()=>parseDraftSaveCommand({...command(),commandId:v}),/invalid draft/);for(const v of ['', '../x',null])assert.throws(()=>parseDraftSaveCommand({...command(),formatId:v}),/invalid draft/);});
test('sequence is a bounded integer',()=>{for(const v of [-0,-1,0.5,'0',4096,NaN,Infinity])assert.throws(()=>parseDraftSaveCommand({...command(),expectedSequence:v}),/invalid draft/);assert.equal(parseDraftSaveCommand({...command(),expectedSequence:4095}).expectedSequence,4095);});
test('refuses malformed draft and accessor fields',()=>{const x=command();assert.throws(()=>parseDraftSaveCommand({...x,draft:{...x.draft,role:'approver'}}),/invalid draft/);let accessed=false;Object.defineProperty(x,'draft',{enumerable:true,get(){accessed=true;return command().draft;}});assert.throws(()=>parseDraftSaveCommand(x),/invalid draft/);assert.equal(accessed,false);});
test('malformed error envelope fails closed without string coercion',()=>{let called=false;const reason={toString(){called=true;return 'invalid';}};assert.deepEqual(parseDraftResult({ok:false,reason},x=>x),{ok:false,reason:'unavailable'});assert.equal(called,false);assert.deepEqual(parseDraftResult({ok:false,reason:'denied'},x=>x),{ok:false,reason:'denied'});});
test('save uses the shared command parser and refuses malformed commands before I/O',async()=>{let calls=0;const port={async save(){calls++;throw Error('unexpected');},async open(){calls++;throw Error('unexpected');}};const prior={formatId:id,sequence:0,revision:0,draft:emptyDraft()};assert.deepEqual(await saveAndReopenDraft(port,prior,[],command().draft),{ok:false,reason:'invalid'});assert.equal(calls,0);});
test('save receipt alone never succeeds and readback cannot mutate verification reference',async()=>{const x=command(),prior={formatId:id,sequence:0,revision:0,draft:emptyDraft()},calls=[];const receipt={ok:true,value:{formatId:id,sequence:1,revision:1,state:'draft',orderable:false}};const port={async save(v){calls.push('save');assert.deepEqual(v,x);v.draft.fields['legacy.widthMm']='999';return receipt;},async open(){calls.push('open');const changed=command().draft;changed.fields['legacy.widthMm']='999';return {ok:true,value:{formatId:id,sequence:1,revision:1,draft:changed}};}};assert.deepEqual(await saveAndReopenDraft(port,prior,x.commandId,x.draft),{ok:false,reason:'unavailable'});assert.deepEqual(calls,['save','open']);assert.equal(x.draft.fields['legacy.widthMm'],'1000');});

test('descriptive port converts editor DTO to existing nested command without authority or proof',async()=>{
 const x=command(),prior={formatId:id,sequence:0,revision:0,draft:emptyDraft()},calls=[];
 const summary={formatId:id,sequence:1,revision:1,state:'draft',orderable:false};
 const port=createDescriptiveDraftPort({async execute(raw){calls.push('execute');assert.deepEqual(JSON.parse(raw),{commandId:x.commandId,formatId:id,expectedSequence:0,action:'edit',draft:{legacy:{labelFr:'TEST ONLY - fiche fictive',labelAr:'اختبار فقط',widthMm:1000,heightMm:400,depthMm:100},manufacturer:{reference:'TEST-ONLY-001'},details:{bom:[{id:'test-row-01',partRef:'TEST-ONLY',material:'FICTIF',quantity:1,unit:'piece'}]}}});return {ok:true,receipt:summary,replayed:false};},async open(formatId){calls.push('open');assert.equal(formatId,id);return {ok:true,value:{formatId:id,sequence:1,revision:1,draft:x.draft}};}});
 assert.deepEqual(await saveAndReopenDraft(port,prior,x.commandId,x.draft),{ok:true,value:{formatId:id,sequence:1,revision:1,draft:x.draft}});assert.deepEqual(calls,['execute','open']);
});
test('descriptive port does not turn selected evidence kinds into references or silently drop them',async()=>{
 let calls=0;const port=createDescriptiveDraftPort({async execute(){calls++;},async open(){calls++;}});const x=command();x.draft.evidence=['dimensions'];assert.deepEqual(await port.save(x),{ok:false,reason:'unavailable'});assert.equal(calls,0);
});
test('descriptive port preserves denial and refuses malformed or commercial receipts',async()=>{
 const receipt={formatId:id,sequence:1,revision:1,state:'draft',orderable:false};
 for(const r of [{ok:false,reason:'denied'},{ok:false,reason:'conflict'},{ok:true,receipt,replayed:'false'},{ok:true,receipt:{...receipt,orderable:true},replayed:false},{ok:true,value:receipt}]){
  const port=createDescriptiveDraftPort({async execute(){return r;},async open(){throw Error('unexpected');}});
  const expected=r.ok? 'unavailable':r.reason;assert.deepEqual(await port.save(command()),{ok:false,reason:expected});
 }
});
test('descriptive port rejects oversized payload before sending',async()=>{
 let calls=0;const port=createDescriptiveDraftPort({async execute(){calls++;},async open(){calls++;}});const x=command(),s='x'.repeat(500);x.draft.rows=Array.from({length:256},()=>({id:s,partRef:s,material:s,finish:s,unit:s}));assert.deepEqual(await port.save(x),{ok:false,reason:'invalid'});assert.equal(calls,0);
});
