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
function fitted(value:string,max:number,width:number,spacing:number){const units=Array.from(value).reduce((s,c)=>s+(/[MW@]/u.test(c)?1.18:/[ilI1 .-]/u.test(c)?.53:arabic.test(c)?1.0:/[A-Za-z0-9]/u.test(c)?.98:1.2),0);return Math.max(.5,Math.min(max,(width-Math.max(0,Array.from(value).length-1)*Math.max(0,spacing))/Math.max(1,units)));}
function textNode(node:VectorNode,value:string,width:number,y:number,max:number,language:'fr'|'ar'):RenderNode{
  const p={...node.props};const isAr=language==='ar'||arabic.test(value);
  const spacing=isAr?0:Number(p.letterSpacing??0);p.letterSpacing=spacing;
  if(isAr){if(p.textAnchor==='start')p.x=Number(p.x)+width;p.direction='rtl';p.xmlLang='ar';p.fontFamily="'Noto Sans Arabic', Arial, sans-serif";}
  else {p.direction='ltr';p.xmlLang='fr';p.fontFamily=String(p.fontFamily??'Arial')+', Arial, sans-serif';}
  p.unicodeBidi='plaintext';p.y=y;p.fontSize=fitted(value,max,width,spacing);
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
 for(const [index,source] of definition.nodes.entries()){
  // Do not mutate the source registry; only the configured face gets this palette.
  const ink=untouched?undefined:proofInk[model]?.[index];
  const bg=!untouched&&index===0?proofBackground[model]:undefined;
  const node=ink||bg?{...source,props:{...source.props,fill:ink??bg!}}:source;
  if(definition.mark?.indices.includes(index)){
   if(index===definition.mark.indices[0]&&logo)nodes.push(img(logo,definition.mark.box));
   if(logo||!data.symbol)continue;
  }
  const slot=node.slot;
  if(!slot){nodes.push(graphic(node));continue;}
  if(slot.kind==='mark'){
   // Source "LOGO" is an illustrative placeholder, never a claim of an uploaded logo.
   if(untouched&&data.symbol&&!logo)nodes.push(graphic(node));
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
    if(model==='LIB-PHA-01'){
     // The reference's 140-unit circle is too narrow for a real identity.
     // Retain the central emblem and use the two existing language columns.
     const column={...node,props:{...node.props,x:k==='ar'?933:264,fill:'#FFFFFF',fontWeight:'600'}};
     rendered=textNode(column,composed,425,k==='ar'?286:283,52,k);
    }else if(model==='LIB-NOT-03'){
     const name={...node,props:{...node.props,x:637,fontWeight:'600'}};
     rendered=textNode(name,composed,540,two?(k==='fr'?239:304):270,48,k);
    }else if(model==='LIB-EXP-03'&&two){
     rendered=textNode(node,composed,730,k==='fr'?122:185,48,k);
    }else if(model==='LIB-ARC-04'&&two){
     rendered=textNode(node,composed,slot.width,k==='fr'?151:231,50,k);
    }else if(model==='LIB-NOT-01'&&two){
     rendered=textNode(node,composed,slot.width,k==='fr'?145:237,56,k);
    }else{
     rendered=textNode(node,composed,slot.width,two?y-max*.54+i*max*.59+delta:y,size,k);
    }
    if(invalidIdentity)rendered.props['data-studio-name']='adapt';
    else if(Number(rendered.props.fontSize)<Math.min(14,max*.45))adapt=true;
    nodes.push(rendered);
   }
  }else if(slot.kind==='title'){
   const k=slot.language==='both'?choose:slot.language;
   let value=k==='ar'?slot.ar:(node.text??'');
   if(model==='LIB-KIN-02'&&k==='fr')value='Kinésithérapie';
   if(model==='LIB-CON-03'&&k==='fr')value='CONSEIL';
   if(value){
    const topAvocat=model==='LIB-AVO-03'&&index===4;
    const notaireTitle=model==='LIB-NOT-03'&&(index===5||index===6);
    const titleY=topAvocat?y-(k==='ar'?14:6):notaireTitle?(index===5?111:174):y;
    const titleMax=topAvocat?max*.90:notaireTitle?48:max;
    nodes.push(textNode(node,value,slot.width,titleY,titleMax,k));
   }
  }else{
   const k=slot.language==='both'?choose:slot.language;
   let value=slot.field==='activity'?safe(k==='ar'?data.activityAr:data.activityFr):safe(data[slot.field]);
   // An explicitly entered activity remains visible for a single-slot layout even when only one language is entered.
   if(slot.field==='activity'&&slot.language==='both'&&!value)value=safe(data.activityFr)||safe(data.activityAr);
   if(value){const rendered=textNode(node,value,slot.width,y,max,arabic.test(value)?'ar':'fr');if(Number(rendered.props.fontSize)<Math.min(14,max*.45))adapt=true;nodes.push(rendered);}
  }
 }
 // Personalized PHA-01 monogram is an explicit decorative initial, not a logo.
 if(model==='LIB-PHA-01'&&!untouched&&!invalidIdentity&&data.symbol&&!logo){
  const first=(names.fr||names.ar).trim().split(/\s+/u).filter(Boolean).slice(0,2).map(w=>Array.from(w)[0]).join('');
  if(first)nodes.push({tag:'text',props:{x:600,y:177,fontFamily:'Arial, sans-serif',fontSize:58,fontWeight:700,textAnchor:'middle',fill:'#102B17',direction:arabic.test(first)?'rtl':'ltr',unicodeBidi:'plaintext'},text:first});
 }
 // Never overlay a name with a logo on a reference without an emblem. Reserve a separate zone.
 // This optional adaptation is flagged to the user, not claimed as the approved appearance.
 if(fallbackLogo&&logo){const base=nodes.shift();return {nodes:[...(base?[base]:[]),img(logo,[18,78,164,204]),{tag:'g',props:{transform:'translate(198 30) scale(.833333)'},children:base?[base,...nodes]:nodes}],fallbackLogo,adapt};}
 return {nodes,fallbackLogo,adapt};
}
