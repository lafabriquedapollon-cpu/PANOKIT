const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const root=process.argv[2];if(!root)throw Error('Pass directory containing compiled studio-liberal-models.js and studio-liberal-layout.js');
const {LIBERAL_MODELS,LIBERAL_PROFESSIONS,isLiberalModel,liberalModelsFor}=require(path.resolve(root,'studio-liberal-models.js'));
const {liberalFace,liberalActivityMissing,liberalFields}=require(path.resolve(root,'studio-liberal-layout.js'));
let checks=0;function check(label,fn){try{fn();checks++;}catch(e){console.error(label);throw e;}}
const empty={fr:'',ar:'',symbol:true,logo:null,activityFr:'',activityAr:'',detail:'',detail2:'',phone:'',email:'',website:''};
const full={...empty,fr:'AMINE TEST',ar:'أمين اختبار',activityFr:'Conseil test',activityAr:'استشارة تجريبية',detail:'MENTION TEST',detail2:'MENTION BIS',phone:'0600000000',email:'test@example.invalid',website:'example.invalid'};
const logo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+WlCkAAAAASUVORK5CYII=';
const flat=(nodes)=>nodes.flatMap(n=>[n,...flat(n.children??[])]);
const texts=(f)=>flat(f.nodes).filter(n=>n.tag==='text').map(n=>n.text);
const ref=(n)=>({tag:n.tag,props:n.props,text:n.text,children:n.children?.map(ref)});
check('registry 32 models, eight professions, four each',()=>{assert.equal(LIBERAL_MODELS.length,32);assert.equal(new Set(LIBERAL_MODELS.map(m=>m.id)).size,32);assert.equal(new Set(LIBERAL_MODELS.map(m=>m.sourceSha256)).size,32);assert.equal(LIBERAL_PROFESSIONS.length,8);for(const p of LIBERAL_PROFESSIONS)assert.equal(liberalModelsFor(p.id).length,4);});
check('reject non-model IDs',()=>{for(const id of ['DENT-D01-v1','MED-A-v1','LIB-PHA-05','LIB-XXX-01',null,undefined,{}])assert.equal(isLiberalModel(id),false)});
const samples=[];
for(const m of LIBERAL_MODELS){
 const id=m.id;check(id+' source identity untouched',()=>{assert.deepEqual(liberalFace(id,empty,'fr').nodes,m.nodes.map(ref));assert.deepEqual(liberalFace(id,empty,'ar').nodes,m.nodes.map(ref))});
 for(const lang of ['fr','ar']){
  for(const variant of [{key:'both',data:full},{key:'fr',data:{...full,ar:''}},{key:'ar',data:{...full,fr:''}}]){
   const f=liberalFace(id,variant.data,lang);check(id+' '+lang+' '+variant.key+' names',()=>{const names=flat(f.nodes).filter(n=>n.props['data-studio-name']==='line').map(n=>n.text);if(variant.data.fr)assert(names.some(t=>t.includes(variant.data.fr)),JSON.stringify(names));if(variant.data.ar)assert(names.some(t=>t.includes(variant.data.ar)),JSON.stringify(names));assert(!texts(f).some(t=>/VOTRE NOM|NOM PRÉNOM|NOM & PRÉNOM|\bCONTACT\b|SITE WEB|\bE-MAIL\b|\bASSOCIÉS\b|\bLOGO\b/.test(t)),JSON.stringify(texts(f)));});
   if(lang==='fr')samples.push({id,variant:variant.key,nodes:f.nodes,adapt:f.adapt});
  }
  check(id+' '+lang+' overlong name must not be silently truncated',()=>{const f=liberalFace(id,{...empty,fr:'X'.repeat(33)},lang);assert(f.adapt);assert(!texts(f).some(t=>t.includes('XXXX')))});
  check(id+' '+lang+' controls rejected',()=>{const f=liberalFace(id,{...empty,fr:'TEST\u202eXXX'},lang);assert(f.adapt);assert(!texts(f).join().includes('\u202e'))});
 }
 check(id+' bounded long identities are kept in full',()=>{const fr='W'.repeat(32),ar='محمد'.repeat(8);const f=liberalFace(id,{...empty,fr,ar},'ar');const names=flat(f.nodes).filter(n=>n.props['data-studio-name']==='line').map(n=>n.text);assert(names.some(t=>t.includes(fr)));assert(names.some(t=>t.includes(ar)));samples.push({id,variant:'long-both',nodes:f.nodes,adapt:f.adapt});});
 check(id+' raster logo',()=>{const f=liberalFace(id,{...full,logo},'fr');const images=flat(f.nodes).filter(n=>n.tag==='image');assert.equal(images.length,1);assert.equal(images[0].props.href,logo);assert.equal(f.fallbackLogo,!m.mark);samples.push({id,variant:'logo',nodes:f.nodes,adapt:f.adapt});});
 check(id+' external and SVG URLs rejected',()=>{for(const src of ['https://example.invalid/image.png','data:image/svg+xml;base64,PHN2Zz4=','javascript:alert(1)'])assert(!flat(liberalFace(id,{...full,logo:src},'fr').nodes).some(n=>n.tag==='image'))});
 check(id+' no logo or emblem if disabled',()=>{const f=liberalFace(id,{...full,symbol:false},'fr');assert(!flat(f.nodes).some(n=>n.tag==='image'||n.text==='LOGO'))});
 check(id+' no unrequested claims',()=>{const f=liberalFace(id,{...empty,fr:'AMINE TEST'},'fr');assert(!texts(f).some(t=>/CONTACT|SITE WEB|E-MAIL|ASSOCIÉS|GESTION DE PROJET|AUDIT|FISCALITÉ/.test(t)),JSON.stringify(texts(f)))});
 check(id+' other profession required activity',()=>{assert.equal(liberalActivityMissing(id,empty),m.profession==='AUT');assert.equal(liberalActivityMissing(id,{...empty,activityFr:'Conseil'}),false);});
 check(id+' renderer primitives allowlist, no active external data',()=>{for(const n of flat(m.nodes)){assert(['rect','circle','path','g','text'].includes(n.tag));assert(!Object.keys(n.props).some(k=>/^on/i.test(k)||['href','style','dangerouslySetInnerHTML'].includes(k)));assert(!Object.values(n.props).some(v=>/https?:|javascript:|url\(/i.test(String(v))))}assert(liberalFields(id).every(k=>['detail','detail2','activity','phone','email','website'].includes(k)));});
 check(id+' literal untrusted text remains text, no dynamic attrs',()=>{const user='<test>&"';const f=liberalFace(id,{...empty,fr:user},'fr');assert(texts(f).some(t=>t.includes(user)));assert(!flat(f.nodes).some(n=>Object.values(n.props).includes(user)))});
}
if(process.argv[3])fs.writeFileSync(process.argv[3],JSON.stringify({samples,reference:LIBERAL_MODELS.map(m=>({id:m.id,sourceSha256:m.sourceSha256,nodes:liberalFace(m.id,empty,'fr').nodes})),checks}));
console.log(JSON.stringify({checks,models:LIBERAL_MODELS.length,sampleCount:samples.length,status:'PASS'}));
