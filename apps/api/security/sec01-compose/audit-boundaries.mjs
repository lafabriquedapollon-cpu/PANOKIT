import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';

// Historical SEC-01 review and current cumulative LAB checkpoint are independent.
// Advance the cumulative checkpoint only after explicit review of the new tree.
// Never derive a baseline from HEAD, branch names, environment or caller input.
const originalBase='81b9952444723caa80125b10c3fca0938391e167';
const historical='acbf17e515f3d31f6f12175f02165a145d058b3c';
const cumulative='5811f2665774477513da8fd37fa95e84ccf1fc5b';
const self='apps/api/security/sec01-compose/audit-boundaries.mjs';
const git=(...args)=>execFileSync('git',args,{maxBuffer:32*1024*1024});
const paths=(...args)=>git(...args).toString('utf8').split('\0').filter(Boolean);
const diff=(...args)=>paths('diff','--no-renames','--name-only','-z',...args,'--');
const secret=/https:\/\/[a-z0-9]{20}\.supabase\.co|app\.notion\.com\/p\/|drive\.google\.com\/file\/|file_[a-f0-9]{32}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|sb_secret_[A-Za-z0-9_-]{20,}|AKIA[A-Z0-9]{16}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/;
const scan=(content,p)=>assert(!secret.test(content.toString('utf8')),'SECRET_SHAPE '+p);
assert.equal(git('rev-parse','--is-shallow-repository').toString().trim(),'false','FULL_HISTORY_REQUIRED');
for(const [a,b] of [[originalBase,historical],[historical,cumulative],[cumulative,'HEAD']])git('merge-base','--is-ancestor',a,b);
const historicalPaths=diff(originalBase,historical);
assert.equal(historicalPaths.length,34,'HISTORICAL_SCOPE_CHANGED');
for(const p of historicalPaths){
 assert(p.startsWith('apps/api/security/sec01-compose/')||/^apps\/api\/src\/j04\/sec01-(compose-ports|runtime|resilience)\.ts$/.test(p)||/^\.github\/workflows\/sec01-compose-[ab]\.yml$/.test(p),'UNEXPECTED_HISTORICAL_CHANGE '+p);
 scan(git('show',historical+':'+p),p);
}
const protectedPaths=[...new Set([...historicalPaths.filter(p=>p!==self),'apps/api/src/app.module.ts','apps/api/src/main.ts','vercel.json','apps/api/vercel.json','apps/web/vercel.json'])];
for(const p of protectedPaths){
 assert(fs.lstatSync(p).isFile(),'NOT_REGULAR_FILE '+p);
 const expected=git('show',historical+':'+p);
 assert(expected.equals(fs.readFileSync(p)),'PROTECTED_WORKTREE_CHANGED '+p);
 assert(expected.equals(git('show',':'+p)),'PROTECTED_INDEX_CHANGED '+p);
 assert(expected.equals(git('show','HEAD:'+p)),'PROTECTED_HEAD_CHANGED '+p);
}
// Reviewed J12 CI transition; exact workflow bytes, no generic workflow exception.
const workflowPins=new Map([[".github/workflows/j10-d1a-security-lab.yml","e30e798e1dfe2a632c1619ce338334a741d47d63c738d032b70d6b6bceb5ba92"],[".github/workflows/j11-d1b-outbox-lab.yml","5f1d4fc1935707c4012859b001b02a29d98453a603a66cc66d2e6c62d33cf575"]]);
const changed=[...new Set([...diff(cumulative,'HEAD'),...diff(cumulative),...diff('--cached',cumulative),...paths('ls-files','--others','--exclude-standard','-z')])];
for(const p of changed){
 assert(p===self||workflowPins.has(p),'UNREVIEWED_CUMULATIVE_CHANGE '+p);
 assert(fs.lstatSync(p).isFile(),'NOT_REGULAR_FILE '+p);
 scan(fs.readFileSync(p),p);
 scan(git('show',':'+p),p);
 scan(git('show','HEAD:'+p),p);
}
for(const [p,sha] of workflowPins){
 assert(fs.lstatSync(p).isFile(),'NOT_REGULAR_FILE '+p);
 const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
 assert.equal(digest(fs.readFileSync(p)),sha,'WORKFLOW_HASH_MISMATCH '+p);
 assert.equal(digest(git('show','HEAD:'+p)),sha,'WORKFLOW_HEAD_MISMATCH '+p);
 assert.equal(digest(git('show',':'+p)),sha,'WORKFLOW_INDEX_MISMATCH '+p);
}
// A1 dependency remediation is pinned to the exact previously tested bytes.
for(const [p,sha] of [['package.json','e29fb3701ac6f7d6df85555d291d20e61a3582e13fbf448a8e54fb5e73fdaa6a'],['pnpm-lock.yaml','12957276e9a91717fe727db585bd704f8dce03a5b2c36d29a47979c1f2abb5c6']]){
 assert(fs.lstatSync(p).isFile(),'NOT_REGULAR_FILE '+p);
 for(const bytes of [fs.readFileSync(p),git('show',':'+p),git('show','HEAD:'+p)])assert.equal(createHash('sha256').update(bytes).digest('hex'),sha,'A1_HASH_MISMATCH '+p);
}
const app=fs.readFileSync('apps/api/src/app.module.ts','utf8');
assert(!/Sec01|sec01|BetterAuth|betterAuth/.test(app),'LIVE_AUTH_MODULE');
for(const p of ['vercel.json','apps/api/vercel.json','apps/web/vercel.json'])assert.equal(JSON.parse(fs.readFileSync(p)).git.deploymentEnabled,false,'AUTO_DEPLOY '+p);
const context=fs.readFileSync('apps/api/security/sec01-compose/context-binding.sql','utf8');
assert(context.includes('REVOKE EXECUTE ON FUNCTION sec01_admin.write_bound_pricing')&&context.includes('REVOKE EXECUTE ON FUNCTION sec01_admin.revoke_own_session'),'LEGACY_GRANTS');
const resilience=fs.readFileSync('apps/api/security/sec01-compose/runtime-resilience.sql','utf8');
assert(resilience.includes('REVOKE EXECUTE ON FUNCTION sec01_admin.reserve_login')&&resilience.includes('SECURITY DEFINER SET search_path='),'RESILIENCE_GRANTS');
console.log('STATIC_BOUNDARIES PASS '+JSON.stringify({historicalPaths:historicalPaths.length,protectedPaths:protectedPaths.length,cumulativeChangedPaths:changed.length,scope:'historical allowlist, known secret patterns, exact protected bytes across HEAD/index/worktree, reviewed cumulative checkpoint and A1 lock pins, inactive LIVE module, auto-deploy disabled, legacy grants revoked; not exhaustive secret/license or independent human audit'}));
