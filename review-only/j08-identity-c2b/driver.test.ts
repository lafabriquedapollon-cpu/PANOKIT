import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {CheckedPgWirePool,createLabPgWire,identitySql,type Checkout} from './driver';
const expected={database:'lab_only',role:'lab_reader',budgetMs:1000};
const identity={db:expected.database,login:expected.role,role:expected.role,superuser:false,bypass:false,create_role:false,create_db:false,replication:false};
const delay=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
function fixture(row:unknown=identity,command='SELECT'){
 const c=new EventEmitter() as EventEmitter & {query:(t:string,v:unknown[])=>Promise<unknown>;release:(d:boolean)=>void};
 const releases:boolean[]=[],calls:{text:string;values:unknown[]}[]=[];
 c.release=d=>{releases.push(d);};
 c.query=async(text,values)=>{calls.push({text,values});return text===identitySql?{command,rows:[row]}:{command:'SELECT',rows:[{x:1}]};};
 const pool={connect:async()=>c} as unknown as Checkout;
 return {c,pool,releases,calls};
}
test('actual pg pool construction and close without connection',async()=>{const p=createLabPgWire({...expected,host:'example.invalid',port:5432,password:'TEST_ONLY',ca:'TEST_ONLY'});await p.close();});
test('identity precedes work; parameters retained; no socket reuse',async()=>{const f=fixture(),h=await new CheckedPgWirePool(f.pool,expected).checkout();assert.deepEqual(await h.execute({text:'SELECT $1',values:[123]}),{command:'SELECT',rows:[{x:1}]});assert.deepEqual(f.calls,[{text:identitySql,values:[]},{text:'SELECT $1',values:[123]}]);h.release();h.destroy();assert.deepEqual(f.releases,[true]);await assert.rejects(h.execute({text:'SELECT 1',values:[]}));});
for(const [key,value] of Object.entries({db:'other',login:'other',role:'other',superuser:true,bypass:true,create_role:true,create_db:true,replication:true}))test('reject '+key,async()=>{const f=fixture({...identity,[key]:value});await assert.rejects(new CheckedPgWirePool(f.pool,expected).checkout(),/PG_WIRE_UNAVAILABLE/);assert.deepEqual(f.releases,[true]);assert.equal(f.calls.length,1);});
test('reject malformed role projection',async()=>{const f=fixture({...identity,bypass:null});await assert.rejects(new CheckedPgWirePool(f.pool,expected).checkout());assert.deepEqual(f.releases,[true]);});
test('reject non-SELECT identity ACK',async()=>{const f=fixture(identity,'UPDATE');await assert.rejects(new CheckedPgWirePool(f.pool,expected).checkout());assert.deepEqual(f.releases,[true]);});
test('reject invalid expected config',()=>{const f=fixture();assert.throws(()=>new CheckedPgWirePool(f.pool,{...expected,budgetMs:0}));assert.throws(()=>new CheckedPgWirePool(f.pool,{...expected,role:'bad role'}));assert.equal(f.calls.length,0);});
test('late checkout is destroyed',async()=>{const f=fixture();const p={connect:async()=>{await delay(60);return f.pool.connect();}};await assert.rejects(new CheckedPgWirePool(p,{...expected,budgetMs:10}).checkout());await delay(80);assert.deepEqual(f.releases,[true]);assert.equal(f.calls.length,0);});
test('late identity query is destroyed',async()=>{const f=fixture();f.c.query=async()=>{await delay(60);return {command:'SELECT',rows:[identity]};};await assert.rejects(new CheckedPgWirePool(f.pool,{...expected,budgetMs:10}).checkout());await delay(70);assert.deepEqual(f.releases,[true]);});
test('query failure is sanitized; handle is discarded',async()=>{const f=fixture(),h=await new CheckedPgWirePool(f.pool,expected).checkout();f.c.query=async()=>{throw Error('TEST_ONLY private error');};await assert.rejects(h.execute({text:'SELECT 1',values:[]}),{message:'PG_WIRE_UNAVAILABLE'});assert.deepEqual(f.releases,[true]);});
test('multi-result cannot be accepted as one ACK',async()=>{const f=fixture(),h=await new CheckedPgWirePool(f.pool,expected).checkout();f.c.query=async()=>[{command:'SELECT',rows:[]}];await assert.rejects(h.execute({text:'SELECT 1',values:[]}));assert.deepEqual(f.releases,[true]);});
test('concurrent query invalidates both results',async()=>{const f=fixture(),h=await new CheckedPgWirePool(f.pool,expected).checkout();let started=0;f.c.query=async()=>{started++;await delay(30);return {command:'SELECT',rows:[]};};const a=h.execute({text:'SELECT 1',values:[]});const b=h.execute({text:'SELECT 2',values:[]});const r=await Promise.allSettled([a,b]);assert.ok(r.every(x=>x.status==='rejected'));assert.equal(started,0);assert.deepEqual(f.releases,[true]);});
test('client error while reserved destroys handle',async()=>{const f=fixture(),h=await new CheckedPgWirePool(f.pool,expected).checkout();f.c.emit('error',Error('TEST_ONLY'));await assert.rejects(h.execute({text:'SELECT 1',values:[]}));assert.deepEqual(f.releases,[true]);});
test('query deadline discards handle, not remote outcome',async()=>{const f=fixture(),h=await new CheckedPgWirePool(f.pool,{...expected,budgetMs:20}).checkout();f.c.query=async()=>{await delay(70);return {command:'COMMIT',rows:[]};};await assert.rejects(h.execute({text:'COMMIT',values:[]}));await delay(80);assert.deepEqual(f.releases,[true]);});
test('preserve PostgreSQL ROLLBACK command rather than relabel COMMIT',async()=>{const f=fixture(),h=await new CheckedPgWirePool(f.pool,expected).checkout();f.c.query=async()=>({command:'ROLLBACK',rows:[]});assert.equal((await h.execute({text:'COMMIT',values:[]})).command,'ROLLBACK');h.release();});
