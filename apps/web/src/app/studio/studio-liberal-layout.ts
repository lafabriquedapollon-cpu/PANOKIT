import {liberalDefinition,type LiberalModel,type VectorNode} from './studio-liberal-models';
import {dentalNeedsAdaptation,type DentalIdentity} from './studio-dental-models';
export type LiberalIdentity = DentalIdentity & {activityFr:string;activityAr:string;detail:string;detail2:string;phone:string;email:string;website:string};
export type LiberalField='detail'|'detail2'|'activity'|'phone'|'email'|'website';
export type RenderNode = Omit<VectorNode,'tag'|'children'> & {tag:VectorNode['tag']|'image';children?:RenderNode[]};
const invalid=/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;
const arabic=/\p{Script=Arabic}/u;
const safe=(s:string)=>!invalid.test(s)&&Array.from(s).length<=80?s.trim():'';
const safeLogo=(s:string|null)=>!!s&&s.length<=2_796_240&&/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(s);
export const liberalFields=(model:LiberalModel)=>Array.from(new Set(liberalDefinition(model).nodes.flatMap(n=>n.slot?.kind==='optional'?[n.slot.field]:[])));
export function liberalNeedsAdaptation(data:LiberalIdentity){return dentalNeedsAdaptation(data)||[data.activityFr,data.activityAr,data.detail,data.detail2,data.phone,data.email,data.website].some(v=>!!v.trim()&&!safe(v));}
export function liberalActivityMissing(model:LiberalModel,data:LiberalIdentity){return liberalDefinition(model).profession==='AUT'&&!safe(data.activityFr)&&!safe(data.activityAr);}
// Keep the source layout units, with conservative sizing for new glyph runs. Never shorten user names.
function fitted(value:string,max:number,width:number,spacing:number,name=false,polish=false){const units=Array.from(value).reduce((s,c)=>s+(/[MW@]/u.test(c)?1.18:/[ilI1 .-]/u.test(c)?.53:arabic.test(c)?(name?(polish?.65:.88):1.0):/[A-Za-z0-9]/u.test(c)?(name?(polish?.68:.80):.98):1.2),0);return Math.max(.5,Math.min(max,(width-Math.max(0,Array.from(value).length-1)*Math.max(0,spacing))/Math.max(1,units)));}
function textNode(node:VectorNode,value:string,width:number,y:number,max:number,language:'fr'|'ar',emphasis=false,polish=false):RenderNode{
  const p={...node.props};const isAr=language==='ar'||arabic.test(value);
  const spacing=isAr?0:polish?Math.min(1,Number(p.letterSpacing??0)):Number(p.letterSpacing??0);p.letterSpacing=spacing;
  if(isAr){if(p.textAnchor==='start')p.x=Number(p.x)+width;p.direction='rtl';p.xmlLang='ar';p.fontFamily="'Noto Sans Arabic', Arial, sans-serif";}
  else {p.direction='ltr';p.xmlLang='fr';p.fontFamily=String(p.fontFamily??'Arial')+', Arial, sans-serif';}
  p.unicodeBidi='plaintext';p.y=y;p.fontSize=fitted(value,max,width,spacing,node.slot?.kind==='name'||emphasis,polish);
  if(node.slot?.kind==='name')p['data-studio-name']='line';
  else if(node.slot?.kind==='title'||node.slot?.kind==='optional')p['data-studio-secondary']=node.slot.kind==='title'?'title':node.slot.field;
  return {tag:'text',props:p,text:value};
}
// Personalized proof only. The untouched V7R4 master is returned verbatim.
const proofBackground: Partial<Record<LiberalModel,string>>={
 'LIB-PHA-03':'#007D76','LIB-KIN-02':'#CC2931','LIB-AVO-02':'#465364','LIB-NOT-02':'#00795A',
};
const proofInk: Partial<Record<LiberalModel,Readonly<Record<number,string>>>>={
 'LIB-PHA-02':{5:'#9DDEFF'},'LIB-KIN-03':{4:'#166F73'},'LIB-AVO-02':{3:'#B9E8FF'},
 'LIB-EXP-02':{1:'#FFEA75'},'LIB-CON-01':{6:'#8C411E'},
 'LIB-CON-02':{4:'#A44424',6:'#A44424'},'LIB-AUT-01':{2:'#42731D',7:'#42731D'},
 'LIB-AUT-03':{9:'#102531',10:'#102531',11:'#102531'},
};
// Fixed safe identity zones, in 1200×360 master units; browser geometry remains the acceptance gate.
type IdentityZone=readonly [x:number,width:number,frBaseline:number,arBaseline:number,maxSize:number,weight:number];
const proofIdentityZone: Partial<Record<LiberalModel,IdentityZone>>={
 'LIB-KIN-03':[724,820,118,192,57,700],
 'LIB-AVO-01':[455,730,150,238,58,600],
 'LIB-AVO-02':[490,590,150,238,58,600],
 'LIB-AVO-03':[770,790,140,208,46,700],
 'LIB-AVO-04':[270,455,155,237,50,800],
 'LIB-NOT-02':[600,1100,112,202,58,800],
 'LIB-NOT-04':[510,760,150,235,52,700],
 // R14: preserve the text size and move the whole identity column inward.
 'LIB-ARC-01':[285,420,145,238,62,600],
 'LIB-ARC-02':[295,430,150,238,56,600],
 'LIB-ARC-03':[799,730,145,238,62,700],
 'LIB-EXP-01':[700,880,85,150,43,700],
 'LIB-EXP-02':[300,460,150,235,55,700],
 'LIB-EXP-03':[612,400,120,205,55,600],
 'LIB-EXP-04':[268,460,160,240,50,750],
 'LIB-CON-01':[731,720,125,205,54,700],
 'LIB-CON-02':[540,420,125,215,60,700],
 'LIB-AUT-03':[444,485,135,216,50,600],
};
// R11: measured medium identities need a less pessimistic glyph budget, only in the affected zones.
// Wide glyphs retain their conservative coefficients; short identities and master art stay unchanged.
const mediumIdentityPolish=new Set<LiberalModel>(['LIB-PHA-01','LIB-PHA-02','LIB-PHA-03','LIB-PHA-04','LIB-KIN-01','LIB-KIN-02','LIB-AVO-04','LIB-ARC-01','LIB-ARC-02','LIB-ARC-03','LIB-EXP-02','LIB-EXP-03','LIB-EXP-04','LIB-CON-02','LIB-AUT-01','LIB-AUT-02','LIB-AUT-03']);
const mediumNameWidth: Partial<Record<LiberalModel,number>>={'LIB-PHA-01':470,'LIB-ARC-01':480,'LIB-ARC-02':480,'LIB-EXP-02':500,'LIB-EXP-03':510};
const graphic=(n:VectorNode):RenderNode=>({tag:n.tag,props:n.props,text:n.text,children:n.children?.map(graphic)});
const img=(src:string,box:readonly number[]):RenderNode=>({tag:'image',props:{href:src,x:box[0],y:box[1],width:box[2],height:box[3],preserveAspectRatio:'xMidYMid meet','data-studio-logo':'true'}});
export function liberalFace(model:LiberalModel,data:LiberalIdentity,lang:'fr'|'ar'):{nodes:RenderNode[];fallbackLogo:boolean;adapt:boolean}{
 const definition=liberalDefinition(model);const logo=safeLogo(data.logo)?data.logo:null;
 const invalidIdentity=liberalNeedsAdaptation(data);
 let adapt=invalidIdentity;
 const fr=invalidIdentity?'':data.fr.trim(),ar=invalidIdentity?'':data.ar.trim();
 const empty=!data.fr.trim()&&!data.ar.trim();
 const untouched=empty&&![data.activityFr,data.activityAr,data.detail,data.detail2,data.phone,data.email,data.website].some(v=>v.trim());
 const names=invalidIdentity?{fr:lang==='fr'?'Nom à adapter':'',ar:lang==='ar'?'اسم يحتاج إلى تعديل':''}:{fr,ar};
 const fallbackLogo=!!logo&&!definition.mark;
 const choose=lang==='ar'?(names.ar?'ar':names.fr?'fr':'ar'):(names.fr?'fr':names.ar?'ar':'fr');
 const nodes:RenderNode[]=[];
 // A centered composition can use the vacant side columns only when their optional fields are empty.
 const exp3Open=model==='LIB-EXP-03'&&![data.detail,data.detail2,data.phone,data.website].some(v=>!!safe(v));
 const exp1Open=model==='LIB-EXP-01'&&![data.detail,data.phone,data.email,data.website].some(v=>!!safe(v));
 for(const [index,source] of definition.nodes.entries()){
  // Do not mutate the source registry; only the configured face gets this palette.
  const ink=untouched?undefined:proofInk[model]?.[index];
  const bg=!untouched&&index===0?proofBackground[model]:undefined;
  let node=ink||bg?{...source,props:{...source.props,fill:ink??bg!}}:source;
  if(!untouched&&model==='LIB-EXP-03'&&index===5){
   // R6 real browser: name ends before 218, title starts after 251. Keep the rule inside that gap.
   node={...node,props:{...node.props,d:'M404 225 V236 H819 V225'}};
  }
  if(!untouched&&model==='LIB-PHA-02'&&index===4){
   node={...node,text:'PHARMACIE',slot:{kind:'title',language:'fr',width:440,ar:'صيدلية'}};
  }
  if(definition.mark?.indices.includes(index)){
   if(index===definition.mark.indices[0]&&logo)nodes.push(img(logo,definition.mark.box));
   if(logo||!data.symbol)continue;
  }
  const slot=node.slot;
  if(!slot){nodes.push(graphic(node));continue;}
  if(slot.kind==='mark'){
   // Source "LOGO" is an illustrative placeholder, never a claim of an uploaded logo.
   if(untouched&&data.symbol&&!logo)nodes.push(graphic(node));
   else if(!untouched&&!invalidIdentity&&data.symbol&&!logo&&node.text==='LOGO'&&definition.mark){
    const first=Array.from((names.fr||names.ar).trim())[0];
    if(first){
     const box=definition.mark.box;const p={...node.props,fontWeight:'700',letterSpacing:0};
     const mark={...node,props:p};
     nodes.push(textNode(mark,first,Math.min(box[2]*.45,90),Number(node.props.y)+12,Math.min(box[2]*.30,56),arabic.test(first)?'ar':'fr'));
    }
   }
   else if(model==='LIB-CON-04'&&data.symbol&&!logo&&node.text){const word=(names.fr||names.ar).trim();const initials=Array.from(word.replace(/\s/g,''));const value=node.text==='N'?initials[0]:initials[1];if(value)nodes.push(textNode(node,value,115,Number(node.props.y),Number(node.props.fontSize),arabic.test(value)?'ar':'fr'));}
   continue;
  }
  if(untouched&&!invalidIdentity){nodes.push(graphic(node));continue;}
  const max=Number(node.props.fontSize),y=Number(node.props.y);
  if(slot.kind==='name'){
   const keys:('fr'|'ar')[]=slot.language==='both'?(['fr','ar'] as const).filter(k=>!!names[k]):[slot.language];
   for(const [i,k] of keys.entries()){
    const value=names[k];if(!value)continue;
    const composed=(k==='ar'?slot.ar:slot.fr).replace('{name}',()=>value);
    // For source monolingual slots, two identities use their own lines in the approved name zone.
    const two=keys.length===2;const size=two?max*.46:max;
    // Real Chromium geometry (FR/AR, mobile/desktop) exposed tighter font metrics
    // than the offline estimates. Preserve the master and monolingual layout.
    const spacing: Partial<Record<LiberalModel, readonly [number,number]>>={
     'LIB-AVO-03':[3,15],'LIB-AVO-04':[-4,9],'LIB-NOT-03':[-2,6],
     'LIB-NOT-04':[-4,9],'LIB-ARC-03':[-4,9],'LIB-ARC-04':[-4,9],
     'LIB-EXP-02':[-4,9],'LIB-EXP-04':[-4,9],'LIB-CON-02':[-4,9],
     'LIB-AUT-03':[-6,5],'LIB-AUT-04':[-6,9],
    };
    const delta=two?(spacing[model]?.[i]??0):0;
    let rendered:RenderNode;
    const polish=mediumIdentityPolish.has(model)&&Array.from(value).length>=15&&Array.from(value).length<=24;
    const renderName=(n:VectorNode,v:string,w:number,baseline:number,cap:number,language:'fr'|'ar')=>{
     // With a fallback logo the entire name zone is scaled to 5/6; reserve extra width where side fields permit it.
     const widened=polish&&mediumNameWidth[model]&&w<mediumNameWidth[model]! ? mediumNameWidth[model]! : w;
     const adjusted=polish&&model==='LIB-CON-02'?{...n,props:{...n.props,x:550}}:polish&&model==='LIB-AUT-03'?{...n,props:{...n.props,x:454}}:n;
     // R11 Chromium mobile: PHA-01 fallback logo scales the French name below 36 units.
     // The left identity column has spare room between the imported logo and central emblem.
     const nameWidth=polish&&model==='LIB-PHA-01'&&fallbackLogo&&language==='fr'?Math.max(widened,510):widened;
     return textNode(adjusted,v,nameWidth,baseline,cap,language,false,polish);
    };
    if(model==='LIB-PHA-01'){
     // The reference's 140-unit circle is too narrow for a real identity.
     // Retain the central emblem and use the two existing language columns.
     const column={...node,props:{...node.props,x:k==='ar'?933:264,fill:'#FFFFFF',fontWeight:'600'}};
     rendered=renderName(column,composed,425,k==='ar'?286:283,52,k);
    }else if((model==='LIB-PHA-02'||model==='LIB-PHA-04')&&k==='ar'){
     const roleNode:VectorNode={...node,slot:{kind:'title',width:435,language:'ar',ar:'صيدلية'},props:{...node.props,x:model==='LIB-PHA-02'?910:282,fontWeight:'600'}};
     nodes.push(textNode(roleNode,'صيدلية',435,model==='LIB-PHA-02'?145:267,model==='LIB-PHA-02'?64:60,'ar'));
     rendered=renderName(node,value,slot.width,model==='LIB-PHA-02'?245:267,60,k);
    }else if(model==='LIB-NOT-03'){
     const name={...node,props:{...node.props,x:637,fontWeight:'600'}};
     rendered=renderName(name,composed,540,two?(k==='fr'?200:284):230,56,k);
    }else if(model==='LIB-NOT-04'){
     rendered=renderName(node,value,760,two?(k==='fr'?115:204):175,60,k);
     if(i===keys.length-1){
      const roleNode:VectorNode={...node,slot:{kind:'title',width:760,language:choose,ar:'مكتب التوثيق'},props:{...node.props,fill:'#BCD371',fontWeight:'600',letterSpacing:1}};
      nodes.push(textNode(roleNode,choose==='ar'?'مكتب التوثيق':'OFFICE NOTARIAL',760,two?300:270,42,choose));
     }
    }else if(model==='LIB-KIN-01'||model==='LIB-KIN-02'){
     // The professional designation is rendered in its own existing title slot.
     const identity={...node,props:{...node.props,fontWeight:'700'}};
     rendered=renderName(identity,value,slot.width,model==='LIB-KIN-01'?125:110,54,k);
    }else if(model==='LIB-KIN-04'){
     rendered=renderName(node,value,1100,k==='ar'?150:279,54,k);
     const titleSlot:VectorNode={...node,slot:{kind:'title',width:1100,language:k,ar:''},props:{...node.props,fontWeight:'600'}};
     const role=k==='ar'?'الترويض الطبي':'KINÉSITHÉRAPIE';
     // R5 Chromium mobile: reserve 14 additional SVG units above the Arabic name.
     nodes.push(textNode(titleSlot,role,1100,k==='ar'?66:214,42,k));
    }else if(model==='LIB-EXP-03'&&two&&exp3Open){
     const identity={...node,props:{...node.props,fontWeight:'700'}};
     rendered=renderName(identity,value,780,k==='fr'?110:200,62,k);
    }else if(model==='LIB-EXP-01'&&two&&exp1Open){
     rendered=renderName({...node,props:{...node.props,x:700,textAnchor:'middle',letterSpacing:1}},value,880,k==='fr'?108:196,58,k);
    }else if(proofIdentityZone[model]&&(two||model==='LIB-ARC-01'||model==='LIB-ARC-02'||model==='LIB-EXP-02')){
     const [zoneX,zoneWidth,fy,ay,cap,weight]=proofIdentityZone[model]!;
     const x=model==='LIB-CON-01'&&logo?790:zoneX;
     const width=model==='LIB-CON-01'&&logo?640:zoneWidth;
     const adjusted={...node,props:{...node.props,x,textAnchor:'middle',fontWeight:weight,...(model==='LIB-ARC-03'?{letterSpacing:2}:{})}};
     rendered=renderName(adjusted,model==='LIB-NOT-02'?value:composed,width,two?(k==='fr'?fy:ay):195,cap,k);
    }else if(model==='LIB-ARC-04'&&two){
     rendered=renderName({...node,props:{...node.props,fontWeight:'600',letterSpacing:4}},composed,slot.width,k==='fr'?148:235,54,k);
    }else if(model==='LIB-NOT-01'&&two){
     const identity={...node,props:{...node.props,fontWeight:'600'}};
     rendered=renderName(identity,value,1000,k==='fr'?112:201,64,k);
     if(i===keys.length-1){
      const roleNode:VectorNode={...node,slot:{kind:'title',width:950,language:choose,ar:'موثق'},props:{...node.props,fontWeight:'600',letterSpacing:2}};
      nodes.push(textNode(roleNode,choose==='ar'?'موثق':'NOTAIRE',950,296,50,choose));
     }
    }else{
     rendered=renderName(node,composed,slot.width,two?y-max*.54+i*max*.59+delta:y,size,k);
    }
    if(invalidIdentity)rendered.props['data-studio-name']='adapt';
    else if(Number(rendered.props.fontSize)<Math.min(14,max*.45))adapt=true;
    nodes.push(rendered);
   }
  }else if(slot.kind==='title'){
   const k=slot.language==='both'?choose:slot.language;
   let value=k==='ar'?slot.ar:(node.text??'');
   if(model==='LIB-KIN-01'||model==='LIB-KIN-02')value=k==='fr'?'KINÉSITHÉRAPIE':'الترويض الطبي';
   if(model==='LIB-AVO-01')value=index===3?(k==='fr'?'CABINET':'مكتب'):(k==='fr'?'AVOCAT':'محام');
   if(model==='LIB-NOT-03'){
    if(index===6)continue;
    value=k==='fr'?'OFFICE NOTARIAL':'مكتب التوثيق';
   }
   if(model==='LIB-AVO-04'||model==='LIB-EXP-02'||(model==='LIB-EXP-04'&&!safe(data.detail))){
    const labels=model==='LIB-AVO-04'?(k==='fr'?['CABINET','AVOCAT']:['مكتب','محاماة']):model==='LIB-EXP-02'?(k==='fr'?['EXPERT','COMPTABLE']:['خبير','محاسب']):(k==='fr'?['EXPERTISE','COMPTABLE']:['خبرة','محاسبية']);
    const roleNode={...node,props:{...node.props,fontWeight:'600'}};
    nodes.push(textNode(roleNode,labels[0],slot.width,148,52,k),textNode(roleNode,labels[1],slot.width,226,52,k));
    continue;
   }
   if(model==='LIB-CON-03'&&k==='fr')value='CONSEIL';
   if(value){
    const topAvocat=model==='LIB-AVO-03'&&index===4;
    const notaireTitle=model==='LIB-NOT-03'&&(index===5||index===6);
    const titleY=topAvocat?y-(k==='ar'?14:6):notaireTitle?110:model==='LIB-KIN-01'?205:model==='LIB-KIN-02'?183:model==='LIB-KIN-03'?(safe(data.phone)?255:269):model==='LIB-NOT-02'?302:model==='LIB-EXP-01'?(exp1Open?282:222):model==='LIB-EXP-03'?300:model==='LIB-CON-01'?290:model==='LIB-CON-02'?192:model==='LIB-AVO-01'?(index===3?146:229):y;
    const titleMax=topAvocat?max*.90:notaireTitle?60:model==='LIB-KIN-01'||model==='LIB-KIN-02'?(!safe(data.detail)?50:43):model==='LIB-KIN-03'?46:model==='LIB-EXP-03'?(exp3Open?53:43):model==='LIB-EXP-01'&&exp1Open?52:model==='LIB-ARC-03'?35:model==='LIB-AVO-01'?48:max;
    const titleNode=model==='LIB-EXP-01'?{...node,props:{...node.props,x:700,textAnchor:'middle'}}:model==='LIB-CON-02'||model==='LIB-ARC-01'||model==='LIB-AVO-01'||model==='LIB-KIN-03'||model==='LIB-EXP-03'?{...node,props:{...node.props,fontWeight:'600'}}:node;
    const titleWidth=exp3Open?760:notaireTitle&&!safe(data.detail)?690:model==='LIB-CON-02'?420:slot.width;
    nodes.push(textNode(titleNode,value,titleWidth,titleY,titleMax,k,model==='LIB-KIN-01'||model==='LIB-KIN-02'||model==='LIB-ARC-03'));
   }
  }else{
   const k=slot.language==='both'?choose:slot.language;
   let value=slot.field==='activity'?safe(k==='ar'?data.activityAr:data.activityFr):safe(data[slot.field]);
   // An explicitly entered activity remains visible for a single-slot layout even when only one language is entered.
   if(slot.field==='activity'&&slot.language==='both'&&!value)value=safe(data.activityFr)||safe(data.activityAr);
   if(value){
    if(model==='LIB-AUT-03'&&index===8)continue; // The existing right column carries the activity; avoid repeating it.
    const optionalY=model==='LIB-KIN-01'&&slot.field==='detail'?263:model==='LIB-AVO-03'&&index===6?252:model==='LIB-EXP-01'&&index===8?270:model==='LIB-CON-02'&&index===6?288:model==='LIB-AUT-03'&&index===9&&!safe(data.detail)&&!safe(data.website)?160:model==='LIB-AUT-04'&&index===2?192:y;
    const optionalMax=model==='LIB-KIN-01'&&slot.field==='detail'?32:model==='LIB-AVO-03'&&index===6?31:model==='LIB-CON-02'&&index===6?36:model==='LIB-AUT-04'&&index===2?50:model==='LIB-AUT-03'&&index===9?50:max;
    const optionalNode=model==='LIB-EXP-01'&&index===8?{...node,props:{...node.props,x:700,textAnchor:'middle'}}:node;
    const activityEmphasis=(model==='LIB-AUT-03'||model==='LIB-AUT-04')&&slot.field==='activity';
    const emphasized=activityEmphasis?{...optionalNode,props:{...optionalNode.props,fontWeight:'700'}}:optionalNode;
    // Use vacant vertical room for two balanced activity lines, not squeezed lettering.
    // Preserve every character and do not take the space reserved for populated optional fields.
    const openActivity=activityEmphasis&&(model==='LIB-AUT-03'?!safe(data.detail)&&!safe(data.website):!safe(data.detail));
    const middle=Math.ceil(value.length/2);
    const before=value.lastIndexOf(' ',middle),after=value.indexOf(' ',middle);
    const cut=before>0&&(after<0||middle-before<=after-middle)?before:after;
    const activityLang=arabic.test(value)?'ar':'fr';
    if(openActivity&&cut>0&&cut<value.length-1&&fitted(value,50,slot.width,0,true)<44){
     const parts=[value.slice(0,cut+1),value.slice(cut+1)];
     const baselines=model==='LIB-AUT-03'?[125,198]:[139,218];
     for(const [line,part] of parts.entries()){
      const rendered=textNode(emphasized,part,slot.width,baselines[line],50,activityLang,true);
      if(Number(rendered.props.fontSize)<Math.min(14,max*.45))adapt=true;
      nodes.push(rendered);
     }
    }else{
     const rendered=textNode(emphasized,value,slot.width,optionalY,optionalMax,activityLang,activityEmphasis);
     if(Number(rendered.props.fontSize)<Math.min(14,max*.45))adapt=true;
     nodes.push(rendered);
    }}
  }
 }
 // Personalized PHA-01 monogram is an explicit decorative initial, not a logo.
 if(model==='LIB-PHA-01'&&!untouched&&!invalidIdentity&&data.symbol&&!logo){
  const first=(names.fr||names.ar).trim().split(/\s+/u).filter(Boolean).slice(0,2).map(w=>Array.from(w)[0]).join('');
  if(first)nodes.push({tag:'text',props:{x:600,y:177,fontFamily:'Arial, sans-serif',fontSize:58,fontWeight:700,textAnchor:'middle',fill:'#071C0D',direction:arabic.test(first)?'rtl':'ltr',unicodeBidi:'plaintext'},text:first});
 }
 // FONT-03: scoped Latin personalization; preserve source masters and Arabic glyph runs.
 if(!untouched&&!invalidIdentity&&(model==='LIB-ARC-01'||model==='LIB-ARC-02')){
  for(const n of nodes){
   if(n.tag!=='text'||n.props.xmlLang!=='fr'||!n.text||arabic.test(n.text))continue;
   const name=n.props['data-studio-name']==='line';
   if(!name&&n.props['data-studio-secondary']!=='title')continue;
   const family=model==='LIB-ARC-01'?'PANOKIT Raleway':'PANOKIT Heebo';
   n.props={...n.props,fontFamily:`'${family}', Arial, sans-serif`,fontWeight:model==='LIB-ARC-01'?300:name?700:400,'data-studio-font':family};
   // FONT-05 R17: only a user-entered short Latin identity, no Arabic or imported logo.
   // Preserve the safe R14 column and the R16 titles, with a bounded width and height.
   if(name&&!data.logo&&!ar&&n.text===fr&&/^[\p{Script=Latin}]{1,4}$/u.test(fr)&&Array.from(fr).every(c=>/\p{L}/u.test(c))){
    n.props={...n.props,y:232,fontSize:fitted(fr,165,400,0,true),letterSpacing:0};
   }
   // R16: real R15 Chromium boxes overlapped by up to 6 SVG units.
   // Open the Latin Heebo title baselines by 24 units, preserving their center and font sizes.
   if(model==='LIB-ARC-02'&&!name){
    const y=Number(n.props.y);
    if(y===145)n.props.y=133;
    else if(y===230)n.props.y=242;
   }
  }
 }
 // Never overlay a name with a logo on a reference without an emblem. Reserve a separate zone.
 // This optional adaptation is flagged to the user, not claimed as the approved appearance.
 if(fallbackLogo&&logo){const base=nodes.shift();return {nodes:[...(base?[base]:[]),img(logo,[18,78,164,204]),{tag:'g',props:{transform:'translate(198 30) scale(.833333)'},children:base?[base,...nodes]:nodes}],fallbackLogo,adapt};}
 return {nodes,fallbackLogo,adapt};
}
