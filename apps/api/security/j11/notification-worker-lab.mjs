// LAB worker: only three parameterized database RPCs; no provider, URL or transport.
const terminals=new Set(['PENDING','CLAIMED','RETRY_WAIT','SUPPRESSED','CANCELLED_STALE','SIMULATED_ACCEPTED','FAILED_FINAL','DELIVERY_UNKNOWN','denied']);
const id=/^[a-f0-9]{64}$/,uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const valid=c=>c&&c.status==='claimed'&&id.test(c.intentId)&&Number.isInteger(c.fence)&&c.fence>=1&&c.fence<=20&&uuid.test(c.token);
export function createWorkerLab(open){
 if(process.env.CI!=='true'||process.env.J11_DISPOSABLE_PG17!=='YES'||process.env.J11_WORKER_LAB!=='YES')throw Error('LAB only');
 async function rpc(q,args=[]){const db=await open();try{const r=await db.query(q,args);if(r.rows.length!==1)throw Error('invalid SQL result');return r.rows[0].value;}finally{await db.close();}}
 async function claim(){const c=await rpc('select j11_private.claim_next() as value');
  if(!valid(c)&&!(c?.status==='idle')&&!(c?.status==='swept'&&['FAILED_FINAL','CANCELLED_STALE'].includes(c.state)))throw Error('invalid claim');
  return c;
 }
 async function finish(c){if(!valid(c))throw Error('invalid claim');const s=await rpc('select j11_private.finish_claim($1,$2,$3) as value',[c.intentId,c.fence,c.token]);if(!terminals.has(s))throw Error('invalid finish');return s;}
 async function reconcile(c){if(!valid(c))throw Error('invalid claim');const s=await rpc('select j11_private.reconcile_claim($1,$2,$3) as value',[c.intentId,c.fence,c.token]);if(!terminals.has(s))throw Error('invalid reconciliation');return s;}
 async function tick(){
  let c;
  try{c=await claim();}catch{return {status:'unavailable',stage:'claim'};}
  if(c.status!=='claimed')return c;
  try{return {status:'settled',state:await finish(c)};}catch{
   // Never blindly resend after an ambiguous database response.
   try{return {status:'reconciled',state:await reconcile(c)};}catch{return {status:'unavailable',stage:'reconcile'};}
  }
 }
 async function batch(max=32){if(!Number.isInteger(max)||max<1||max>64)throw Error('invalid batch');const results=[];for(let i=0;i<max;i++){const r=await tick();results.push(r);if(r.status==='idle'||r.status==='unavailable')break;}return results;}
 return Object.freeze({claim,finish,reconcile,tick,batch});
}
