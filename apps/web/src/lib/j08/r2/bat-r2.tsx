'use client';

import {createElement, useEffect, useRef, useState, type ReactNode, type ChangeEvent, type Ref} from 'react';
import {readBatLabPreview,readBatLabStatus,submitBatLabDecision,type BatLabDecisionInput,type BatLabStatus,type BatLabState} from '../bat-lab-transport';
import {screens,type ScreenNode} from './screens';

type Lang='fr'|'ar';
type Phase='review'|'otp'|'refuse';
type Controls={phase:Phase;busy:boolean;blocked:boolean;issued:boolean;code:string;setCode:(v:string)=>void;start:()=>void;refuse:()=>void;back:()=>void;confirm:()=>void;confirmRefusal:()=>void};
type Display={kind:'fixture'}|{kind:'live';state?:BatLabState;url?:string;pending:boolean;controls?:Controls;active?:boolean};
const decisionCopy={
 fr:{title:'Décision BAT · LAB',detail:'Code simulé uniquement. Aucun SMS réel, renouvellement ni fabrication.',uncertain:'Résultat indisponible. Actualisez le statut ; ne répétez pas la décision.',wrong:'Code incorrect. Saisissez le code à nouveau.',otpIntro:'Saisissez le code de test à six chiffres pour confirmer cette version.',otpNotice:'Usage unique · 5 tentatives maximum. Aucun SMS réel en LAB.',otpLabel:'Code de test à 6 chiffres',versionLabel:'Version de la décision'},
 ar:{title:'قرار المعاينة · بيئة الاختبار',detail:'رمز تجريبي فقط. لا رسائل نصية حقيقية ولا تجديد ولا تصنيع.',uncertain:'النتيجة غير متاحة. حدّث الحالة ولا تكرر القرار.',wrong:'الرمز غير صحيح. أدخل الرمز مرة أخرى.',otpIntro:'أدخل رمز الاختبار المكوّن من ستة أرقام لتأكيد هذه النسخة.',otpNotice:'للاستخدام مرة واحدة · 5 محاولات كحد أقصى. لا رسائل حقيقية في بيئة الاختبار.',otpLabel:'رمز اختبار من 6 أرقام',versionLabel:'نسخة القرار'}
};
const mapping:Record<BatLabStatus,string>={waiting:'01-attente',review:'02-revue',approved:'04-approuve',refused:'05-refuse',expired:'06-expire',replaced:'07-remplace',locked:'08-verrouille'};
const closed=new Set<BatLabStatus>(['expired','replaced','locked']);
const copy={fr:{refresh:'Actualiser le statut',loading:'Vérification du statut…',readonly:'LAB en lecture seule : validation, refus, renouvellement et fabrication indisponibles.',alt:'Aperçu PNG vérifié du BAT',noPreview:'Aperçu indisponible pour cet état.',fixture:'MAQUETTE STATIQUE — aucune connexion ni action réelle.'},ar:{refresh:'تحديث الحالة',loading:'جارٍ التحقق من الحالة…',readonly:'بيئة اختبار للقراءة فقط: الموافقة والرفض والتجديد والتصنيع غير متاحة.',alt:'معاينة PNG تم التحقق منها',noPreview:'المعاينة غير متاحة في هذه الحالة.',fixture:'نموذج ثابت — لا اتصال ولا إجراء حقيقي.'}};

