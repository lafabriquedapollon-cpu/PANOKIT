import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PILOT_MODEL,REQUIRED_EVIDENCE} from './j03/industrial-admission';
import {IndustrialManagementModel,prepareIndustrialSubmission,parseDraft,draftFingerprint,planIndustrialReview,hasIndependentPositiveReview,type Authority,type EvidenceVerifier,type Result,type View} from './j03/industrial-management';
import {industrialV2Digest,matchesFutureTariffBinding,diagnoseIndustrialV2,parseIndustrialV2} from './j03/industrial-contract-v2';
function fixture(id='test-format-a',revision=1) {
  return {schema:'panokit-industrial-v2',legacy:{modelId:PILOT_MODEL,formatId:id,revision,widthMm:100,heightMm:80,depthMm:20,labelFr:'TEST uniquement',labelAr:'اختبار فقط',evidence:REQUIRED_EVIDENCE.map(kind=>({kind,privateRef:'TEST_ONLY_'+kind+'_0000',sha256:'a'.repeat(64)}))},manufacturer:{reference:'TEST_ONLY',documentVersion:'TEST-1',documentDate:'2026-01-01'},details:{dimensions:{widthToleranceMm:1,heightToleranceMm:1,depthToleranceMm:1,massG:50},bom:[{id:'test-b',partRef:'TEST_B',material:'TEST_ONLY',finish:'TEST_ONLY',quantity:2,unit:'piece'},{id:'test-a',partRef:'TEST_A',material:'TEST_ONLY',finish:'TEST_ONLY',quantity:1,unit:'piece'}],electrical:{lighting:'TEST_ONLY',supply:'TEST_ONLY',ratedVoltageMv:100,ratedPowerMw:100,use:'indoor'},mounting:{method:'TEST_ONLY',allowedSupports:'TEST_ONLY',installationInstructions:'TEST_ONLY',installerResponsibility:'TEST_ONLY'},artwork:{usableWidthMm:90,usableHeightMm:70,frArRules:'TEST_ONLY',logoRules:'TEST_ONLY'},packaging:{widthMm:120,heightMm:90,depthMm:25,grossMassG:60,transportConstraints:'TEST_ONLY'},commercial:{currency:'MAD',factoryCostMinor:123,leadMinDays:1,leadMaxDays:2,conditions:'TEST_ONLY'},quality:{inspection:'TEST_ONLY',acceptanceCriteria:'TEST_ONLY',afterSalesLimits:'TEST_ONLY'}}};
}

