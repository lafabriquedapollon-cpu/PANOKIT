import {useId} from 'react';
import type {StudioLanguage,View} from './studio-renderer';
import {dentalDisplayNames} from './studio-dental-models';
import {medicalFit,type MedicalIdentity,type MedicalModel} from './studio-medical-models';

// All editable content is rendered directly in SVG; no fabricated clinic photo or third-party logo.
export function MedicalSign({model,data,view,lang,thumb=false}:{model:MedicalModel;data:MedicalIdentity;view:View;lang:StudioLanguage;thumb?:boolean}){
  const prefix='med-'+useId().replace(/[^a-zA-Z0-9_-]/g,'');
  const id=(s:string)=>prefix+'-'+s, url=(s:string)=>`url(#${id(s)})`;
  const flat=thumb||view==='plat', night=!flat&&view==='nuit';
  const sceneSrc='/visuals/studio/dent-d02-scene.webp';
  const a=model==='MED-A-v1',b=model==='MED-B-v1',c=model==='MED-C-v1';
  const d=dentalDisplayNames(data,lang),both=!!d.fr&&!!d.ar,mark=!!data.logo||data.symbol;
  const ink=a?'#f8ffff':'#123049', blue='#075ba4', green='#26834f';
  const titleFr='MÉDECIN',titleAr='طبيب';
  function txt(value:string,x:number,y:number,max:number,width:number,kind:'name'|'title',color=ink,weight=600){
    if(!value)return null;
    const ar=/[\u0600-\u06ff]/u.test(value);
    const fitted=medicalFit(value,max,width);
    // Optical balance for short Arabic names in the split Casablanca composition.
    // Longer or mixed-script names keep the conservative fit; no character is truncated.
    const shortArabicName=!a&&!b&&!c&&kind==='name'&&/^[\p{Script=Arabic} ]+$/u.test(value)&&Array.from(value).length<=12;
    const size=shortArabicName?Math.min(max,fitted*1.35):fitted;
    return <text x={x} y={y} textAnchor="middle" direction={ar?'rtl':'ltr'} unicodeBidi="plaintext" fontFamily={ar?"Arial, 'Noto Sans Arabic', sans-serif":"Arial, sans-serif"} fontWeight={weight} fontSize={size} fill={color} data-studio-name={kind==='name'?d.kind:undefined} data-studio-secondary={kind==='title'?'title':undefined}>{value}</text>;
  }
  function emblem(x:number,y:number,size:number){
    if(!mark)return null;
    return <g transform={`translate(${x-size/2} ${y-size/2}) scale(${size/100})`}>
      {data.logo?<image data-studio-logo="true" href={data.logo} width="100" height="100" preserveAspectRatio="xMidYMid meet"/>:a?<g fill="none" stroke={ink} strokeWidth="5"><circle cx="50" cy="50" r="43"/><path d="M50 19V81M32 35Q37 20 57 31T58 48Q35 50 37 61T62 70" strokeLinecap="round"/><circle cx="50" cy="18" r="3" fill={ink}/></g>:b?<g><path d="M9 30H30V9H49V30H70V49H49V70H30V49H9Z" fill={green}/><path d="M47 52H63V36H79V52H95V68H79V84H63V68H47Z" fill={blue}/></g>:c?<g fill="none" strokeWidth="7" strokeLinecap="round"><path d="M50 85C12 61 3 34 24 23Q39 16 50 34" stroke={blue}/><path d="M50 85C88 61 97 34 76 23Q61 16 50 34" stroke={green}/><path d="M50 41V65M38 53H62" stroke={green}/></g>:<g fill="none" stroke={blue} strokeWidth="5"><circle cx="50" cy="50" r="42"/><path d="M50 27V73M27 50H73" strokeLinecap="round"/></g>}
    </g>;
  }
  const sideX=mark?610:500,sideW=mark?700:920;
  const centerY=both?110:143;
  const description=(lang==='ar'?'معاينة توضيحية غير معتمدة':'Aperçu indicatif, non BAT')+' — '+model;
  return <svg className="studio-sign studio-dental-sign" role="img" aria-label={description} data-medical-model={model} data-medical-view={thumb?'plat':view} viewBox={thumb?'0 0 1000 250':flat?'0 0 1120 340':'0 0 1200 620'}>
    <defs>
      <linearGradient id={id('face')} x1="0" y1="0" x2="0" y2="1"><stop stopColor={a?(night?'#087c92':'#12798c'):'#fff'}/><stop offset="1" stopColor={a?'#006078':night?'#eaf6ff':'#e9eef1'}/></linearGradient>
      <linearGradient id={id('wall')} x1="0" y1="0" x2="1" y2="1"><stop stopColor={night?'#363a43':'#dcd1bf'}/><stop offset="1" stopColor={night?'#1c2631':'#b7ab99'}/></linearGradient>
      <linearGradient id={id('glass')} x1="0" y1="0" x2="1" y2="1"><stop stopColor={night?'#624c35':'#6e8488'}/><stop offset="1" stopColor={night?'#222d36':'#c9d9d7'}/></linearGradient>
      <filter id={id('shadow')} x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="9"/></filter>
      <clipPath id={id('clip')}><rect x="5" y="5" width="990" height="240"/></clipPath>
    </defs>
    {!thumb&&(flat?<rect width="1120" height="340" fill="#f6f3ed"/>:<g aria-hidden="true"><rect width="1200" height="620" fill={url('wall')}/>{[65,350,635,920].map(x=><path key={x} d={`M${x} 0V620`} stroke={night?'#41434a':'#b9ad9c'} strokeWidth="2"/>)}{[95,420].map(y=><path key={y} d={`M0 ${y}H1200`} stroke={night?'#45464b':'#b4a899'} strokeWidth="2"/>)}<rect x="110" y="376" width="980" height="244" fill="#303b40"/><rect x="125" y="388" width="950" height="232" fill={url('glass')}/>{[360,600,840].map(x=><rect key={x} x={x} y="388" width="10" height="232" fill="#303b40"/>)}<path d="M130 400L350 400 190 620H130Z" fill="#fff" opacity=".10"/><image data-medical-scene="true" href={sceneSrc} width="1200" height="620" preserveAspectRatio="none"/>{night&&<rect width="1200" height="620" fill="#101b37" opacity=".52"/>}</g>)}
    <g transform={thumb?undefined:flat?'translate(60 45)':'translate(25 128) scale(1.15 1.16)'}>
      {!flat&&<g aria-hidden="true"><rect x="-7" y="4" width="1014" height="258" fill={night?'#b3e4fc':'#151d25'} opacity={night?.65:.45} filter={url('shadow')}/><path d="M0 250H1000L1011 264H12Z" fill="#33424c"/><path d="M1000 0L1011 10V264L1000 250Z" fill="#52616a"/></g>}
      <rect width="1000" height="250" fill={a?'#075466':b?'#9ca6ae':'#26363f'}/><rect x="5" y="5" width="990" height="240" fill={url('face')}/>
      <g data-studio-content="true" data-width="1000" data-height="250" clipPath={url('clip')}>
        {a?<>{emblem(145,125,126)}{mark&&<path d="M265 48V202" stroke={ink} strokeWidth="3"/>}{txt(d.ar,sideX,both?84:140,54,sideW,'name')}{txt(d.fr,sideX,both?164:140,59,sideW,'name')}{txt(lang==='ar'?titleAr:titleFr,sideX,229,23,sideW,'title')}</>:b?<>{emblem(500,29,40)}{txt(d.fr,500,both?111:143,60,870,'name')}{txt(d.ar,500,both?184:143,55,870,'name')}{txt(lang==='ar'?titleAr:titleFr,500,232,21,850,'title')}</>:c?<>{emblem(155,125,118)}{txt(d.fr,sideX,centerY,59,sideW,'name')}{both&&<path d={`M${mark?305:70} 130H925`} stroke={green} strokeWidth="3"/>}{txt(d.ar,sideX,both?184:centerY,53,sideW,'name',blue)}{txt(lang==='ar'?titleAr:titleFr,sideX,231,20,sideW,'title')}</>:<>{mark&&emblem(500,111,103)}{both?<>{txt(d.fr,mark?235:260,109,65,mark?395:440,'name',blue)}{txt(titleFr,mark?235:260,166,26,mark?395:440,'title',blue)}{txt(d.ar,mark?765:740,109,65,mark?395:440,'name',blue)}{txt(titleAr,mark?765:740,168,30,mark?395:440,'title',blue)}</>:<>{txt(d.fr||d.ar,mark?(d.ar?745:255):500,112,65,mark?395:900,'name',blue)}{txt(d.ar?titleAr:titleFr,mark?(d.ar?745:255):500,174,26,mark?395:900,'title',blue)}</>}<path d="M5 213H995V245H5Z" fill={blue}/></>}
        {d.kind==='adapt'&&<rect x="9" y="9" width="982" height="232" stroke="#e98b39" strokeWidth="3" strokeDasharray="8 6" fill="none"/>}
      </g>
    </g><title>{description}</title>
  </svg>;
}
