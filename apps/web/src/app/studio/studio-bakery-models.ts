import { dentalNeedsAdaptation, type DentalIdentity } from './studio-dental-models';
import type { StudioLanguage, View } from './studio-renderer';

// Drawing coordinates only; no factory dimensions or price claims.
export const BAKERY_MODEL = 'BOU-01-v1' as const;
export const BAKERY_MODELS = [
  {id:BAKERY_MODEL,fr:'Le Fournil',ar:'الفرن التقليدي'},
  {id:'BOU-02-v1',fr:'Maison du Pain',ar:'دار الخبز'},
  {id:'BOU-03-v1',fr:'Nour',ar:'نور'},
] as const;
export type BakeryModel = (typeof BAKERY_MODELS)[number]['id'];
export type BakeryView = View | 'catalogue';
export const BAKERY_MENTIONS = [
  {id:'both', fr:'Boulangerie · Pâtisserie', ar:'مخبزة وحلويات'},
  {id:'bakery', fr:'Boulangerie', ar:'مخبزة'},
  {id:'pastry', fr:'Pâtisserie', ar:'محل حلويات'},
  {id:'none', fr:'Aucune mention', ar:'بدون وصف'},
] as const;
export type BakeryMention = (typeof BAKERY_MENTIONS)[number]['id'];
export type BakeryIdentity = DentalIdentity & {mention:BakeryMention};
export function isBakeryModel(value:unknown):value is BakeryModel{return BAKERY_MODELS.some(m=>m.id===value);}
export function isBakeryMention(value:unknown):value is BakeryMention{return BAKERY_MENTIONS.some(m=>m.id===value);}
export const BAKERY_FACE = {width:1200,height:300,cream:'#F8E6D4',brown:'#5A331F',copper:'#C87E3A'} as const;
// Size floor is in SVG drawing units, not measured physical dimensions. Runtime optical
// checks remain mandatory. Never compress glyphs, truncate or invent an abbreviation.
function fit(value:string,cap:number,width:number){
  const weight=Array.from(value).reduce((n,c)=>n+(/\s/u.test(c)?.36:/[MW@]/u.test(c)?1.22:/[ilI1.,'’\-]/u.test(c)?.45:/[\u0600-\u06ff]/u.test(c)?.95:.73),0);
  return Math.min(cap,width/Math.max(1,weight));
}
export function bakeryLayout(data:BakeryIdentity,lang:StudioLanguage){
  const mark=!!data.logo||data.symbol, x0=mark?392:64, x1=1136, width=x1-x0, cx=(x0+x1)/2;
  const fr=data.fr.trim(),ar=data.ar.trim(), empty=!fr&&!ar, both=!!fr&&!!ar;
  const hasMention=data.mention!=='none';
  // Bilingual names occupy separate horizontal cells: no overlapping ascenders or Arabic descenders.
  const latinCap=hasMention?(lang==='ar'?120:116):140;
  const nameWidth=both?(width-28)/2:width;
  const frSize=fit(fr,both?94:latinCap,nameWidth),arSize=fit(ar,hasMention?94:115,nameWidth);
  const adapt=dentalNeedsAdaptation(data)||(!empty&&((!!fr&&frSize<72)||(!!ar&&arSize<70)));
  const shownFr=adapt?(lang==='fr'?'Nom à adapter':''):empty&&lang==='fr'?'Le Fournil':fr;
  const shownAr=adapt?(lang==='ar'?'اسم يحتاج إلى تعديل':''):empty&&lang==='ar'?'اسمكم':ar;
  const two=!!shownFr&&!!shownAr, textWidth=two?(width-28)/2:width;
  const names=[...(shownFr?[{text:shownFr,lang:'fr' as const,x:two?x0+textWidth/2:cx,size:fit(shownFr,two?94:latinCap,textWidth),y:hasMention?(lang==='ar'?157:153):182}]:[]),...(shownAr?[{text:shownAr,lang:'ar' as const,x:two?x1-textWidth/2:cx,size:fit(shownAr,hasMention?94:115,textWidth),y:hasMention?(lang==='fr'?132:135):166}]:[])];
  const mention=BAKERY_MENTIONS.find(m=>m.id===data.mention);
  const title=hasMention&&mention?mention[lang]:'';
  return {mark,cx,width,names,title,titleSize:lang==='ar'?50:58,titleY:lang==='ar'?248:256,kind:adapt?'adapt':empty?'placeholder':'line',adapt} as const;
}
export function bakeryNeedsAdaptation(data:BakeryIdentity,lang:StudioLanguage){return bakeryLayout(data,lang).adapt;}
