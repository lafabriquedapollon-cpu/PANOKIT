// Disposable child for actual SIGKILL-after-claim proof. Credentials only via IPC.
import pg from 'pg';
import {createWorkerLab} from './notification-worker-lab.mjs';
process.once('message',async m=>{
 try{
  if(!process.send||typeof m?.password!=='string'||!/^[a-f0-9]{64}$/.test(m.password))throw Error('fixture only');
  const worker=createWorkerLab(async()=>{const c=new pg.Client({host:'127.0.0.1',port:55450,database:'panokit_j03_industrial_lab',user:'j11_worker',password:m.password,connectionTimeoutMillis:3000,statement_timeout:5000});await c.connect();return {query:(q,a)=>c.query(q,a),close:()=>c.end()};});
  const claim=await worker.claim();process.send(claim); // committed claim, then parent kills this process
 }catch{process.exit(1);}
});
