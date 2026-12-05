import {createHash} from 'node:crypto';
import {IndustrialManagementModel,type Authority,type EvidenceVerifier,type Role,type Result} from './industrial-management';
import {formatIdOk,grant,readError,summary,type ReadAuthority,type Summary} from './admin-read-policy';

/** Single-process SOURCE_ONLY composition. Ports are trusted server-side placeholders.
 * No HTTP handler, identity issuer, durable receipt, database or publication capability. */
export type CommandAction='edit'|'submit'|'approve'|'reject'|'withdraw';
export type WriteCapability='replace_technical'|'replace_commercial'|'replace_evidence'|'submit'|'approve'|'reject'|'withdraw';
export type WriteAuthority={authorizeCommand(credential:unknown,request:Readonly<{action:CommandAction;formatId:string;required:readonly WriteCapability[]}>):unknown};
type Obj=Record<string,unknown>;
type Command=Readonly<{commandId:string;formatId:string;expectedSequence:number;action:CommandAction;draft?:unknown;binding?:unknown;reason?:unknown}>;
type Principal=Readonly<{actorId:string;role:Role;action:CommandAction;formatId:string}>;
type Receipt=Readonly<{fingerprint:string;value:Summary}>;
export type CommandResult=Readonly<{ok:true;receipt:Summary;replayed:boolean}|{ok:false;reason:'invalid'|'denied'|'conflict'|'unverified'|'unavailable'}>;
const error=(reason:Extract<CommandResult,{ok:false}>['reason']):CommandResult=>Object.freeze({ok:false,reason});
const plain=(x:unknown):x is Obj=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
function exact(x:unknown,keys:readonly string[]):x is Obj {return plain(x)&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d&&'value'in d&&d.enumerable;});}
const actorOk=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const roles:Readonly<Record<CommandAction,Role>>={edit:'editor',submit:'editor',approve:'approver',reject:'approver',withdraw:'revoker'};
const required:Readonly<Record<CommandAction,readonly WriteCapability[]>>=Object.freeze({edit:Object.freeze(['replace_technical','replace_commercial','replace_evidence'] as const),submit:Object.freeze(['submit'] as const),approve:Object.freeze(['approve'] as const),reject:Object.freeze(['reject'] as const),withdraw:Object.freeze(['withdraw'] as const)});
const fields=['commandId','formatId','expectedSequence','action'];
function parse(raw:unknown):Command|null {
 if(typeof raw!=='string'||raw.length>300000||Buffer.byteLength(raw,'utf8')>300000)return null;
 const v:unknown=JSON.parse(raw);if(JSON.stringify(v)!==raw||!plain(v)||typeof v.action!=='string'||!Object.hasOwn(roles,v.action))return null;
 const action=v.action as CommandAction;
 const keys=action==='edit'?[...fields,'draft']:action==='submit'?fields:action==='approve'?[...fields,'binding']:[...fields,'binding','reason'];
 if(!exact(v,keys)||typeof v.commandId!=='string'||! /^[a-zA-Z0-9_-]{16,64}$/.test(v.commandId)||!formatIdOk(v.formatId)||typeof v.expectedSequence!=='number'||!Number.isSafeInteger(v.expectedSequence)||v.expectedSequence<0||v.expectedSequence>4096||Object.is(v.expectedSequence,-0))return null;
 return Object.freeze(v) as Command;
}
function basePrincipal(port:Authority,credential:unknown,c:Command):Principal|null {
 const v=port.authorize(credential,c.action,c.formatId);
 return exact(v,['actorId','role','action','formatId'])&&actorOk(v.actorId)&&v.role===roles[c.action]&&v.action===c.action&&v.formatId===c.formatId?Object.freeze({actorId:v.actorId,role:roles[c.action],action:c.action,formatId:c.formatId}):null;
}
function authorized(base:Authority,write:WriteAuthority,credential:unknown,c:Command):Principal|null {
 const principal=basePrincipal(base,credential,c);if(!principal)return null;
 const caps=required[c.action];const v=write.authorizeCommand(credential,Object.freeze({action:c.action,formatId:c.formatId,required:caps}));
 if(!exact(v,['actorId','action','formatId','capabilities'])||v.actorId!==principal.actorId||v.action!==c.action||v.formatId!==c.formatId||!Array.isArray(v.capabilities)||v.capabilities.length!==caps.length||Reflect.ownKeys(v.capabilities).length!==caps.length+1)return null;
 for(let i=0;i<caps.length;i++){const d=Object.getOwnPropertyDescriptor(v.capabilities,String(i));if(!d||!('value'in d)||!d.enumerable||d.value!==caps[i])return null;}
 return principal;
}
const same=(a:Principal|null,b:Principal)=>a!==null&&a.actorId===b.actorId&&a.role===b.role&&a.action===b.action&&a.formatId===b.formatId;
export class IndustrialCommandModel {
 #model:IndustrialManagementModel;#base:Authority;#write:WriteAuthority;#busy=false;#receipts=new Map<string,Receipt>();
 #active:{credential:unknown;command:Command;principal:Principal}|null=null;
 constructor(base:Authority,write:WriteAuthority,verifier:EvidenceVerifier,read:ReadAuthority){
  this.#base=base;this.#write=write;
  // The enclosed E2 instance is never returned. Its raw objects do not cross this facade.
  this.#model=new IndustrialManagementModel({authorize:(credential,action,formatId)=>{
   if(action==='inspect')return this.#base.authorize(credential,action,formatId);
   const ctx=this.#active;if(!ctx||ctx.credential!==credential||ctx.command.action!==action||ctx.command.formatId!==formatId)return null;
   const p=authorized(this.#base,this.#write,credential,ctx.command);return same(p,ctx.principal)?p:null;
  }},{verify:(document,binding)=>{
   const proof=verifier.verify(document,binding);const ctx=this.#active;
   // Re-check after the synchronous proof port; this is NOT distributed fencing.
   if(!ctx||!same(authorized(this.#base,this.#write,ctx.credential,ctx.command),ctx.principal))throw Error('authority changed');
   return proof;
  }},{authorizeRead:(credential,capability,formatId)=>{
   if(capability==='technical'||capability==='commercial'||capability==='evidence'){
    const who=grant(read,credential,capability,formatId);
    if(!who||grant(read,credential,'summary',formatId)!==who)return null;
    return {actorId:who,capability,formatId};
   }
   return read.authorizeRead(credential,capability,formatId);
  }});
 }
 execute(credential:unknown,raw:unknown):CommandResult {
  if(this.#busy)return error('unavailable');this.#busy=true;
  try {
   let c:Command|null;try{c=parse(raw);}catch{return error('invalid');}if(!c)return error('invalid');
   const p=authorized(this.#base,this.#write,credential,c);if(!p)return error('denied');
   // Scoped to actor + format; byte-exact request replay. Receipts are historical acknowledgements, not a current read.
   const key=JSON.stringify([p.actorId,c.formatId,c.commandId]);const fingerprint=createHash('sha256').update('PANOKIT/J03/COMMAND/V1\0').update(raw as string).digest('hex');
   const receipt=this.#receipts.get(key);
   if(receipt)return receipt.fingerprint===fingerprint?Object.freeze({ok:true,receipt:receipt.value,replayed:true}):error('conflict');
   if(this.#receipts.size>=4096)return error('unavailable');
   this.#active={credential,command:c,principal:p};
   let r:Result;if(c.action==='edit')r=this.#model.saveDraft(credential,c.formatId,c.expectedSequence,c.draft);
   else r=this.#model.transition(credential,c.formatId,c.expectedSequence,c.action,c.binding,c.reason);
   if(!r.ok){switch(r.reason){case 'denied':return error('denied');case 'invalid':return error('invalid');case 'unverified':return error('unverified');case 'conflict':case 'state':case 'missing':return error('conflict');default:return error('unavailable');}}
   const value=summary(r.value);this.#receipts.set(key,Object.freeze({fingerprint,value}));return Object.freeze({ok:true,receipt:value,replayed:false});
  }catch{return error('unavailable');}finally{this.#active=null;this.#busy=false;}
 }
 adminList(credential:unknown,input:unknown){if(this.#busy)return readError('unavailable');this.#busy=true;try{return this.#model.adminList(credential,input);}finally{this.#busy=false;}}
 adminDetail(credential:unknown,formatId:unknown,section:unknown){if(this.#busy)return readError('unavailable');this.#busy=true;try{return this.#model.adminDetail(credential,formatId,section);}finally{this.#busy=false;}}
 adminHistory(credential:unknown,formatId:unknown,input:unknown){if(this.#busy)return readError('unavailable');this.#busy=true;try{return this.#model.adminHistory(credential,formatId,input);}finally{this.#busy=false;}}
}