const fmt='test-format-a';
function draft(){const {legacy,manufacturer,details}=fixture();const {modelId:_m,formatId:_f,revision:_r,...fields}=legacy;void [_m,_f,_r];return {legacy:fields,manufacturer,details};}
const users:Record<string,{actorId:string;role:string}>={ed:{actorId:'editor-1',role:'editor'},ed2:{actorId:'editor-2',role:'editor'},ap:{actorId:'reviewer-1',role:'approver'},self:{actorId:'editor-1',role:'approver'},self2:{actorId:'editor-2',role:'approver'},rv:{actorId:'revoker-1',role:'revoker'},rd:{actorId:'reader-1',role:'reader'}};
const authority:Authority={authorize(c,a,f){const p=typeof c==='string'?users[c]:undefined;return p&&{...p,action:a,formatId:f};}};
const verifier:EvidenceVerifier={verify(_doc,b){return {...b,verified:true,proofRef:'TEST_ONLY_PROOF'};}};
const model=(a=authority,v=verifier)=>new IndustrialManagementModel(a,v);
function good(r:Result):View{if(!r.ok)throw Error(r.reason);return r.value;}
function bad(r:Result,reason:string){assert.deepEqual(r,{ok:false,reason});}
function bind(v:View){return {revision:v.revision,legacyDigest:v.legacyDigest,digest:v.digest};}
function submit(m:IndustrialManagementModel,f=fmt){const d=good(m.saveDraft('ed',f,0,draft()));return good(m.transition('ed',f,d.sequence,'submit'));}
function approve(m:IndustrialManagementModel,f=fmt){const s=submit(m,f);return good(m.transition('ap',f,s.sequence,'approve',bind(s)));}
test('E2-01 empty partial draft is editable but not submittable',()=>{const m=model();const d=good(m.saveDraft('ed',fmt,0,{}));assert.equal(d.state,'draft');bad(m.transition('ed',fmt,1,'submit'),'invalid');assert.equal(good(m.inspect('rd',fmt)).sequence,1);});
test('E2-02 partial sections persist and replacement creates immutable revision',()=>{const m=model();const input={legacy:{labelFr:'TEST'}};const a=good(m.saveDraft('ed',fmt,0,input));input.legacy.labelFr='CHANGED';assert.equal((a.draft.legacy as {labelFr:string}).labelFr,'TEST');const b=good(m.saveDraft('ed',fmt,1,draft()));assert.equal(b.revision,2);assert.equal(m.history('rd',fmt)!.revisions.length,2);assert(Object.isFrozen(m.history('rd',fmt)!.revisions[0].draft.legacy));});
test('E2-03 complete lifecycle and exact E1 digest',async()=>{const m=model();const s=submit(m);assert.equal(s.digest,industrialV2Digest(fixture()));assert.deepEqual(await m.publicFormats(),[]);const a=good(m.transition('ap',fmt,s.sequence,'approve',bind(s)));assert.equal(a.state,'approved');const p=await m.publicFormats();assert.equal(p![0].orderable,false);assert.equal(p![0].id,fmt);assert(!JSON.stringify(p).includes('TEST_ONLY_PROOF'));assert(!JSON.stringify(p).includes('factoryCostMinor'));assert.deepEqual(m.history('rd',fmt)!.events.map(e=>e.state),['draft','submitted','approved']);});
test('E2-04 CAS prevents stale write and duplicated transition',()=>{const m=model();const s=submit(m);bad(m.saveDraft('ed',fmt,0,draft()),'conflict');good(m.transition('ap',fmt,s.sequence,'approve',bind(s)));bad(m.transition('ap',fmt,s.sequence,'approve',bind(s)),'conflict');assert.equal(m.history('rd',fmt)!.events.length,3);});
test('E2-05 approval before submission and edit while submitted refused',()=>{const m=model();const d=good(m.saveDraft('ed',fmt,0,draft()));bad(m.transition('ap',fmt,1,'approve',bind(d)),'state');good(m.transition('ed',fmt,1,'submit'));bad(m.saveDraft('ed',fmt,2,draft()),'state');});
test('E2-06 missing or mismatched bindings fail closed',()=>{const m=model();const s=submit(m);for(const b of [undefined,{...bind(s),revision:2},{...bind(s),digest:'0'.repeat(64)},{...bind(s),legacyDigest:'0'.repeat(64)},{...bind(s),orderable:true}])bad(m.transition('ap',fmt,s.sequence,'approve',b),'conflict');assert.equal(good(m.inspect('rd',fmt)).state,'submitted');});
test('E2-07 self approval and self rejection denied',()=>{const m=model();const s=submit(m);bad(m.transition('self',fmt,s.sequence,'approve',bind(s)),'denied');bad(m.transition('self',fmt,s.sequence,'reject',bind(s),'TEST'),'denied');});
test('E2-08 prior contributor and submitter cannot approve',()=>{const m=model();good(m.saveDraft('ed',fmt,0,{}));good(m.saveDraft('ed2',fmt,1,draft()));const s=good(m.transition('ed',fmt,2,'submit'));bad(m.transition('self',fmt,3,'approve',bind(s)),'denied');bad(m.transition('self2',fmt,3,'approve',bind(s)),'denied');});
test('E2-09 rejection with reason, new revision and contributor retained',()=>{const m=model();const s=submit(m);bad(m.transition('ap',fmt,2,'reject',bind(s),''),'invalid');const r=good(m.transition('ap',fmt,2,'reject',bind(s),'TEST correction'));assert.equal(r.state,'rejected');const d=good(m.saveDraft('ed2',fmt,3,draft()));assert.equal(d.revision,2);const n=good(m.transition('ed2',fmt,4,'submit'));bad(m.transition('self',fmt,5,'approve',bind(n)),'denied');good(m.transition('ap',fmt,5,'approve',bind(n)));});
test('E2-10 withdrawal terminal for revision and hides public format',async()=>{const m=model();const a=approve(m);const w=good(m.transition('rv',fmt,a.sequence,'withdraw',bind(a),'TEST retrait'));assert.equal(w.state,'withdrawn');assert.deepEqual(await m.publicFormats(),[]);bad(m.transition('ap',fmt,w.sequence,'approve',bind(w)),'state');assert.equal(good(m.saveDraft('ed',fmt,w.sequence,draft())).revision,2);});
test('E2-11 new draft masks approved revision, no fallback even after rejection',async()=>{const m=model();const a=approve(m);good(m.saveDraft('ed',fmt,a.sequence,draft()));assert.deepEqual(await m.publicFormats(),[]);const s=good(m.transition('ed',fmt,4,'submit'));good(m.transition('ap',fmt,5,'reject',bind(s),'TEST'));assert.deepEqual(await m.publicFormats(),[]);});
test('E2-12 authority roles and forged credential denied',()=>{const m=model();for(const c of ['ap','rv','rd','outsider',{actorId:'editor-1',role:'editor'}])bad(m.saveDraft(c,fmt,0,{}),'denied');assert.equal(m.history('outsider',fmt),null);});
test('E2-13 action and format bound authority response',()=>{for(const a of [{authorize:()=>({actorId:'editor-1',role:'editor',action:'submit',formatId:fmt})},{authorize:()=>({actorId:'editor-1',role:'editor',action:'edit',formatId:'other'})},{authorize:()=>({actorId:'editor-1',role:'editor',action:'edit',formatId:fmt,extra:true})}])bad(model(a).saveDraft('ed',fmt,0,{}),'denied');});
test('E2-14 unavailable authority never commits',()=>{const m=model({authorize(){throw Error('offline');}});bad(m.saveDraft('ed',fmt,0,{}),'unavailable');});
test('E2-15 evidence verifier absent/malformed/unbound denies approval',async()=>{for(const v of [null,{verified:true},{verified:false}, {...bind({revision:1,legacyDigest:'x',digest:'x'} as View),formatId:fmt,proofRef:'TEST',verified:true}]){const m=model(authority,{verify:()=>v});const s=submit(m);bad(m.transition('ap',fmt,2,'approve',bind(s)),'unverified');assert.deepEqual(await m.publicFormats(),[]);}});
test('E2-16 verifier exception and reentrancy are fail closed',()=>{const v:EvidenceVerifier={verify(){bad(m.saveDraft('ed','other',0,{}),'unavailable');throw Error('offline');}};const m=model(authority,v);const s=submit(m);bad(m.transition('ap',fmt,2,'approve',bind(s)),'unavailable');assert.equal(good(m.inspect('rd',fmt)).state,'submitted');});
test('E2-17 role scoped to one format, no cross-format history',()=>{const a:Authority={authorize(c,act,f){return f===fmt?authority.authorize(c,act,f):null;}};const m=model(a);good(m.saveDraft('ed',fmt,0,{}));bad(m.saveDraft('ed','other',0,{}),'denied');assert.equal(m.history('rd','other'),null);});
test('E2-18 unknown fields, identity injection, getter, sparse array and negative values denied',()=>{const m=model();const getter={};Object.defineProperty(getter,'legacy',{enumerable:true,get(){throw Error('getter')}});for(const v of [{orderable:true},{legacy:{revision:1}},{legacy:{modelId:PILOT_MODEL}},{details:{bom:[{unknown:1}]}},{details:{bom:new Array(1)}},{legacy:{widthMm:-1}},getter,JSON.parse('{"__proto__":{}}')])bad(m.saveDraft('ed',fmt,0,v),'invalid');});
test('E2-19 invalid full semantics blocked by original parser',()=>{const m=model();const d=draft();d.details.bom[0].quantity=0;good(m.saveDraft('ed',fmt,0,d));bad(m.transition('ed',fmt,1,'submit'),'invalid');});
test('E2-20 multiple formats independent; sorted and no leakage',async()=>{const m=model();approve(m,'test-z');approve(m,'test-a');assert.deepEqual((await m.publicFormats())!.map(x=>x.id),['test-a','test-z']);});
test('E2-21 revoker authority required',()=>{const m=model();const a=approve(m);bad(m.transition('ed',fmt,a.sequence,'withdraw',bind(a),'TEST'),'denied');bad(m.transition('ap',fmt,a.sequence,'withdraw',bind(a),'TEST'),'denied');});
test('E2-22 snapshots invalidated by concurrent mutation in model',async()=>{const m=model();const a=approve(m);const pending=m.publicFormats();good(m.transition('rv',fmt,a.sequence,'withdraw',bind(a),'TEST'));assert.equal(await pending,null);assert.deepEqual(await m.publicFormats(),[]);});
test('E2-23 V2 binding changes for BOM and rejects stale tariff',()=>{const m=model();const a=approve(m);const d=draft();d.details.bom[0].quantity++;good(m.saveDraft('ed',fmt,a.sequence,d));const s=good(m.transition('ed',fmt,4,'submit'));assert.notEqual(s.digest,a.digest);assert(!matchesFutureTariffBinding({modelId:PILOT_MODEL,formatId:fmt,revision:s.revision,legacyDigest:s.legacyDigest!,industrialV2Digest:s.digest!},{modelId:PILOT_MODEL,formatId:fmt,industrialRevision:a.revision,industrialDigest:a.legacyDigest,industrialV2Digest:a.digest}));});
test('E2-24 malformed inputs and absent record distinguished after authorization',()=>{const m=model();bad(m.saveDraft('ed','../x',0,{}),'invalid');bad(m.saveDraft('ed',fmt,-1,{}),'invalid');bad(m.transition('ed',fmt,0,'submit'),'missing');bad(m.inspect('outsider',fmt),'denied');});
test('E2-25 bounded format count',()=>{const m=model();for(let i=0;i<256;i++)good(m.saveDraft('ed','test-'+i,0,{}));bad(m.saveDraft('ed','test-extra',0,{}),'limit');});
test('E2-26 draft size and per-array limits',()=>{const m=model();bad(m.saveDraft('ed',fmt,0,{details:{bom:new Array(257).fill({})}}),'invalid');const x='x'.repeat(500);bad(m.saveDraft('ed',fmt,0,{details:{bom:Array.from({length:256},()=>({partRef:x,material:x,finish:x}))}}),'limit');});
test('E2-27 history returned immutable, failed operations leave no event',()=>{const m=model();const s=submit(m);bad(m.transition('self',fmt,s.sequence,'approve',bind(s)),'denied');const h=m.history('rd',fmt)!;assert(Object.isFrozen(h.events));assert(Object.isFrozen(h.events[0]));assert(Object.isFrozen(h.revisions[0].contributors));assert.equal(h.events.length,2);});

