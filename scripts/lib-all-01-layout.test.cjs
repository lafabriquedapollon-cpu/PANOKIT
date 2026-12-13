// Run against tsc-compiled Studio source, not a parallel implementation.
// Usage: node --test scripts/lib-all-01-layout.test.cjs (LIB_COMPILED_DIR env required).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const root=process.env.LIB_COMPILED_DIR;
if(!root)throw new Error('LIB_COMPILED_DIR is required');
const {LIBERAL_MODELS,LIBERAL_PROFESSIONS,isLiberalModel,liberalDefinition,liberalModelsFor}=require(path.join(root,'studio-liberal-models.js'));
const {liberalFace,liberalFields,liberalNeedsAdaptation,liberalActivityMissing}=require(path.join(root,'studio-liberal-layout.js'));
const blank={fr:'',ar:'',logo:null,symbol:true,activityFr:'',activityAr:'',detail:'',detail2:'',phone:'',email:'',website:''};
const walk=nodes=>nodes.flatMap(n=>[n,...walk(n.children||[])]);
const text=nodes=>walk(nodes).filter(n=>n.tag==='text').map(n=>n.text||'').join(' ');
const sampleLogo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jMZsAAAAASUVORK5CYII=';
test('registry: exactly eight categories, four distinct models each',()=>{assert.equal(LIBERAL_MODELS.length,32);assert.equal(new Set(LIBERAL_MODELS.map(m=>m.id)).size,32);assert.equal(LIBERAL_PROFESSIONS.length,8);for(const p of LIBERAL_PROFESSIONS)assert.equal(liberalModelsFor(p.id).length,4);assert.equal(isLiberalModel('MED-A-v1'),false);assert.equal(isLiberalModel(null),false);});
for(const m of LIBERAL_MODELS){
 test(m.id+' default master: deterministic, source hash, exact text and nodes',()=>{const face=liberalFace(m.id,blank,'fr');assert.equal(face.adapt,false);assert.deepEqual(face,liberalFace(m.id,blank,'fr'));assert.match(m.sourceSha256,/^[0-9a-f]{64}$/);const canon=ns=>ns.map(n=>({tag:n.tag,props:n.props,...(n.text!==undefined?{text:n.text}:{}),...(n.children?.length?{children:canon(n.children)}:{})}));assert.deepEqual(canon(face.nodes),canon(m.nodes));assert.equal(liberalDefinition(m.id).id,m.id);});
 for(const lang of ['fr','ar'])for(const mode of ['FR','AR','BI'])test(m.id+' identity '+lang+'/'+mode,()=>{const data={...blank,fr:mode==='AR'?'':'EXEMPLE ALPHA',ar:mode==='FR'?'':'اسم تجريبي',activityFr:'ACTIVITE TEST',activityAr:'نشاط تجريبي'};const f=liberalFace(m.id,data,lang),t=text(f.nodes);assert.equal(f.adapt,false);if(data.fr)assert.ok(t.includes(data.fr),t);if(data.ar)assert.ok(t.includes(data.ar),t);assert.ok(!t.includes('VOTRE NOM'),t);for(const n of walk(f.nodes))if(n.tag==='text')assert.ok(Number(n.props.fontSize)>0);});
 test(m.id+' long name and controls fail to adaptation',()=>{for(const value of ['A'.repeat(33),'EXEMPLE\u202e']){const data={...blank,fr:value};assert.equal(liberalNeedsAdaptation(data),true);const f=liberalFace(m.id,data,'fr');assert.equal(f.adapt,true);assert.ok(!text(f.nodes).includes(value));assert.ok(text(f.nodes).includes('Nom à adapter'));}});
 test(m.id+' imported raster only, no external logo URL',()=>{const good=liberalFace(m.id,{...blank,fr:'EXEMPLE',logo:sampleLogo},'fr');assert.equal(walk(good.nodes).filter(n=>n.tag==='image').length,1);assert.equal(walk(good.nodes).find(n=>n.tag==='image').props.href,sampleLogo);for(const logo of ['https://example.invalid/a.png','data:image/svg+xml;base64,PHN2Zz4=','javascript:alert(1)'])assert.equal(walk(liberalFace(m.id,{...blank,fr:'EXEMPLE',logo},'fr').nodes).filter(n=>n.tag==='image').length,0);});
 test(m.id+' conditional activity and option fields',()=>{assert.equal(liberalActivityMissing(m.id,blank),m.profession==='AUT');assert.equal(liberalActivityMissing(m.id,{...blank,activityAr:'نشاط'}),false);if(m.profession==='AUT')assert.ok(liberalFields(m.id).includes('activity'));const f=liberalFace(m.id,{...blank,fr:'EXEMPLE',activityFr:'ACTIVITE TEST',detail:'DETAIL TEST',phone:'0600000000',email:'test@example.invalid',website:'example.invalid'},'fr');assert.equal(f.adapt,false);assert.equal(liberalNeedsAdaptation({...blank,detail:'A'.repeat(81)}),true);});
}

