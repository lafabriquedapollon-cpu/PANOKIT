import {createElement,useId} from 'react';
import type {StudioLanguage,View} from './studio-renderer';
import type {LiberalModel} from './studio-liberal-models';
import {liberalFace,type LiberalIdentity,type RenderNode} from './studio-liberal-layout';
// The same deterministic vector description drives every thumbnail, flat view and facade.
// Only React-managed SVG primitives and previously validated raster data URIs are rendered.
function shape(n:RenderNode,key:string):ReturnType<typeof createElement>{
 return createElement(n.tag,{...n.props,key},n.text??n.children?.map((c,i)=>shape(c,key+'-'+i)));
}
export function LiberalSign({model,data,view,lang,thumb=false}:{model:LiberalModel;data:LiberalIdentity;view:View;lang:StudioLanguage;thumb?:boolean}){
 const prefix='lib-'+useId().replace(/[^a-zA-Z0-9_-]/g,'');const id=(s:string)=>prefix+'-'+s,url=(s:string)=>`url(#${id(s)})`;
 const flat=thumb||view==='plat',night=!flat&&view==='nuit';
 const face=liberalFace(model,data,lang);const description=(lang==='ar'?'معاينة توضيحية غير معتمدة':'Aperçu indicatif, non BAT')+' — '+model;
 return <svg className="studio-sign studio-dental-sign studio-liberal-sign" role="img" aria-label={description} data-liberal-model={model} data-liberal-view={thumb?'plat':view} viewBox={thumb?'0 0 1200 360':flat?'0 0 1320 460':'0 0 1200 620'}>
  <defs><filter id={id('glow')} x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="10"/></filter><clipPath id={id('clip')}><rect width="1200" height="360"/></clipPath></defs>
  {!thumb&&(flat?<rect width="1320" height="460" fill="#f6f3ed"/>:<g aria-hidden="true"><rect width="1200" height="620" fill={night?'#202834':'#c9bca9'}/><image href="/visuals/studio/dent-d02-scene.webp" width="1200" height="620" preserveAspectRatio="none"/>{night&&<rect width="1200" height="620" fill="#101b37" opacity=".55"/>}</g>)}
  <g transform={thumb?undefined:flat?'translate(60 50)':'translate(40 112) scale(.9333333333)'}>
   {!flat&&<g aria-hidden="true"><rect x="-6" y="4" width="1212" height="366" fill={night?'#e0efff':'#151d25'} opacity={night?.60:.35} filter={url('glow')}/><path d="M0 360H1200L1210 370H10Z" fill="#33424c"/><path d="M1200 0L1210 10V370L1200 360Z" fill="#52616a"/></g>}
   <g data-studio-content="true" data-width="1200" data-height="360" clipPath={url('clip')}>{face.nodes.map((n,i)=>shape(n,String(i)))}{face.adapt&&<rect x="9" y="9" width="1182" height="342" stroke="#e98b39" strokeWidth="3" strokeDasharray="8 6" fill="none"/>}</g>
  </g><title>{description}</title>
 </svg>;
}