test('LOT2-D diagnostics and canonical validation share the same result',()=>{
 const good=fixture();
 assert.deepEqual(diagnoseIndustrialV2(good),{valid:true});
 assert(parseIndustrialV2(good));
 for(const [section,input] of [
 ['structure',{}],
 ['legacy',{...good,legacy:{...good.legacy,widthMm:0}}],
 ['dimensions',{...good,details:{...good.details,dimensions:{...good.details.dimensions,widthToleranceMm:100}}}],
 ['manufacturer',{...good,manufacturer:{...good.manufacturer,documentDate:'2026-02-30'}}],
 ['bom',{...good,details:{...good.details,bom:[]}}],
 ['electrical',{...good,details:{...good.details,electrical:{...good.details.electrical,ratedVoltageMv:0}}}],
 ['mounting',{...good,details:{...good.details,mounting:{...good.details.mounting,method:''}}}],
 ['artwork',{...good,details:{...good.details,artwork:{...good.details.artwork,usableWidthMm:101}}}],
 ['packaging',{...good,details:{...good.details,packaging:{...good.details.packaging,grossMassG:1}}}],
 ['commercial',{...good,details:{...good.details,commercial:{...good.details.commercial,leadMinDays:3,leadMaxDays:2}}}],
 ['quality',{...good,details:{...good.details,quality:{...good.details.quality,inspection:''}}}]
 ] as const){
  const result=diagnoseIndustrialV2(input);
  assert.deepEqual(result,{valid:false,section});
  assert.equal(parseIndustrialV2(input),null);
  assert(Object.isFrozen(result));
 }
});
test('LOT2-D diagnosis reports first blocking section without echoing values',()=>{
 const good=fixture();
 const x={...good,details:{...good.details,bom:[],commercial:{...good.details.commercial,currency:'TEST_ONLY_BAD'}}};
 assert.deepEqual(diagnoseIndustrialV2(x),{valid:false,section:'bom'});
 assert.deepEqual(diagnoseIndustrialV2({...x,details:{...x.details,bom:good.details.bom}}),{valid:false,section:'commercial'});
 assert.deepEqual(diagnoseIndustrialV2(good),{valid:true});
 assert.equal(industrialV2Digest(good),industrialV2Digest(fixture()));
});
test('LOT2-D document diagnosis is not approval and cannot mutate history',async()=>{
 const m=model();
 const d=good(m.saveDraft('ed',fmt,0,draft()));
 assert.deepEqual(diagnoseIndustrialV2(fixture()),{valid:true});
 assert.equal(good(m.inspect('rd',fmt)).sequence,d.sequence);
 assert.deepEqual(await m.publicFormats(),[]);
});