test('browser R1 regression: bilingual baseline separation in eleven models',()=>{
 const ids=['AVO-03','AVO-04','NOT-03','NOT-04','ARC-03','ARC-04','EXP-02','EXP-04','CON-02','AUT-03','AUT-04'];
 for(const id of ids){
  const m='LIB-'+id,source=liberalDefinition(m).nodes.find(n=>n.slot?.kind==='name'&&n.slot.language==='both');
  const data={...blank,fr:'AMINE TEST',ar:'أمين اختبار',activityFr:'ACTIVITE TEST',activityAr:'نشاط تجريبي'};
  for(const lang of ['fr','ar']){
   const lines=walk(liberalFace(m,data,lang).nodes).filter(n=>n.props['data-studio-name']==='line');
   assert.equal(lines.length,2,m);
   assert.ok(Number(lines[1].props.y)-Number(lines[0].props.y)>Number(source.props.fontSize)*.59+5,m);
  }
 }
});

test('R3: short bilingual PHA-01 identity uses the two columns, not an adaptation warning',()=>{
 const f=liberalFace('LIB-PHA-01',{...blank,fr:'AMINE TEST',ar:'أمين اختبار'},'fr');
 assert.equal(f.adapt,false);
 const names=walk(f.nodes).filter(n=>n.props['data-studio-name']==='line');
 assert.equal(names.length,2);
 assert.deepEqual(names.map(n=>Number(n.props.x)).sort((a,b)=>a-b),[264,933]);
 assert.ok(names.every(n=>Number(n.props.fontSize)>=30));
});
test('R3: personalized low-contrast palettes meet 4.5:1 for the identified single-zone text',()=>{
 const cases=['LIB-PHA-02','LIB-PHA-03','LIB-KIN-02','LIB-KIN-03','LIB-AVO-02','LIB-NOT-02','LIB-EXP-02','LIB-CON-01','LIB-CON-02','LIB-AUT-01'];
 const luminance=h=>{let s=h.slice(1);if(s.length===3)s=[...s].map(c=>c+c).join('');return [0,2,4].map(i=>parseInt(s.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);};
 for(const model of cases){
  const f=liberalFace(model,{...blank,fr:'AMINE TEST',ar:'أمين اختبار',activityFr:'ACTIVITE TEST',activityAr:'نشاط تجريبي'},'fr');
  const bg=luminance(f.nodes[0].props.fill);
  const nodes=walk(f.nodes).filter(n=>n.props['data-studio-name']==='line'||n.props['data-studio-secondary']==='title');
  for(const n of nodes){const fg=luminance(n.props.fill);assert.ok((Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05)>=4.5,model+' '+n.text);}
 }
});

test('R4: identity hierarchy in personalized proofs uses the reserved zones and visible short names',()=>{
 const models=['KIN-03','AVO-01','AVO-02','AVO-03','AVO-04','NOT-02','NOT-04','ARC-01','ARC-02','ARC-03','EXP-01','EXP-02','EXP-03','EXP-04','CON-01','CON-02','AUT-03'];
 for(const id of models){
  const model='LIB-'+id;
  const f=liberalFace(model,{...blank,fr:'AMINE TEST',ar:'أمين اختبار',activityFr:'ACTIVITE TEST',activityAr:'نشاط تجريبي'},'fr');
  const names=walk(f.nodes).filter(n=>n.props['data-studio-name']==='line');
  assert.equal(names.length,2,model);
  assert.ok(names.every(n=>Number(n.props.fontSize)>=30),model);
  assert.ok(Number(names[1].props.y)-Number(names[0].props.y)>=55,model);
  assert.equal(f.adapt,false,model);
 }
});
test('R4: empty decorative logo frame uses a single initial only when enabled, never an uploaded logo claim',()=>{
 for(const id of ['KIN-03','AVO-04','NOT-04','CON-01','CON-02','AUT-01','AUT-03']){
  const data={...blank,fr:'AMINE TEST',ar:'أمين اختبار'};
  const on=walk(liberalFace('LIB-'+id,data,'fr').nodes);
  const off=walk(liberalFace('LIB-'+id,{...data,symbol:false},'fr').nodes);
  assert.ok(on.some(n=>n.tag==='text'&&n.text==='A'&&!n.props['data-studio-name']),id);
  assert.ok(!off.some(n=>n.tag==='text'&&n.text==='A'&&!n.props['data-studio-name']),id);
  assert.ok(!on.some(n=>n.tag==='image'),id);
 }
});

test('R6 KIN-04: Arabic professional title has its own vertical zone above the name',()=>{
 const f=liberalFace('LIB-KIN-04',{...blank,fr:'AMINE TEST',ar:'أمين اختبار'},'ar');
 const name=walk(f.nodes).find(n=>n.props['data-studio-name']==='line'&&n.props.xmlLang==='ar');
 const title=walk(f.nodes).find(n=>n.props['data-studio-secondary']==='title'&&n.props.xmlLang==='ar');
 assert.ok(name&&title);
 assert.ok(Number(name.props.y)-Number(title.props.y)>=80);
 assert.equal(f.adapt,false);
});

test('R7: pharmacy Arabic identity and designation are separate, without shrinking the name into the role',()=>{
 for(const model of ['LIB-PHA-02','LIB-PHA-04']){
  const nodes=walk(liberalFace(model,{...blank,fr:'AMINE TEST',ar:'أمين اختبار'},'ar').nodes);
  const name=nodes.find(n=>n.props['data-studio-name']==='line'&&n.props.xmlLang==='ar');
  assert.equal(name.text,'أمين اختبار',model);
  assert.ok(Number(name.props.fontSize)>=45,model);
  assert.ok(nodes.some(n=>n.props['data-studio-secondary']==='title'&&n.text==='صيدلية'),model);
 }
});
test('R7: EXP-03 decorative rule is below the two names, not behind the Arabic baseline',()=>{
 const f=liberalFace('LIB-EXP-03',{...blank,fr:'AMINE TEST',ar:'أمين اختبار'},'ar');
 const rule=walk(f.nodes).find(n=>n.tag==='path'&&n.props.stroke==='#A0ADB2');
 assert.equal(rule.props.d,'M404 225 V236 H819 V225');
 assert.ok(walk(f.nodes).filter(n=>n.props['data-studio-name']==='line').every(n=>Number(n.props.y)<=205));
});
test('R7: NOT-04 keeps both full identities and a separate notarial designation',()=>{
 const f=liberalFace('LIB-NOT-04',{...blank,fr:'AMINE TEST',ar:'أمين اختبار'},'fr');
 const ns=walk(f.nodes);
 assert.deepEqual(ns.filter(n=>n.props['data-studio-name']==='line').map(n=>n.text),['AMINE TEST','أمين اختبار']);
 assert.ok(ns.some(n=>n.props['data-studio-secondary']==='title'&&n.text==='OFFICE NOTARIAL'));
 assert.equal(f.adapt,false);
});

test('R8: NOT-01 gives each identity its full own line and keeps the notarial title',()=>{
 for(const lang of ['fr','ar']){
  const f=liberalFace('LIB-NOT-01',{...blank,fr:'AMINE TEST',ar:'أمين اختبار'},lang);
  const ns=walk(f.nodes);
  assert.deepEqual(ns.filter(n=>n.props['data-studio-name']==='line').map(n=>n.text),['AMINE TEST','أمين اختبار']);
  assert.ok(ns.some(n=>n.props['data-studio-secondary']==='title'&&n.text===(lang==='fr'?'NOTAIRE':'موثق')));
  assert.equal(f.adapt,false);
 }
});
test('R8: EXP-03 enlarges names only when side fields do not need their reserved zones',()=>{
 const data={...blank,fr:'AMINE TEST',ar:'أمين اختبار'};
 const names=f=>walk(f.nodes).filter(n=>n.props['data-studio-name']==='line');
 const open=names(liberalFace('LIB-EXP-03',data,'fr'));
 const occupied=names(liberalFace('LIB-EXP-03',{...data,phone:'0600000000',detail:'MENTION TEST'},'fr'));
 assert.ok(Number(open[0].props.fontSize)>Number(occupied[0].props.fontSize));
 assert.ok(Number(open[1].props.fontSize)>Number(occupied[1].props.fontSize));
});

test('R9: AUT-03/04 activity preserves every character when using a vacant two-line zone',()=>{
 for(const model of ['LIB-AUT-03','LIB-AUT-04'])for(const lang of ['fr','ar']){
  const data={...blank,fr:'AMINE TEST',ar:'أمين اختبار',activityFr:'ACTIVITE TEST',activityAr:'نشاط تجريبي'};
  const value=lang==='fr'?data.activityFr:data.activityAr;
  const activities=f=>walk(f.nodes).filter(n=>n.props['data-studio-secondary']==='activity');
  const open=activities(liberalFace(model,data,lang));
  const occupied=activities(liberalFace(model,{...data,detail:'MENTION TEST'},lang));
  assert.equal(open.map(n=>n.text).join(''),value);
  assert.equal(occupied.length,1);
  assert.equal(occupied[0].text,value);
  assert.ok(open.length>=1&&open.length<=2,model);
  if(lang==='fr')assert.equal(open.length,2,model);
 }
});


test('R11: medium identities use their reserved zones without changing the source or dropping text',()=>{
 const ids=['PHA-01','PHA-02','PHA-03','PHA-04','KIN-01','KIN-02','AVO-04','ARC-01','ARC-02','ARC-03','EXP-02','EXP-03','EXP-04','CON-02','AUT-01','AUT-02','AUT-03'];
 const data={...blank,fr:'EXEMPLE ALPHA TEST',ar:'اسم تجريبي للاختبار',activityFr:'ACTIVITE TEST',activityAr:'نشاط تجريبي',detail:'MENTION TEST',detail2:'DETAIL BIS',phone:'0600000000',website:'example.invalid'};
 for(const id of ids)for(const lang of ['fr','ar'])for(const logo of [null,sampleLogo]){
  const f=liberalFace('LIB-'+id,{...data,logo},lang),ns=walk(f.nodes).filter(n=>n.props['data-studio-name']==='line');
  assert.ok(ns.some(n=>n.text.includes(data.fr)),id);assert.ok(ns.some(n=>n.text.includes(data.ar)),id);assert.equal(f.adapt,false,id);
  assert.ok(ns.every(n=>Number(n.props.fontSize)>0),id);
 }
});
test('R11: KIN-03 separates title from contact and CON-01 reserves the imported logo area',()=>{
 const data={...blank,fr:'EXEMPLE ALPHA TEST',ar:'اسم تجريبي للاختبار',phone:'0600000000',logo:sampleLogo};
 const kin=walk(liberalFace('LIB-KIN-03',data,'fr').nodes);
 const title=kin.find(n=>n.props['data-studio-secondary']==='title'),phone=kin.find(n=>n.props['data-studio-secondary']==='phone');
 assert.ok(Number(phone.props.y)-Number(title.props.y)>=45);
 const con=walk(liberalFace('LIB-CON-01',data,'fr').nodes);const logo=con.find(n=>n.tag==='image');
 assert.ok(con.filter(n=>n.props['data-studio-name']==='line').every(n=>Number(n.props.x)-320>=Number(logo.props.x)+Number(logo.props.width)+16));
});


test('R12: PHA-01 fallback logo compensates the French medium name for the scaled identity column',()=>{
 const data={...blank,fr:'EXEMPLE ALPHA TEST',ar:'اسم تجريبي للاختبار'};
 const name=(f,lang)=>walk(f.nodes).find(n=>n.props['data-studio-name']==='line'&&n.props.xmlLang===lang);
 for(const lang of ['fr','ar']){
  const plain=liberalFace('LIB-PHA-01',data,lang),withLogo=liberalFace('LIB-PHA-01',{...data,logo:sampleLogo},lang);
  assert.equal(withLogo.fallbackLogo,true);assert.equal(withLogo.adapt,false);
  assert.equal(name(withLogo,'fr').text,data.fr);assert.equal(name(withLogo,'ar').text,data.ar);
  assert.ok(Number(name(withLogo,'fr').props.fontSize)>Number(name(plain,'fr').props.fontSize));
  assert.equal(name(withLogo,'ar').props.fontSize,name(plain,'ar').props.fontSize);
 }
});


test('R14: ARC-01/02 and EXP-02 reserve an inward identity column without dropping or shrinking the medium bilingual names',()=>{
 const data={...blank,fr:'EXEMPLE ALPHA TEST',ar:'اسم تجريبي للاختبار'};
 for(const [model,x] of [['LIB-ARC-01',285],['LIB-ARC-02',295],['LIB-EXP-02',300]])for(const lang of ['fr','ar'])for(const logo of [null,sampleLogo])for(const identity of [data,{...data,ar:''},{...data,fr:''}]){
  const face=liberalFace(model,{...identity,logo},lang),names=walk(face.nodes).filter(n=>n.props['data-studio-name']==='line');
  assert.equal(face.adapt,false,model);assert.equal(names.length,Number(!!identity.fr)+Number(!!identity.ar),model);
  assert.ok(names.every(n=>Number(n.props.x)===x&&n.props.textAnchor==='middle'&&Number(n.props.fontSize)>=35),model);
  if(identity.fr)assert.ok(names.some(n=>n.text===identity.fr),model);
  if(identity.ar)assert.ok(names.some(n=>n.text===identity.ar),model);
 }
});

test('FONT-03: Latin ARC personalization only, masters/Arabic/EXP-02 unchanged',()=>{
 for(const [model,family,nameWeight,titleWeight] of [['LIB-ARC-01','PANOKIT Raleway',300,300],['LIB-ARC-02','PANOKIT Heebo',700,400]]){
  for(const logo of [null,sampleLogo])for(const lang of ['fr','ar']){
   const f=liberalFace(model,{...blank,fr:'EXEMPLE ALPHA',ar:'اسم تجريبي',logo},lang);
   const ns=walk(f.nodes).filter(n=>n.tag==='text');
   const latin=ns.filter(n=>n.props.xmlLang==='fr'&&(n.props['data-studio-name']==='line'||n.props['data-studio-secondary']==='title'));
   assert.ok(latin.some(n=>n.props['data-studio-name']==='line'));
   for(const n of latin){assert.equal(n.props['data-studio-font'],family);assert.equal(Number(n.props.fontWeight),n.props['data-studio-name']==='line'?nameWeight:titleWeight);assert.ok(n.props.fontFamily.includes(family));}
   for(const n of ns.filter(n=>n.props.xmlLang==='ar')){assert.ok(n.props.fontFamily.includes('Noto Sans Arabic'));assert.equal(n.props.direction,'rtl');assert.equal(n.props['data-studio-font'],undefined);}
  }
  assert.ok(walk(liberalFace(model,blank,'fr').nodes).every(n=>!n.props['data-studio-font']));
 }
 assert.ok(walk(liberalFace('LIB-EXP-02',{...blank,fr:'EXEMPLE ALPHA'},'fr').nodes).every(n=>!n.props['data-studio-font']));
});

test('FONT-03 R16: ARC-02 Latin title baselines reserve extra Heebo leading without changing Arabic or master',()=>{
 const titles=f=>walk(f.nodes).filter(n=>n.props['data-studio-secondary']==='title');
 for(const logo of [null,sampleLogo]){
  for(const identity of [{fr:'AMINE TEST',ar:''},{fr:'EXEMPLE ALPHA TEST',ar:'اسم تجريبي للاختبار'}]){
   const fr=titles(liberalFace('LIB-ARC-02',{...blank,...identity,logo},'fr'));
   assert.deepEqual(fr.map(n=>Number(n.props.y)),[133,242]);
   assert.deepEqual(fr.map(n=>n.text),['atelier','architecture']);
   assert.ok(fr.every(n=>n.props['data-studio-font']==='PANOKIT Heebo'&&Number(n.props.fontWeight)===400));
  }
  const ar=titles(liberalFace('LIB-ARC-02',{...blank,fr:'AMINE TEST',ar:'اسم تجريبي',logo},'ar'));
  assert.deepEqual(ar.map(n=>Number(n.props.y)),[145,230]);
  assert.ok(ar.every(n=>n.props.direction==='rtl'&&!n.props['data-studio-font']));
 }
 const master=liberalFace('LIB-ARC-02',blank,'fr');
 assert.deepEqual(master.nodes.filter(n=>n.tag==='text').slice(1).map(n=>Number(n.props.y)),[145,230]);
});

test('FONT-05 R17: only short monolingual Latin ARC identities expand, without replacing text or altering titles',()=>{
 const name=f=>walk(f.nodes).find(n=>n.props['data-studio-name']==='line'&&n.props.xmlLang==='fr');
 const titles=f=>walk(f.nodes).filter(n=>n.props['data-studio-secondary']==='title');
 for(const [model,x,cap] of [['LIB-ARC-01',285,62],['LIB-ARC-02',295,56]])for(const lang of ['fr','ar']){
  const baseline=liberalFace(model,{...blank,fr:'AMINE'},lang);
  for(const fr of ['A','AM','NKA','WWWW','Été','ÆØ','gypq']){
   const face=liberalFace(model,{...blank,fr},lang),n=name(face);
   assert.equal(n.text,fr);assert.equal(n.props.x,x);assert.equal(n.props.y,232);
   assert.ok(Number(n.props.fontSize)>cap&&Number(n.props.fontSize)<=165,fr);
   assert.deepEqual(titles(face),titles(baseline));assert.equal(face.adapt,false);
  }
  for(const data of [{fr:'AMINE'},{fr:'AM',ar:'اسم'},{fr:'AM',logo:sampleLogo},{fr:'A2'},{fr:'A B'},{fr:'АБ'}]){
   const n=name(liberalFace(model,{...blank,...data},lang));
   assert.equal(n.text,data.fr);assert.ok(Number(n.props.fontSize)<=cap);
  }
  assert.ok(walk(liberalFace(model,{...blank,ar:'اسم'},lang).nodes).filter(n=>n.props['data-studio-name']==='line').every(n=>Number(n.props.fontSize)<=cap));
 }
});
