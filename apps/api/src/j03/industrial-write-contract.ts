import {createHash} from 'node:crypto';
import {formatIdOk,type Summary} from './admin-read-policy';

/** Source-only wire contract shared with the existing reference model.
 * Parsing and fingerprints are not authorization, persistence or proof of commit. */
export type CommandAction='edit'|'submit'|'approve'|'reject'|'withdraw';
export type IndustrialCommand=Readonly<{commandId:string;formatId:string;expectedSequence:number;action:CommandAction;draft?:unknown;binding?:unknown;reason?:unknown}>;
export type CommandResult=Readonly<{ok:true;receipt:Summary;replayed:boolean}|{ok:false;reason:'invalid'|'denied'|'conflict'|'unverified'|'unavailable'}>;
type Obj=Record<string,unknown>;
const plain=(x:unknown):x is Obj=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
function exact(x:unknown,keys:readonly string[]):x is Obj {return plain(x)&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d&&'value'in d&&d.enumerable;});}
const commandActions:Readonly<Record<CommandAction,true>>=Object.freeze({edit:true,submit:true,approve:true,reject:true,withdraw:true});
const fields=['commandId','formatId','expectedSequence','action'];
export function parseIndustrialCommand(raw:unknown):IndustrialCommand|null {
 if(typeof raw!=='string'||raw.length>300000||Buffer.byteLength(raw,'utf8')>300000)return null;
 const v:unknown=JSON.parse(raw);if(JSON.stringify(v)!==raw||!plain(v)||typeof v.action!=='string'||!Object.hasOwn(commandActions,v.action))return null;
 const action=v.action as CommandAction;
 const keys=action==='edit'?[...fields,'draft']:action==='submit'?fields:action==='approve'?[...fields,'binding']:[...fields,'binding','reason'];
 if(!exact(v,keys)||typeof v.commandId!=='string'||! /^[a-zA-Z0-9_-]{16,64}$/.test(v.commandId)||!formatIdOk(v.formatId)||typeof v.expectedSequence!=='number'||!Number.isSafeInteger(v.expectedSequence)||v.expectedSequence<0||v.expectedSequence>4096||Object.is(v.expectedSequence,-0))return null;
 return Object.freeze(v) as IndustrialCommand;
}

export function industrialCommandFingerprint(raw:string):string {
 return createHash('sha256').update('PANOKIT/J03/COMMAND/V1\0').update(raw).digest('hex');
}
/** A future authorized server adapter must implement the full atomic contract
 * in docs/j03-industrial-write-contract.md. No implementation or provider is
 * installed by this interface. Credentials and actor identity are server-side;
 * a parsed request or fingerprint alone never authorizes a transaction. */
export interface IndustrialWriteTransactionPort {
 execute(credential:unknown,raw:unknown):Promise<CommandResult>;
}

/** Explicit scoped command; the original five-action parser and model are unchanged. */
export type TechnicalDraftCommand=Readonly<{commandId:string;formatId:string;expectedSequence:number;action:'edit_technical';draft:unknown}>;
export function parseTechnicalDraftCommand(raw:unknown):TechnicalDraftCommand|null {
 if(typeof raw!=='string'||raw.length>300000||Buffer.byteLength(raw,'utf8')>300000)return null;
 const v:unknown=JSON.parse(raw);
 if(JSON.stringify(v)!==raw||!exact(v,[...fields,'draft'])||v.action!=='edit_technical')return null;
 const base=parseIndustrialCommand(JSON.stringify({...v,action:'edit'}));
 return base?Object.freeze({...base,action:'edit_technical',draft:base.draft}):null;
}

/** Separate review envelope, no change to the historical command model. */
export type IndustrialReviewCommand=Readonly<{commandId:string;formatId:string;expectedSequence:number;action:'review';binding:unknown;decision:'positive'|'correction';reason?:unknown}>;
export function parseIndustrialReviewCommand(raw:unknown):IndustrialReviewCommand|null {
 if(typeof raw!=='string'||raw.length>300000||Buffer.byteLength(raw,'utf8')>300000)return null;
 const v:unknown=JSON.parse(raw);
 if(JSON.stringify(v)!==raw||!plain(v)||v.action!=='review'||(v.decision!=='positive'&&v.decision!=='correction'))return null;
 if(!exact(v,v.decision==='positive'?[...fields,'binding','decision']:[...fields,'binding','decision','reason']))return null;
 const base=parseIndustrialCommand(JSON.stringify({commandId:v.commandId,formatId:v.formatId,expectedSequence:v.expectedSequence,action:'approve',binding:v.binding}));
 return base?Object.freeze(v) as IndustrialReviewCommand:null;
}
