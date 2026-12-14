import { dentalNeedsAdaptation } from './studio-dental-models';
import { BAKERY_MENTIONS, type BakeryIdentity } from './studio-bakery-models';
import type { StudioLanguage } from './studio-renderer';

// Approved V1 drawing coordinates, not factory dimensions.
export const SIGNATURE_MODEL = 'BOU-02-v1' as const;
export const SIGNATURE_FACE = {board:'#243C32',lettering:'#FFF3D8',accent:'#E6B45A'} as const;
export type SignatureText = {text:string;lang:StudioLanguage;x:number;y:number;size:number;weight:number;left:number;right:number};
export type SignatureMeasure = (n:SignatureText)=>{width:number;ascent:number;descent:number;left?:number;right?:number};
export const signatureFont = (lang:StudioLanguage)=>lang==='ar'?"'Noto Sans Arabic', Arial, sans-serif":"'Noto Sans', Arial, sans-serif";
// Conservative pre-hydration width estimate. Real ink is checked after fonts load.
const estimate=(text:string,lang:StudioLanguage)=>Array.from(text).reduce((sum,c)=>sum+(/\s/u.test(c)?.28:/[MW@]/u.test(c)?1.05:/[ilI1.,'’\-]/u.test(c)?.31:lang==='ar'?.82:/[A-Z]/u.test(c)?.72:.59),0);
export function signatureLayout(data:BakeryIdentity,lang:StudioLanguage,measure?:SignatureMeasure){
  const fr=data.fr.trim(),ar=data.ar.trim(),empty=!fr&&!ar,mark=!!data.logo||data.symbol;
  const x0=mark?384:64,x1=mark?1128:1136,cx=(x0+x1)/2,hasMention=data.mention!=='none';
  const title=hasMention?BAKERY_MENTIONS.find(m=>m.id===data.mention)?.[lang]??'':'';
  const titleNode:SignatureText={text:title,lang,x:cx,y:252,size:lang==='ar'?50:data.mention==='pastry'?52:47,weight:500,left:x0,right:x1};
  function names(f:string,a:string){
    const both=!!f&&!!a,mid=(x0+x1)/2;
    return ([['fr',f],['ar',a]] as const).filter(([,text])=>!!text).map(([locale,text])=>{
      const left=both&&locale==='ar'?mid+14:x0,right=both&&locale==='fr'?mid-14:x1;
      const cap=locale==='fr'?88:100,weight=locale==='fr'?800:700;
      const n:SignatureText={text,lang:locale,x:(left+right)/2,y:hasMention?(locale==='fr'?176:167):(locale==='fr'?190:181),size:cap,weight,left,right};
      const width=measure?measure(n).width:estimate(text,locale)*cap;
      n.size=Math.min(cap,cap*(right-left-12)/Math.max(1,width));
      return n;
    });
  }
  let nodes=names(fr||(empty&&lang==='fr'?'Maison du Pain':''),ar||(empty&&lang==='ar'?'دار الخبز':''));
  const invalid=dentalNeedsAdaptation(data);
  let adapt=invalid||(!empty&&nodes.some(n=>n.size<(n.lang==='fr'?72:82)));
  if(measure&&!adapt){
    // The 334 CSS px scene is the measured 390 px mobile reference, not a manufacturing dimension.
    const sceneScale=334/1574*1.0775;
    const ink=[...nodes,...(title?[titleNode]:[])].map(n=>{const m=measure(n);return {ink:(m.ascent+m.descent)*sceneScale,l:n.x-(m.left??m.width/2),r:n.x+(m.right??m.width/2),t:n.y-m.ascent,b:n.y+m.descent,n};});
    adapt=ink.some(b=>!Number.isFinite(b.l+b.r+b.t+b.b)||b.l<b.n.left||b.r>b.n.right||b.t<18||b.b>282||b.ink<(b.n===titleNode?9:12))||ink.some((a,i)=>ink.slice(i+1).some(b=>Math.min(a.r,b.r)-Math.max(a.l,b.l)>1&&Math.min(a.b,b.b)-Math.max(a.t,b.t)>1));
  }
  if(adapt)nodes=names(lang==='fr'?'Nom à adapter':'',lang==='ar'?'اسم يحتاج إلى تعديل':'');
  return {mark,cx,names:nodes,title:titleNode,adapt,kind:adapt?'adapt':empty?'placeholder':'line'} as const;
}
export type SignatureLayout=ReturnType<typeof signatureLayout>;
export function measureSignatureText(context:CanvasRenderingContext2D,n:SignatureText){
  context.font=`${n.weight} ${n.size}px ${signatureFont(n.lang)}`;
  context.direction=n.lang==='ar'?'rtl':'ltr';context.textAlign='center';context.textBaseline='alphabetic';
  const m=context.measureText(n.text);
  return {width:m.width,ascent:m.actualBoundingBoxAscent,descent:m.actualBoundingBoxDescent,left:m.actualBoundingBoxLeft,right:m.actualBoundingBoxRight};
}
