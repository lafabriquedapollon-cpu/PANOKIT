import { dentalNeedsAdaptation } from './studio-dental-models';
import { BAKERY_MENTIONS, type BakeryIdentity, type BakeryView } from './studio-bakery-models';
import type { StudioLanguage } from './studio-renderer';
import type { SignatureText, SignatureMeasure } from './studio-bakery-signature';

export const PATISSERIE_MODEL = 'BOU-03-v1' as const;
// Illustrative artwork coordinates only. No millimetres, materials or light-output claims.
export const PATISSERIE_FACE = {width:1200,height:420,board:'#741C30',lettering:'#FFF0CE',accent:'#E7BC78'} as const;
export const patisserieFont=(lang:StudioLanguage, title=false)=>lang==='ar'?"'Noto Sans Arabic', Arial, sans-serif":title?"'Noto Sans', Arial, sans-serif":"'Noto Serif', Georgia, serif";
type PastryText=SignatureText & {title:boolean};
type PastryMeasure=(n:PastryText)=>ReturnType<SignatureMeasure>;
const estimate=(text:string,lang:StudioLanguage)=>Array.from(text).reduce((s,c)=>s+(/\s/u.test(c)?.27:/[MW@]/u.test(c)?1.05:/[ilI1.,'’\-]/u.test(c)?.32:lang==='ar'?.82:/[A-Z]/u.test(c)?.75:.61),0);
export function patisserieLayout(data:BakeryIdentity,lang:StudioLanguage,measure?:PastryMeasure){
  const fr=data.fr.trim(),ar=data.ar.trim(),empty=!fr&&!ar,mark=!!data.logo||data.symbol;
  const title=BAKERY_MENTIONS.find(m=>m.id===data.mention&&m.id!=='none')?.[lang]??'';
  const fit=(n:PastryText)=>{const w=measure?measure(n).width:estimate(n.text,n.lang)*n.size;return {...n,size:Math.min(n.size,n.size*(n.right-n.left-14)/Math.max(1,w))};};
  const titleNode=fit({text:title,lang,x:600,y:lang==='ar'?360:369,size:lang==='ar'?94:88,weight:600,left:60,right:1140,title:true});
  function names(f:string,a:string){const both=!!f&&!!a;return ([['fr',f],['ar',a]] as const).filter(([,t])=>!!t).map(([locale,text])=>{
    const left=both&&locale==='ar'?620:60,right=both&&locale==='fr'?580:1140;
    return fit({text,lang:locale,x:(left+right)/2,y:title?(locale==='ar'?249:267):(locale==='ar'?302:312),size:locale==='ar'?158:150,weight:600,left,right,title:false});
  });}
  let nodes=names(fr||(empty&&lang==='fr'?'NOUR':''),ar||(empty&&lang==='ar'?'نور':''));
  let adapt=dentalNeedsAdaptation(data)||(!empty&&nodes.some(n=>n.size<(n.lang==='fr'?100:108)));
  if(measure&&!adapt){
    // Arabic descenders may overlap the taller Arabic activity mention with fallback fonts.
    // Keep the same glyph sizes and optical floors; raise only the affected name when space allows.
    if(title&&titleNode.lang==='ar'){
      const tm=measure(titleNode),titleTop=titleNode.y-tm.ascent;
      const titleLeft=titleNode.x-(tm.left??tm.width/2),titleRight=titleNode.x+(tm.right??tm.width/2);
      nodes=nodes.map(n=>{
        if(n.lang!=='ar')return n;
        const m=measure(n),left=n.x-(m.left??m.width/2),right=n.x+(m.right??m.width/2);
        if(Math.min(right,titleRight)-Math.max(left,titleLeft)<=1)return n;
        const shift=Math.max(0,n.y+m.descent-titleTop+8);
        return shift>0&&n.y-shift-m.ascent>=(mark?126:28)?{...n,y:n.y-shift}:n;
      });
    }
    // Conservative optical reference at 334 CSS px: minimum vertical projective derivative at right edge.
    const scale=334/1200*(0.6904761904761905/(1+0.0002455357142857143*1200));
    const ink=[...nodes,...(title?[titleNode]:[])].map(n=>{const m=measure(n);return {n,l:n.x-(m.left??m.width/2),r:n.x+(m.right??m.width/2),t:n.y-m.ascent,b:n.y+m.descent,h:(m.ascent+m.descent)*scale};});
    adapt=ink.some(b=>!Number.isFinite(b.l+b.r+b.t+b.b+b.h)||b.l<b.n.left||b.r>b.n.right||b.t<(mark?126:28)||b.b>403||b.h<(b.n.title?9:12))||ink.some((a,i)=>ink.slice(i+1).some(b=>Math.min(a.r,b.r)-Math.max(a.l,b.l)>1&&Math.min(a.b,b.b)-Math.max(a.t,b.t)>1));
  }
  if(adapt)nodes=names(lang==='fr'?'Nom à adapter':'',lang==='ar'?'اسم يحتاج إلى تعديل':'');
  return {mark,names:nodes,title:titleNode,adapt,kind:adapt?'adapt':empty?'placeholder':'line'} as const;
}
export type PatisserieLayout=ReturnType<typeof patisserieLayout>;
export function measurePatisserieText(context:CanvasRenderingContext2D,n:PastryText){
  context.font=`${n.weight} ${n.size}px ${patisserieFont(n.lang,n.title)}`;context.direction=n.lang==='ar'?'rtl':'ltr';context.textAlign='center';context.textBaseline='alphabetic';
  const m=context.measureText(n.text);return {width:m.width,ascent:m.actualBoundingBoxAscent,descent:m.actualBoundingBoxDescent,left:m.actualBoundingBoxLeft,right:m.actualBoundingBoxRight};
}
function PastryMark(){return <g fill="none" stroke={PATISSERIE_FACE.lettering} strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <ellipse cx="600" cy="109" rx="87" ry="16"/><path d="M546 69V103Q600 125 654 103V69"/><ellipse cx="600" cy="69" rx="54" ry="13"/>
  <circle cx="600" cy="49" r="11"/><path d="M603 38Q619 16 642 19"/>
</g>}
function PatisserieFace({data,layout:l}:{data:BakeryIdentity;layout:PatisserieLayout}){return <g data-studio-content="true" data-width={1200} data-height={420}>
  <rect width="1200" height="420" fill={PATISSERIE_FACE.board}/>
  <rect x="9" y="9" width="1182" height="402" stroke={PATISSERIE_FACE.accent} strokeWidth="2" fill="none" opacity=".72"/>
  {l.mark&&<g data-bakery-symbol="true">{data.logo?<image data-studio-logo="true" href={data.logo} x="450" y="19" width="300" height="105" preserveAspectRatio="xMidYMid meet"/>:<PastryMark/>}</g>}
  {l.names.map(n=><text key={n.lang} data-studio-name={l.kind} x={n.x} y={n.y} fontFamily={patisserieFont(n.lang)} fontWeight={n.weight} fontSize={n.size} textAnchor="middle" direction={n.lang==='ar'?'rtl':'ltr'} unicodeBidi="plaintext" fill={PATISSERIE_FACE.lettering}>{n.text}</text>)}
  {l.title.text&&<text data-studio-secondary="title" x={l.title.x} y={l.title.y} fontFamily={patisserieFont(l.title.lang,true)} fontWeight={l.title.weight} fontSize={l.title.size} direction={l.title.lang==='ar'?'rtl':'ltr'} unicodeBidi="plaintext" textAnchor="middle" fill={PATISSERIE_FACE.lettering}>{l.title.text}</text>}
  {l.adapt&&<rect x="17" y="17" width="1166" height="386" fill="none" stroke={PATISSERIE_FACE.accent} strokeWidth="3" strokeDasharray="12 8"/>}
</g>}
// Projective mapping of the four measured corners of the neutral artwork. Static preview only.
// CSS transforms inside a foreignObject are not part of the flat SVG master or a BAT.
export const PATISSERIE_PROJECTION='matrix3d(1.0092559523809523,0.18123511904761905,0,0.0002455357142857143,0,0.6904761904761905,0,0,0,0,1,0,503,101,0,1)';
const SCENE='/visuals/studio/bou03-patisserie-neutral.webp';
export function PatisserieSign({data,view,lang,thumb=false,layout}:{data:BakeryIdentity;view:BakeryView;lang:StudioLanguage;thumb?:boolean;layout?:PatisserieLayout}){
  const flat=view==='plat',night=view==='nuit',catalogue=view==='catalogue',label=lang==='fr'?'Nour — aperçu indicatif':'نور — معاينة توضيحية';
  const face=<PatisserieFace data={data} layout={layout??patisserieLayout(data,lang)}/>;
  return <svg className="studio-sign studio-bakery-sign" data-bakery-model={PATISSERIE_MODEL} data-bakery-view={view} viewBox={flat?'0 0 1240 460':thumb?'0 0 1536 1024':catalogue?'260 55 1200 900':'260 55 1200 740'} role="img" aria-label={label}>
    {flat?<g><rect width="1240" height="460" fill="#f8f5ef"/><rect x="22" y="25" width="1200" height="420" fill="#302013" opacity=".2" style={{filter:'blur(5px)'}}/><g transform="translate(20 20)">{face}</g></g>:<g>
      <image data-bakery-scene="patisserie-neutral" href={SCENE} width="1536" height="1024" preserveAspectRatio="none" style={{filter:night?'brightness(.42) saturate(.8)':catalogue?'none':'brightness(1.035) saturate(.95)'}}/>
      {night&&<g aria-hidden="true"><rect width="1536" height="1024" fill="#142039" opacity=".13"/><image href={SCENE} width="1536" height="1024" preserveAspectRatio="none" style={{clipPath:'polygon(32% 41%,86% 48%,86% 83%,31% 89%)',filter:'brightness(.91)'}}/><path d="M503 399L1324 478" stroke="#FFCA7B" strokeWidth="18" opacity=".75" style={{filter:'blur(10px)'}}/></g>}
      <foreignObject x="0" y="0" width="1536" height="1024" data-bakery-projection="patisserie-perspective" pointerEvents="none" style={{direction:'ltr'}}><div style={{position:'absolute',left:0,top:0,width:1200,height:420,transformOrigin:'0 0',transform:PATISSERIE_PROJECTION,direction:'ltr'}}><svg viewBox="0 0 1200 420" width="1200" height="420" style={{display:'block',width:1200,height:420,aspectRatio:'auto',margin:0,borderRadius:0}}>{face}</svg></div></foreignObject>
    </g>}
    {thumb&&<title>{label}</title>}
  </svg>;
}
