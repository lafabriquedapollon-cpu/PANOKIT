import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readlinkSync} from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import dgram from 'node:dgram';
import {Resolver} from 'node:dns/promises';
const ip=(...a)=>execFileSync('ip',a,{encoding:'utf8'}).trim();
const sudo=(...a)=>execFileSync('sudo',['-n',...a],{stdio:'pipe'});
const listen=s=>new Promise((res,rej)=>{s.once('error',rej);s.listen(0,'127.0.0.1',()=>res(s.address().port));});
const stop=s=>new Promise(res=>s.close(()=>res()));
const tcp=port=>new Promise((res,rej)=>{const s=net.createConnection({host:'127.0.0.1',port});s.setTimeout(600,()=>s.destroy(Error('timeout')));s.once('data',d=>{s.destroy();res(d.toString());});s.once('error',rej);});
const get=port=>new Promise((res,rej)=>{const r=http.get({host:'127.0.0.1',port,path:'/',agent:false},x=>{x.resume();x.on('end',()=>res(x.statusCode));});r.setTimeout(600,()=>r.destroy(Error('timeout')));r.on('error',rej);});
const dns=port=>{const r=new Resolver({timeout:500,tries:1});r.setServers(['127.0.0.1:'+port]);return r.resolve4('fixture.invalid');};
export async function confineWorkerNetwork(){
 assert.equal(process.env.CI,'true');assert.equal(process.env.J11_WORKER_LAB,'YES');
 assert.ok(process.env.J11_HOST_NETNS);assert.notEqual(readlinkSync('/proc/self/ns/net'),process.env.J11_HOST_NETNS);
 assert.deepEqual(JSON.parse(ip('-j','link','show')).map(x=>x.ifname),['lo']);
 assert.equal(ip('route','show','default'),'');assert.equal(ip('-6','route','show','default'),'');
 const h=http.createServer((q,r)=>{r.end('LAB')});
 const s=net.createServer(c=>c.end('220 LAB fixture\r\n'));
 const d=dgram.createSocket('udp4');let hits={http:0,smtp:0,dns:0};
 h.on('request',()=>hits.http++);s.on('connection',()=>hits.smtp++);
 d.on('message',(q,peer)=>{hits.dns++;const header=Buffer.from(q.subarray(0,12));header.writeUInt16BE(0x8180,2);header.writeUInt16BE(1,6);header.writeUInt16BE(0,8);header.writeUInt16BE(0,10);
  // Resolver query uses one A question. Return a local-only synthetic A answer.
  let end=12;while(end<q.length&&q[end])end+=1+q[end];end+=5;
  const ans=Buffer.from('c00c000100010000000000047f000001','hex');d.send(Buffer.concat([header,q.subarray(12,end),ans]),peer.port,peer.address);
 });
 try{
  const hp=await listen(h),sp=await listen(s);await new Promise((res,rej)=>{d.once('error',rej);d.bind(0,'127.0.0.1',res);});const dp=d.address().port;
  assert.equal(await get(hp),200);assert.match(await tcp(sp),/^220 LAB/);assert.deepEqual(await dns(dp),['127.0.0.1']);
  const before={...hits};
  // Only this freshly created namespace is changed. No host firewall mutation.
  sudo('iptables','-A','OUTPUT','-o','lo','-p','tcp','-d','127.0.0.1','--dport','55450','-j','ACCEPT');
  sudo('iptables','-A','OUTPUT','-o','lo','-p','tcp','-s','127.0.0.1','--sport','55450','-m','conntrack','--ctstate','ESTABLISHED','-j','ACCEPT');
  sudo('iptables','-A','OUTPUT','-j','REJECT');sudo('ip6tables','-A','OUTPUT','-j','REJECT');
  // New connections to all local witnesses must fail; nothing leaves the namespace.
  await assert.rejects(()=>get(hp));await assert.rejects(()=>tcp(sp));await assert.rejects(()=>dns(dp));
  assert.deepEqual(hits,before);
  return {namespaceIsolated:true,onlyLoopback:true,defaultRoutes:0,positive:['HTTP','SMTP','DNS'],blocked:['HTTP','SMTP','DNS'],witnessHitsUnchanged:true,postgresOnlyRules:true,postgresPort:55450};
 }finally{d.close();await Promise.all([stop(h),stop(s)]);}
}
