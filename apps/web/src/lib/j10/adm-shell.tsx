"use client";
import type {ReactNode,FocusEventHandler} from "react";
import {Home,ShoppingCart,Layers,ChartNoAxesColumn,ShieldCheck,LockKeyhole} from "lucide-react";
export type AdmLang="fr"|"ar";
const icons=[Home,ShoppingCart,Layers,ChartNoAxesColumn,ShieldCheck];
const labels={
 fr:{office:"BACK-OFFICE COMMERCIAL",nav:["Synthèse","Commandes","Catalogue & tarifs","Finance","Accès & audit"],short:["Synthèse","Commandes","Catalogue","Finance","Accès"],navigation:"Navigation commerciale",guard:"Fabrication verrouillée",sub:"Aucune production réelle · lecture seule",language:"Langue"},
 ar:{office:"لوحة الإدارة التجارية",nav:["الملخص","الطلبات","الكتالوج والتسعير","المالية","الصلاحيات والسجل"],short:["الملخص","الطلبات","الكتالوج","المالية","الصلاحيات"],navigation:"التنقل التجاري",guard:"التصنيع غير متاح",sub:"لا إنتاج فعلي · للقراءة فقط",language:"اللغة"}
} as const;
export function AdmLanguage({lang,onChange}:{lang:AdmLang;onChange:(v:AdmLang)=>void}){
 return <div className="adm-lang" role="group" aria-label={labels[lang].language}>{(["fr","ar"] as const).map(x=><button key={x} type="button" aria-pressed={lang===x} onClick={()=>onChange(x)}>{x.toUpperCase()}</button>)}</div>;
}
function Brand(){return <div className="adm-brand"><span>PANOKIT</span><i aria-hidden/></div>;}
export function AdmShell({lang,onLanguage,active,onActive,children,className="",stage,testId,onMainFocus}:{lang:AdmLang;onLanguage:(v:AdmLang)=>void;active:0|2;onActive:()=>void;children:ReactNode;className?:string;stage?:string;testId?:string;onMainFocus?:FocusEventHandler<HTMLElement>}){
 const w=labels[lang];
 const nav=(mobile:boolean)=><nav aria-label={w.navigation} className={mobile?"adm-bottom":"adm-nav"}>{icons.map((Icon,i)=><button key={i} type="button" disabled={i!==active} aria-current={i===active?"page":undefined} onClick={onActive}><Icon aria-hidden size={21}/><span>{(mobile?w.short:w.nav)[i]}</span>{i!==active&&!mobile&&<LockKeyhole aria-hidden size={13}/>}</button>)}</nav>;
 return <div className={["adm01",className].filter(Boolean).join(" ")} lang={lang} dir={lang==="ar"?"rtl":"ltr"} data-testid={testId} data-stage={stage}>
  <aside className="adm-sidebar"><Brand/><small>{w.office}</small>{nav(false)}<div className="adm-sidefoot"><strong>LAB</strong><h3>{w.guard}</h3><p>{w.sub}</p></div></aside>
  <div className="adm-mobilebrand"><Brand/><AdmLanguage lang={lang} onChange={onLanguage}/></div>
  <main className="adm-main" onFocusCapture={onMainFocus}>{children}</main>{nav(true)}
 </div>;
}