test('VALIDATION01 exact stored revision and canonical business digest',()=>{
 const raw=draft(),canonical=parseDraft(raw),digest=draftFingerprint(canonical);
 const b=prepareIndustrialSubmission(fmt,1,raw,digest);
 assert(b);assert.equal(b.digest,industrialV2Digest(fixture()));
 assert.throws(()=>prepareIndustrialSubmission(fmt,1,raw,'0'.repeat(64)));
 assert.equal(prepareIndustrialSubmission(fmt,1,{},draftFingerprint(parseDraft({}))),null);
});
test('VALIDATION01 independent review bound to exact revision, distinct from contributors and submitter',()=>{
 const raw=draft();const binding=prepareIndustrialSubmission(fmt,1,raw,draftFingerprint(parseDraft(raw)));assert(binding);
 const ctx={binding,contributors:['author-1','author-2'],submitter:'submitter-1'};
 const positive=planIndustrialReview(ctx,'controller-1',binding,'positive');assert(positive);
 assert(hasIndependentPositiveReview(ctx,'approver-1',positive));
 for(const who of ['author-1','author-2','submitter-1','controller-1'])assert.equal(hasIndependentPositiveReview(ctx,who,positive),false);
 for(const who of ctx.contributors.concat(ctx.submitter))assert.equal(planIndustrialReview(ctx,who,binding,'positive'),null);
 for(const changed of [{...binding,revision:2},{...binding,formatId:'other'},{...binding,digest:'0'.repeat(64)},{...binding,legacyDigest:'0'.repeat(64)}]){
  assert.equal(planIndustrialReview(ctx,'controller-1',changed,'positive'),null);
  assert.equal(hasIndependentPositiveReview(ctx,'approver-1',{...positive,...changed}),false);
 }
 const correction=planIndustrialReview(ctx,'controller-1',binding,'correction','TEST correction');assert(correction);
 assert.equal(hasIndependentPositiveReview(ctx,'approver-1',correction),false);
 assert.equal(planIndustrialReview(ctx,'controller-1',binding,'correction',''),null);
 assert.equal(planIndustrialReview(ctx,'controller-1',binding,'positive','unexpected'),null);
 assert.equal(hasIndependentPositiveReview(ctx,'approver-1',null),false);
});
