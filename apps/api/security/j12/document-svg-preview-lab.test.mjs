import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {rebuildSvg,previewSvg} from './document-svg-preview-lab.mjs';
const require=createRequire(import.meta.url);
const sharp=require(process.env.LAB_SHARP_PATH);
assert.equal(sharp.versions.sharp,'0.35.5');
sharp.cache(false);sharp.concurrency(1);
const svg=(body,attrs='')=>Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="12" '+attrs+'>'+body+'</svg>');
const rect='<rect x="0" y="0" width="16" height="12" fill="#ff0000"/>';
const render=async(s,w,h)=>{const {data,info}=await sharp(Buffer.from(s),{limitInputPixels:1048576,failOn:'warning'}).ensureAlpha().raw().toBuffer({resolveWithObject:true});return {data,width:info.width,height:info.height,channels:info.channels}};
test('01 canonical rectangle and exact dimensions',()=>{const r=rebuildSvg(svg(rect));assert.equal(r.status,'canonical');assert.equal(r.width,16);assert.equal(r.height,12);assert.match(r.svg,/viewBox="0 0 16 12"/)});
test('02 nested group and bounded explicit path',()=>assert.equal(rebuildSvg(svg('<g fill="#010203"><path d="M 0 0 L 10 10 Z"/></g>')).status,'canonical'));
test('03 actual renderer yields canonical PNG and red pixel',async()=>{const r=await previewSvg(svg(rect),render);assert.equal(r.status,'preview_lab');assert.equal(r.manufacturable,false);const b=Buffer.from(r.pngBase64,'base64');const chunks=[];for(let i=8;i<b.length;){chunks.push(b.toString('ascii',i+4,i+8));i+=b.readUInt32BE(i)+12;}assert.deepEqual(chunks,['IHDR','IDAT','IEND']);const {data,info}=await sharp(b).raw().toBuffer({resolveWithObject:true});assert.equal(info.width,16);assert.equal(info.height,12);assert.deepEqual([...data.subarray(0,4)],[255,0,0,255]);});
test('04 circle ellipse line are supported',()=>assert.equal(rebuildSvg(svg('<circle cx="2" cy="2" r="1"/><ellipse cx="5" cy="5" rx="2" ry="1"/><line x1="0" y1="0" x2="3" y2="3" stroke="#000000"/>')).status,'canonical'));
const bad=[
 ['unknown element','<text>abc</text>'],['embedded content','<image/>'],['unknown attribute',rect.replace('/>',' title="x"/>')],['duplicate attribute',rect.replace('/>',' x="1"/>')],['entity marker',rect.replace('#ff0000','&invalid;')],['declaration','<!invalid>'+rect],['processing instruction','<?invalid?>'+rect],['non ASCII',rect+String.fromCharCode(233)],['unclosed group','<g>'+rect],['wrong closing','<g>'+rect+'</path>'],['non self closing shape',rect.replace('/>','></rect>')],['nested svg','<svg>'+rect+'</svg>'],['external-style value',rect.replace('#ff0000','invalid-color')],['oversized coordinate',rect.replace('x="0"','x="99999"')],['negative size',rect.replace('width="16"','width="-1"')],['invalid path','<path d="M 0 L 2 3"/>'],['too many elements',rect.repeat(65)],['too deep','<g>'.repeat(9)+rect+'</g>'.repeat(9)],['raw text',rect+'hello'],['empty','']];
for(const [label,body] of bad)test('deny '+label,async()=>{let called=false;const r=await previewSvg(svg(body),async()=>{called=true;throw Error('must not render')});assert.equal(r.status,'denied');assert.equal(called,false);});
test('oversize file denied',()=>assert.equal(rebuildSvg(Buffer.alloc(65537,32)).status,'denied'));
test('PDF stays denied',()=>assert.equal(rebuildSvg(Buffer.from('%PDF-1.7\n')).status,'denied'));
test('dimensions fail closed',()=>assert.equal(rebuildSvg(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1025" height="12">'+rect+'</svg>')).status,'denied'));
test('invalid renderer dimensions denied',async()=>assert.equal((await previewSvg(svg(rect),async()=>({width:1,height:1,channels:4,data:Buffer.alloc(4)}))).status,'denied'));
test('invalid renderer bytes denied',async()=>assert.equal((await previewSvg(svg(rect),async()=>({width:16,height:12,channels:4,data:Buffer.alloc(1)}))).status,'denied'));
test('renderer error denied',async()=>assert.equal((await previewSvg(svg(rect),async()=>{throw Error('synthetic failure')})).status,'denied'));
test('actual path and group conversion',async()=>{
 const r=await previewSvg(svg('<g fill="#00ff00"><path d="M 0 0 L 16 0 L 16 12 L 0 12 Z"/></g>'),render);
 assert.equal(r.status,'preview_lab');
 const {data}=await sharp(Buffer.from(r.pngBase64,'base64')).raw().toBuffer({resolveWithObject:true});
 assert.deepEqual([...data.subarray(0,4)],[0,255,0,255]);
});
test('transparent geometry produces alpha',async()=>{
 const r=await previewSvg(svg('<rect x="0" y="0" width="4" height="4" fill="#ff0000"/>'),render);
 assert.equal(r.status,'preview_lab');
 const {data}=await sharp(Buffer.from(r.pngBase64,'base64')).raw().toBuffer({resolveWithObject:true});
 assert.deepEqual([...data.subarray((16*11+15)*4,(16*11+15)*4+4)],[0,0,0,0]);
});
test('original snapshot bound to digest before renderer',async()=>{
 const {createHash}=await import('node:crypto');
 const source=svg(rect),digest=createHash('sha256').update(source).digest('hex');
 const result=await previewSvg(source,async(s,w,h)=>{source.fill(0);return render(s,w,h)});
 assert.equal(result.status,'preview_lab');
 assert.equal(result.sourceDigest,digest);
 assert.equal(result.sha256,createHash('sha256').update(Buffer.from(result.pngBase64,'base64')).digest('hex'));
});
test('renderer receives reconstruction not original serialization',async()=>{
 const source=svg('<rect width="16.0000" height="12" y="0" x="0" fill="#FF0000"/>');
 const result=await previewSvg(source,async(s,w,h)=>{assert.notEqual(s,source.toString());assert.match(s,/width="16" height="12" fill="#ff0000"/);return render(s,w,h)});
 assert.equal(result.status,'preview_lab');
});
test('non approved namespace denied',()=>assert.equal(rebuildSvg(Buffer.from(svg(rect).toString().replace('http://www.w3.org/2000/svg','urn:synthetic'))).status,'denied'));
test('style numeric bound enforced',()=>assert.equal(rebuildSvg(svg(rect.replace('/>',' opacity="1.1"/>'))).status,'denied'));
test('no source markup in result',async()=>{
 const r=await previewSvg(svg(rect),render);
 assert.deepEqual(Object.keys(r).sort(),['height','manufacturable','mime','pngBase64','sha256','sourceDigest','status','width']);
});
