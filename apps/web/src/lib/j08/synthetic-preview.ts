import type {BatLabStatus,BatLabState,BatLabPreview,BatLabDecisionInput,BatLabDecisionState} from './bat-lab-transport';
export type Scenario='review'|'waiting'|'expired'|'replaced'|'locked'|'unavailable';
type Result<T>={status:'ok';value:T}|{status:'unavailable'};
const unavailable={status:'unavailable'} as const;
const VERSION=2;
export const TEST_CODE='123456';
export function previewEnabled(env:string|undefined){return env==='preview';}
/** Deliberately synthetic per-tab simulation. No identity, persistence, private document, or real decision. */
export function createSyntheticTransport(scenario:Scenario,load:(signal?:AbortSignal)=>Promise<BatLabPreview>,now=Date.now){
 let state:BatLabStatus=scenario==='unavailable'?'review':scenario;
 let attempts=0,issuedAt:number|undefined,seen=false;
 const ok=(result:BatLabDecisionState['result']):Result<BatLabDecisionState>=>({status:'ok',value:{scope:'LAB',manufacturable:false,version:VERSION,result}});
 const disabled=(signal?:AbortSignal)=>scenario==='unavailable'||!!signal?.aborted;
 return {
  async status(signal?:AbortSignal):Promise<Result<BatLabState>>{
   return disabled(signal)?unavailable:{status:'ok',value:{scope:'LAB',manufacturable:false,version:VERSION,status:state}};
  },
  async preview(signal?:AbortSignal):Promise<Result<BatLabPreview>>{
   if(disabled(signal)||state!=='review')return unavailable;
   try{const value=await load(signal);if(disabled(signal)||state!=='review')return unavailable;seen=true;return {status:'ok',value};}catch{return unavailable;}
  },
  async decision(input:BatLabDecisionInput,version:number,signal?:AbortSignal):Promise<Result<BatLabDecisionState>>{
   if(disabled(signal)||version!==VERSION||state!=='review'||!seen||!input||typeof input!=='object')return unavailable;
   const keys=Object.keys(input).sort().join(',');
   if(input.action==='request-otp'&&keys==='action'&&issuedAt===undefined){issuedAt=now();return ok('otp-sent');}
   if(input.action==='refuse'&&keys==='action,explicit,locale'&&input.explicit===true&&(input.locale==='fr'||input.locale==='ar')){state='refused';return ok('refused');}
   if(input.action!=='confirm'||keys!=='action,code,explicit,locale'||input.explicit!==true||(input.locale!=='fr'&&input.locale!=='ar')||!/^\d{6}$/.test(input.code)||issuedAt===undefined||now()<issuedAt||now()-issuedAt>=300000)return unavailable;
   if(input.code===TEST_CODE){state='approved';issuedAt=undefined;return ok('approved');}
   attempts++;if(attempts>=5){state='locked';issuedAt=undefined;return ok('locked');}return ok('wrong');
  }
 };
}
export async function fetchSyntheticPreview(signal?:AbortSignal):Promise<BatLabPreview>{
 const r=await fetch('/preview/bat/fixture',{signal,cache:'no-store',redirect:'error',credentials:'same-origin'});
 // HTTP framing may be chunked or compressed by Next/Vercel. Validate the decoded PNG size instead.
 const length=r.headers.get('x-bat-fixture-length'),expected=r.headers.get('x-bat-preview-sha256'),source=r.headers.get('x-bat-source-sha256');
 if(!r.ok||r.headers.get('content-type')!=='image/png'||r.headers.get('cache-control')!=='no-store'||r.headers.get('x-content-type-options')!=='nosniff'||!length||!/^\d+$/.test(length)||Number(length)<57||Number(length)>1000000||!expected||!source||!/^([0-9a-f]{64})$/.test(expected)||!/^([0-9a-f]{64})$/.test(source))throw Error('FIXTURE_UNAVAILABLE');
 const reader=r.body?.getReader();if(!reader)throw Error('FIXTURE_UNAVAILABLE');
 const chunks:Uint8Array[]=[];let total=0;
 try{for(;;){const x=await reader.read();if(x.done)break;total+=x.value.length;if(total>1000000)throw Error('FIXTURE_LIMIT');chunks.push(x.value);}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 if(signal?.aborted||total!==Number(length)||total<57||![137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x))throw Error('FIXTURE_INVALID');
 const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(actual!==expected)throw Error('FIXTURE_DIGEST');
 return {blob:new Blob([bytes],{type:'image/png'}),sourceDigest:source,previewDigest:actual};
}
