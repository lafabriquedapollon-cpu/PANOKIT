import {copyFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const folder=dirname(fileURLToPath(import.meta.url));
const root=resolve(folder,'..');
const web=join(root,'apps','web');
const source=join(web,'src','lib','j03-admin');
const require=createRequire(join(web,'package.json'));
const tsc=require.resolve('typescript/bin/tsc');
const work=mkdtempSync(join(folder,'.ac01-test-'));
function run(args){
  const result=spawnSync(process.execPath,args,{cwd:web,stdio:'inherit'});
  if(result.error)throw result.error;
  if(result.status!==0)throw new Error('AC01 test command failed: '+String(result.status??result.signal));
}
try{
  mkdirSync(join(work,'tests'));
  copyFileSync(join(folder,'ac01-projection.test.cjs'),join(work,'tests','ac01.test.cjs'));
  copyFileSync(join(folder,'lot2-draft.test.cjs'),join(work,'tests','lot2-draft.test.cjs'));
  copyFileSync(join(folder,'lot2-save-command.test.cjs'),join(work,'tests','lot2-save-command.test.cjs'));
  copyFileSync(join(folder,'lot2-review-readback.test.cjs'),join(work,'tests','lot2-review-readback.test.cjs'));
  run([tsc,'--strict','--target','es2022','--module','commonjs','--moduleResolution','node','--rootDir',source,'--outDir',join(work,'build'),...['ac01-projection.ts','read-model.ts','field-presentation.ts','draft-contract.ts','review-contract.ts'].map(name=>join(source,name))]);
  run(['--test',join(work,'tests','ac01.test.cjs'),join(work,'tests','lot2-draft.test.cjs'),join(work,'tests','lot2-save-command.test.cjs'),join(work,'tests','lot2-review-readback.test.cjs')]);
}finally{
  rmSync(work,{recursive:true,force:true});
}