function renderNode(n:ScreenNode,key:string,lang:Lang,d:Display):ReactNode {
 if(typeof n==='string')return n;
 const a=n.a??{}, cls=typeof a.className==='string'?a.className.split(/\s+/):[];
 const live=d.kind==='live';
 const controls=live?d.controls:undefined;
 // Never surface a synthetic SVG or fixture case facts in the live surface.
 if(live&&(cls.includes('facts')||cls.includes('statusmeta')||cls.includes('caption')))return null;
 if(controls&&d.kind==='live'&&d.state?.status==='review'){
  if(controls.phase!=='review'&&cls.includes('micro'))return null;
  if(controls.phase==='refuse'&&(n.t==='textarea'||(n.t==='label'&&a.htmlFor==='reason')))return null;
  if(controls.phase==='otp'&&n.t==='label'&&a.htmlFor==='otp')return <label key={key} className="formlabel" htmlFor="otp">{decisionCopy[lang].otpLabel}</label>;
  if(controls.phase==='otp'&&cls.includes('intro'))return <p key={key} className="intro">{decisionCopy[lang].otpIntro}</p>;
  if(controls.phase==='otp'&&cls.includes('notice'))return <div key={key} className="notice">{decisionCopy[lang].otpNotice}</div>;
 }
 if(live&&Object.hasOwn(a,'data-preview')){
  if(d.state?.status!=='review'||!d.url)return null;
  return <div key={key} className="preview" data-preview="verified"><img className="verified-image" src={d.url} alt={copy[lang].alt} /></div>; // eslint-disable-line @next/next/no-img-element
 }
 if(live&&n.t==='section'&&d.state?.status==='approved'&&n.c?.some(x=>typeof x!=='string'&&Object.hasOwn(x.a??{},'data-preview')))return null;
 if(live&&n.t==='bdi'&&n.c?.every(x=>typeof x==='string')&&/^V\d+$/.test(n.c.join('')))return d.state&&!closed.has(d.state.status)?<bdi key={key}>V{String(d.state.version).padStart(2,'0')}</bdi>:null;
 const props:Record<string,unknown>={...a,key};
 // The live toolbar is the only usable control; remove duplicate status-only CTAs.
 if(live&&n.t==='button'&&d.state&&['waiting','approved','refused'].includes(d.state.status))return null;
 if(n.t==='button'||n.t==='input'||n.t==='textarea'||n.t==='fieldset')props.disabled=true;
 if(controls&&d.kind==='live'&&d.state?.status==='review'&&d.url){
  const disabled=controls.busy||controls.blocked;
  if(n.t==='button'){
   const secondary=cls.includes('secondary');
   const action=controls.phase==='review'?(secondary?controls.refuse:controls.start):secondary?controls.back:controls.phase==='otp'?controls.confirm:controls.confirmRefusal;
   const testid=controls.phase==='review'?(secondary?'bat-refuse':'bat-start'):secondary?'bat-back':controls.phase==='otp'?'bat-confirm':'bat-confirm-refusal';
   props.disabled=disabled||(controls.phase==='otp'&&!secondary&&!/^\d{6}$/.test(controls.code));
   props.onClick=action;props['data-testid']=testid;
  }
  if(n.t==='input'&&a.id==='otp'){
   props.disabled=disabled;props.value=controls.code;props.onChange=(e:ChangeEvent<HTMLInputElement>)=>controls.setCode(e.target.value.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)<0x6f0?0x660:0x6f0))).replace(/[^0-9]/g,'').slice(0,6));props['data-testid']='bat-otp';
  }
 }
 if(live&&d.state?.status==='approved'&&cls.includes('layout'))props.className='layout single';
 const children=n.c?.map((x,i)=>renderNode(x,`${key}-${i}`,lang,d))??[];
 if(d.kind==='live'&&d.active&&d.state&&['approved','refused'].includes(d.state.status)&&cls.includes('statebody'))children.push(<p className="muted" data-testid="bat-decision-version" key={`${key}-version`}>{decisionCopy[lang].versionLabel} : <bdi>V{String(d.state.version).padStart(2,'0')}</bdi></p>);
 return createElement(n.t,props,...children);
}
const runtimeCopy={
 fr:{title:'Consultation en lecture seule',detail:'Validation, refus, renouvellement et fabrication indisponibles dans le LAB.',footer:'© PANOKIT · Consultation LAB',privacy:'Aucune opération réelle'},
 ar:{title:'عرض للقراءة فقط',detail:'الموافقة والرفض والتجديد والتصنيع غير متاحة في بيئة الاختبار.',footer:'© PANOKIT · عرض تجريبي',privacy:'لا عمليات حقيقية'}
};
function RuntimeToolbar({lang,pending,refresh,active=false,message}:{lang:Lang;pending:boolean;refresh:()=>void;active?:boolean;message?:string}){
 const label=active?decisionCopy[lang]:runtimeCopy[lang];
 return <section className="runtime-status" aria-label={label.title} data-testid="j08-runtime-toolbar">
  <div className="runtime-inner">
   <div className="runtime-message">
    <svg className="runtime-lock" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>
    <div><strong>{label.title}</strong><p>{label.detail}</p>{message&&<p role="status" data-testid="bat-decision-message">{message}</p>}</div>
   </div>
   <button type="button" className="button secondary runtime-refresh" aria-label={active?copy[lang].refresh:undefined} title={active?copy[lang].refresh:undefined} aria-disabled={pending} onClick={()=>{if(!pending)refresh();}}>
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 11a8 8 0 1 0-2 6"/><path d="M20 4v7h-7"/></svg>{active?<span className="decision-refresh-label">{copy[lang].refresh}</span>:copy[lang].refresh}
   </button>
  </div>
 </section>;
}
function Screen({id,lang,display,runtime,rootRef}:{id:string;lang:Lang;display:Display;runtime?:ReactNode;rootRef?:Ref<HTMLDivElement>}){
 const source=screens[`${id}-${lang}`]??screens[`11-invalide-${lang}`];
 return <div ref={rootRef} className="j08-lab" lang={lang} dir={lang==='ar'?'rtl':'ltr'} data-testid="j08-r2" data-mode={display.kind} data-decision={display.kind==='live'&&display.active?'active':undefined} data-state={display.kind==='live'?(display.pending?'loading':display.state?.status??'unavailable'):id}>
  {display.kind==='fixture'?source.map((node,i)=>renderNode(node,`${id}-${i}`,lang,display)):<>
   {source.filter(n=>typeof n!=='string'&&n.t==='header').map((n,i)=>renderNode(n,`header-${i}`,lang,display))}
   {runtime}
   {display.pending?<main className="shell runtime-pending" role="status" data-testid="j08-pending"><h1>{copy[lang].loading}</h1></main>:source.filter(n=>typeof n!=='string'&&n.t==='main').map((n,i)=>renderNode(n,`${id}-main-${i}`,lang,display))}
   {display.state?.status==='approved'&&<p className="runtime-preview-note">{copy[lang].noPreview}</p>}
   <footer className="footer"><span>{runtimeCopy[lang].footer}</span><span>{runtimeCopy[lang].privacy}</span></footer>
  </>}
 </div>;
}
/** Explicitly separate fixture review. Never import this component into a public page. */
export function BatR2Fixture({id,lang}:{id:string;lang:Lang}){
 return <><p className="j08-fixture-note" lang={lang} dir={lang==='ar'?'rtl':'ltr'}>{copy[lang].fixture}</p><Screen id={id} lang={lang} display={{kind:'fixture'}}/></>;
}
type Result={generation:number;state?:BatLabState;url?:string;expiresAt?:number};
/** Only the existing authenticated loopback broker can supply live state. No mutation API. */
export function BatR2ReadOnly({lang}:{lang:Lang}){return <BatR2Runtime lang={lang}/>;}
/** LAB-only explicit opt-in; never use in a public page. */
export function BatR2DecisionLab({lang}:{lang:Lang}){return <BatR2Runtime lang={lang} active/>;}
type RuntimeTransport={status:typeof readBatLabStatus;preview:typeof readBatLabPreview;decision:typeof submitBatLabDecision};
const loopbackTransport:RuntimeTransport={status:readBatLabStatus,preview:readBatLabPreview,decision:submitBatLabDecision};
/** Synthetic Preview only. The existing loopback exports retain their original transport. */
export function BatR2SyntheticPreview({lang,transport}:{lang:Lang;transport:RuntimeTransport}){return <BatR2Runtime lang={lang} active transport={transport}/>;}
function BatR2Runtime({lang,active=false,transport=loopbackTransport}:{lang:Lang;active?:boolean;transport?:RuntimeTransport}){
 const [generation,setGeneration]=useState(0);
 const [result,setResult]=useState<Result|null>(null);
 const [visible,setVisible]=useState(true);
 const [phase,setPhase]=useState<Phase>('review');
 const [code,setCode]=useState('');
 const [issued,setIssued]=useState(false);
 const [busy,setBusy]=useState(false);
 const [blocked,setBlocked]=useState(false);
 const [message,setMessage]=useState<'wrong'|'uncertain'|undefined>();
 const operation=useRef<AbortController|null>(null);
 const rootRef=useRef<HTMLDivElement>(null);
 const focusIntent=useRef(false);
 const refresh=()=>{if(!operation.current)setGeneration(x=>x+1);};
 useEffect(()=>{
  const invalidate=()=>{if(active){operation.current?.abort();operation.current=null;setBusy(false);setBlocked(true);setCode('');setPhase('review');setMessage('uncertain');}};
  const visibility=()=>{if(document.visibilityState!=='visible')invalidate();setVisible(document.visibilityState==='visible');setGeneration(x=>x+1);};
  const hide=()=>{invalidate();setVisible(false);setGeneration(x=>x+1);};
  const show=()=>{setVisible(document.visibilityState==='visible');setGeneration(x=>x+1);};
  document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',hide);window.addEventListener('pageshow',show);
  return()=>{operation.current?.abort();operation.current=null;document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',hide);window.removeEventListener('pageshow',show);};
 },[active]);
 useEffect(()=>{
  if(!visible)return;
  const controller=new AbortController();let url:string|undefined;
  const run=async()=>{
   const unavailable=()=>{if(!controller.signal.aborted)setResult({generation});};
   try{
    const first=await transport.status(controller.signal);
    if(first.status!=='ok')return unavailable();
    if(first.value.status!=='review'){
     if(!controller.signal.aborted)setResult({generation,state:first.value});return;
    }
    const image=await transport.preview(controller.signal);
    if(image.status!=='ok')return unavailable();
    const bitmap=await createImageBitmap(image.value.blob);try{if(bitmap.width<1||bitmap.height<1||bitmap.width>2048||bitmap.height>2048||bitmap.width*bitmap.height>2_000_000)return unavailable();}finally{bitmap.close();}
    const last=await transport.status(controller.signal);
    if(last.status!=='ok'||controller.signal.aborted)return unavailable();
    if(last.value.version!==first.value.version||last.value.status!=='review'){
     if(last.value.status!=='review')setResult({generation,state:last.value});else unavailable();return;
    }
    url=URL.createObjectURL(image.value.blob);
    if(!controller.signal.aborted)setResult({generation,state:last.value,url,expiresAt:performance.now()+15000});else URL.revokeObjectURL(url);
   }catch{unavailable();}
  };
  // Delay the initial request until React StrictMode's rehearsal cleanup has run.
  const start=window.setTimeout(()=>{void run();},0);
  // Bounded display lifetime; previously delivered pixels cannot be remotely revoked.
  const expiry=window.setTimeout(()=>{if(!operation.current){if(active&&rootRef.current?.contains(document.activeElement)&&document.activeElement?.matches('[data-testid=bat-otp]'))focusIntent.current=true;setGeneration(x=>x+1);}},15000);
  return()=>{controller.abort();window.clearTimeout(start);window.clearTimeout(expiry);if(url)URL.revokeObjectURL(url);};
 },[generation,visible,active,transport]);
 const current=visible&&result?.generation===generation?result:null;
 const pending=visible&&!current;
 const state=current?.state;
 const ready=active&&visible&&!pending&&!busy&&!blocked&&state?.status==='review'&&!!current?.url;
 const valid=()=>ready&&!operation.current&&document.visibilityState==='visible'&&performance.now()<(current?.expiresAt??0);
 const submit=async(input:BatLabDecisionInput)=>{
  if(!valid()||!state)return;
  const controller=new AbortController();operation.current=controller;focusIntent.current=true;setBusy(true);setCode('');setMessage(undefined);
  // A slow or lost acknowledgement is ambiguous; never automatically repeat.
  const timeout=window.setTimeout(()=>controller.abort(),8000);
  try{
   const r=await transport.decision(input,state.version,controller.signal);
   if(operation.current!==controller)return;
   if(r.status!=='ok'||controller.signal.aborted){setBlocked(true);setPhase('review');setMessage('uncertain');}
   else if(r.value.result==='otp-sent'){setIssued(true);setPhase('otp');}
   else if(r.value.result==='wrong'){setMessage('wrong');setPhase('otp');}
   else{setBlocked(true);setPhase('review');}
  }finally{
   window.clearTimeout(timeout);
   if(operation.current===controller){operation.current=null;setBusy(false);setGeneration(x=>x+1);}
  }
 };
 const shownPhase=state?.status==='review'&&!blocked?phase:'review';
 useEffect(()=>{
  if(!active||pending||busy||!focusIntent.current)return;
  const root=rootRef.current,target=(state?.status==='review'&&shownPhase==='otp'?root?.querySelector<HTMLElement>('[data-testid=bat-otp]'):root?.querySelector<HTMLElement>('main h1'));
  if(target){if(target.tagName==='H1')target.tabIndex=-1;target.focus();focusIntent.current=false;}
 },[active,pending,busy,shownPhase,state?.status,generation]);
 const controls:Controls|undefined=active&&state?.status==='review'?{phase:shownPhase,busy,blocked:!ready,issued,code,setCode,start:()=>{if(valid()){if(issued){focusIntent.current=true;setPhase('otp');}else void submit({action:'request-otp'});}},refuse:()=>{if(valid()){focusIntent.current=true;setCode('');setPhase('refuse');}},back:()=>{if(valid()){focusIntent.current=true;setCode('');setMessage(undefined);setPhase('review');}},confirm:()=>{if(valid()&&issued&&/^\d{6}$/.test(code))void submit({action:'confirm',explicit:true,locale:lang,code});},confirmRefusal:()=>{if(valid())void submit({action:'refuse',explicit:true,locale:lang});}}:undefined;
 const id=state?.status==='review'&&active&&shownPhase!=='review'?(shownPhase==='otp'?'03-otp':'14-confirm-refus'):state?mapping[state.status]:'11-invalide';
 return <Screen rootRef={rootRef} id={id} lang={lang} display={{kind:'live',state,url:current?.url,pending,controls,active}} runtime={<RuntimeToolbar lang={lang} pending={pending||busy} refresh={refresh} active={active} message={active&&message?decisionCopy[lang][message]:undefined}/>}/>;

}
