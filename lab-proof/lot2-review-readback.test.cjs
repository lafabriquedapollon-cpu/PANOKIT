const {test}=require('node:test');
const assert=require('node:assert/strict');
const {executeAndReopenReview}=require('../build/review-contract.js');
const id='test-review-01',uuid='00000000-0000-4000-8000-000000000001';
const summary=(state,sequence=1,revision=1,formatId=id)=>({formatId,sequence,revision,state,orderable:false});
const ok=value=>({ok:true,value});
const bad=reason=>({ok:false,reason});
const snapshot=(state='draft',actions=['submit'])=>({summary:summary(state),actions});
const port=(receipt,read)=>{const calls=[];return {calls,async execute(request){calls.push(['execute',request]);return receipt;},async open(formatId){calls.push(['open',formatId]);return read;}};};
test('all four existing review transitions require an exact fresh read',async()=>{
 for(const [from,action,to] of [['draft','submit','submitted'],['submitted','approve','approved'],['submitted','reject','rejected'],['approved','withdraw','withdrawn']]){
  const reason=['reject','withdraw'].includes(action)?'TEST_ONLY reason':undefined;
  const after={summary:summary(to,2),actions:[]};
  const p=port(ok(after.summary),ok(after));
  assert.deepEqual(await executeAndReopenReview(p,snapshot(from,[action]),uuid,action,reason),ok(after));
  assert.deepEqual(p.calls,[['execute',{formatId:id,expectedSequence:1,commandId:uuid,action,...(reason?{reason}:{})}],['open',id]]);
 }
});
test('receipt alone is not sufficient; no retry after ambiguous result',async()=>{
 for(const read of [null,bad('unavailable'),bad('invalid'),bad('unverified'),ok({summary:summary('draft'),actions:['submit']})]){
  const p=port(ok(summary('submitted',2)),read);
  assert.deepEqual(await executeAndReopenReview(p,snapshot(),uuid,'submit'),bad('unavailable'));
  assert.equal(p.calls.length,2);
 }
});
test('newer sequence is conflict; fresh refusal is respected',async()=>{
 for(const [read,reason] of [[ok({summary:summary('rejected',3),actions:[]}), 'conflict'],[bad('denied'),'denied'],[bad('conflict'),'conflict']]){
  const p=port(ok(summary('submitted',2)),read);
  assert.deepEqual(await executeAndReopenReview(p,snapshot(),uuid,'submit'),bad(reason));assert.equal(p.calls.length,2);
 }
});
test('reject mismatched format, revision, state, orderable and malformed actions',async()=>{
 const base=summary('submitted',2);
 for(const read of [{summary:{...base,formatId:'test-other'},actions:[]},{summary:{...base,revision:2},actions:[]},{summary:{...base,state:'rejected'},actions:[]},{summary:{...base,orderable:true},actions:[]},{summary:base,actions:['submit']},{summary:base,actions:['approve','approve']}]){
  const p=port(ok(base),ok(read));assert.deepEqual(await executeAndReopenReview(p,snapshot(),uuid,'submit'),bad('unavailable'));
 }
});
test('invalid receipt or denied execution never opens or retries',async()=>{
 for(const [receipt,reason] of [[ok(summary('draft',2)),'unavailable'],[bad('denied'),'denied'],[bad('unverified'),'unverified']]){
  const p=port(receipt,null);assert.deepEqual(await executeAndReopenReview(p,snapshot(),uuid,'submit'),bad(reason));assert.equal(p.calls.length,1);
 }
});
test('malformed action, command ID and reason never touch port',async()=>{
 for(const [s,c,a,r] of [[snapshot(),uuid,'approve',undefined],[snapshot(),'bad','submit',undefined],[snapshot(),uuid,'submit','extra'],[snapshot('submitted',['reject']),uuid,'reject',''],[snapshot('submitted',['reject']),uuid,'reject',' bad'],[snapshot('approved',['withdraw']),uuid,'withdraw',undefined]]){
  const p=port(null,null);assert.deepEqual(await executeAndReopenReview(p,s,c,a,r),bad('invalid'));assert.equal(p.calls.length,0);
 }
});
test('port mutation cannot change prior identity or action',async()=>{
 const p={async execute(x){x.formatId='test-other';x.action='approve';return ok(summary('submitted',2));},async open(formatId){assert.equal(formatId,id);return ok({summary:summary('submitted',2),actions:[]});}};
 assert.equal((await executeAndReopenReview(p,snapshot(),uuid,'submit')).ok,true);
});
test('thrown read after execution does not retry or report success',async()=>{
 let writes=0;const p={async execute(){writes++;return ok(summary('submitted',2));},async open(){throw Error('TEST_ONLY unavailable');}};
 assert.deepEqual(await executeAndReopenReview(p,snapshot(),uuid,'submit'),bad('unavailable'));assert.equal(writes,1);
});
