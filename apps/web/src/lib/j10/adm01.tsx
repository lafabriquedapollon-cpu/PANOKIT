"use client";
import {useState,useRef,useEffect,useLayoutEffect,useCallback} from "react";
import {Home,ShoppingCart,Layers,ChartNoAxesColumn,ShieldCheck,LockKeyhole,Database,Wallet,Scale,CalendarDays,AlertTriangle,RefreshCw,Info,ChevronLeft,ChevronRight} from "lucide-react";

type Lang="fr"|"ar";
type Stage="loading"|"ready"|"empty"|"denied"|"unavailable";
type Summary={registeredOrders:number;invoicedHtMinor:string|null;confirmedOrders:number|null;simulatedReceivedTtcMinor:string;receivedTtcMinor:null;reconciliationGaps:number|null;basis:"ORDER_CREATION_COHORT_UTC";financeEvidence:"SYNTHETIC_ONLY";paymentBasis:"GROSS_SIMULATED_NO_REFUNDS"};
type Order={id:string;origin:"PANOKIT_WEB";acceptedMinor:string;simulatedPaidMinor:string;currency:"MAD";contact:null;manufacturable:false};
type Page={items:Order[];nextCursor:string|null};
const words={
 fr:{office:"BACK-OFFICE COMMERCIAL",nav:["Synthèse","Commandes","Catalogue & tarifs","Finance","Accès & audit"],short:["Synthèse","Commandes","Catalogue","Finance","Accès"],title:"Synthèse commerciale",subtitle:"Pilotage des ventes web et du rapprochement",guard:"Fabrication verrouillée",guardSub:"Aucune production réelle · lecture seule",lab:"LAB · SIMULATION",demo:"DONNÉES DE DÉMONSTRATION",demoSub:"Données synthétiques — aucune vente ni transaction réelle.",period:"Période UTC",from:"Du (inclus)",to:"Au (exclu)",apply:"Appliquer",invalid:"Période invalide (1 à 31 jours).",kpi:["CA web facturé HT","Encaissement TTC simulé","Commandes confirmées","Écarts de rapprochement"],notes:["Facturation synthétique","Réel : indisponible","Confirmation simulée","Nombre · non rapproché"],registry:"Registre commercial",registrySub:"Commandes WEB uniquement · MAD TTC",columns:["Référence","Contact","Montant TTC","Paiement simulé","Statut commercial"],masked:"Masqué",na:"Indisponible",unknownStatus:"Statut non renseigné",source:"Sources & limites",sourceText:"Tendances, répartition, marges et comparaisons : données non disponibles.",draft:"Devis hors registre",draftText:"Devis et BAT : données non disponibles.",actions:"Actions à examiner",actionsSub:"Qualification uniquement",reconcile:"Paiements simulés à rapprocher",bat:"BAT : source indisponible",locked:"Fabrication non autorisée",sensitive:"Actions sensibles verrouillées",export:"Export indisponible",foot:"Lecture seule · données synthétiques · pas de production",retry:"Réessayer",next:"Page suivante",previous:"Page précédente",detail:"Détail",close:"Fermer",stages:{loading:"Chargement",ready:"Données disponibles",empty:"Aucune commande",denied:"Accès refusé",unavailable:"Service indisponible"},messages:{loading:"Vérification des accès et récupération des données.",ready:"",empty:"Aucune commande pour cette période vérifiée.",denied:"Vos droits ne permettent pas de consulter ces données.",unavailable:"Les données ne peuvent pas être vérifiées. Aucun montant affiché."}},
 ar:{office:"لوحة الإدارة التجارية",nav:["الملخص","الطلبات","الكتالوج والتسعير","المالية","الصلاحيات والسجل"],short:["الملخص","الطلبات","الكتالوج","المالية","الصلاحيات"],title:"الملخص التجاري",subtitle:"متابعة مبيعات الموقع والمطابقة المالية",guard:"التصنيع مقفل",guardSub:"لا إنتاج فعلي · للقراءة فقط",lab:"LAB · محاكاة",demo:"بيانات توضيحية",demoSub:"بيانات اصطناعية — لا مبيعات ولا معاملات حقيقية.",period:"الفترة بالتوقيت UTC",from:"من (شامل)",to:"إلى (غير شامل)",apply:"تطبيق",invalid:"الفترة غير صالحة (من يوم إلى 31 يوماً).",kpi:["المبيعات المفوترة دون الضريبة","المقبوضات المحاكاة مع الضريبة","الطلبات المؤكدة","حالات عدم المطابقة"],notes:["فوترة توضيحية","الفعلي: غير متاح","تأكيد محاكى","عدد الحالات غير المطابقة"],registry:"السجل التجاري",registrySub:"طلبات الموقع فقط · درهم شامل الضريبة",columns:["المرجع","جهة الاتصال","المبلغ شامل الضريبة","الدفع المحاكى","الحالة التجارية"],masked:"محجوبة",na:"غير متاح",unknownStatus:"الحالة غير محددة",source:"المصادر والحدود",sourceText:"لا تتوفر بيانات الاتجاهات والتوزيع والهوامش والمقارنات.",draft:"عرض سعر خارج السجل",draftText:"بيانات عروض الأسعار والمعاينات غير متاحة.",actions:"إجراءات للمراجعة",actionsSub:"للاختبار فقط",reconcile:"دفعات محاكاة تحتاج إلى مطابقة",bat:"المعاينات: المصدر غير متاح",locked:"التصنيع غير مصرح به",sensitive:"الإجراءات الحساسة مقفلة",export:"التصدير غير متاح",foot:"للقراءة فقط · بيانات اصطناعية · لا إنتاج",retry:"إعادة المحاولة",next:"الصفحة التالية",previous:"الصفحة السابقة",detail:"التفاصيل",close:"إغلاق",stages:{loading:"جار التحميل",ready:"البيانات متاحة",empty:"لا توجد طلبات",denied:"الوصول مرفوض",unavailable:"الخدمة غير متاحة"},messages:{loading:"التحقق من الصلاحيات وجلب البيانات.",ready:"",empty:"لا توجد طلبات في الفترة التي تم التحقق منها.",denied:"لا تسمح صلاحياتك بعرض هذه البيانات.",unavailable:"تعذر التحقق من البيانات. لا يتم عرض أي مبلغ."}}
} as const;
const navIcons=[Home,ShoppingCart,Layers,ChartNoAxesColumn,ShieldCheck],kpiIcons=[Database,Wallet,ShoppingCart,Scale];
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const minor=(x:unknown):x is string=>typeof x==="string"&&/^(0|[1-9][0-9]{0,17})$/.test(x);
const count=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0;
function record(x:unknown):Record<string,unknown>{if(!x||typeof x!=="object"||Array.isArray(x))throw Error("schema");return x as Record<string,unknown>}
function exact(x:Record<string,unknown>,keys:string[]){if(Object.keys(x).sort().join("|")!==keys.sort().join("|"))throw Error("schema")}
function readSummary(v:unknown):Summary{
 const x=record(v);exact(x,["registeredOrders","invoicedHtMinor","confirmedOrders","simulatedReceivedTtcMinor","receivedTtcMinor","reconciliationGaps","basis","financeEvidence","paymentBasis"]);
 if(!count(x.registeredOrders)||!(x.invoicedHtMinor===null||minor(x.invoicedHtMinor))||!(x.confirmedOrders===null||count(x.confirmedOrders))||
 (typeof x.confirmedOrders==="number"&&x.confirmedOrders>x.registeredOrders)||!minor(x.simulatedReceivedTtcMinor)||x.receivedTtcMinor!==null||
 !(x.reconciliationGaps===null||count(x.reconciliationGaps))||x.basis!=="ORDER_CREATION_COHORT_UTC"||x.financeEvidence!=="SYNTHETIC_ONLY"||x.paymentBasis!=="GROSS_SIMULATED_NO_REFUNDS")throw Error("schema");
 return x as unknown as Summary;
}
function readOrder(v:unknown):Order{
 const x=record(v);exact(x,["id","origin","acceptedMinor","simulatedPaidMinor","currency","contact","manufacturable"]);
 if(typeof x.id!=="string"||!uuid.test(x.id)||x.origin!=="PANOKIT_WEB"||!minor(x.acceptedMinor)||!minor(x.simulatedPaidMinor)||
 BigInt(x.simulatedPaidMinor)>BigInt(x.acceptedMinor)||x.currency!=="MAD"||x.contact!==null||x.manufacturable!==false)throw Error("schema");return x as unknown as Order;
}
function readPage(v:unknown):Page{
 const x=record(v);exact(x,["items","nextCursor"]);if(!Array.isArray(x.items)||x.items.length>20||!(x.nextCursor===null||(typeof x.nextCursor==="string"&&uuid.test(x.nextCursor))))throw Error("schema");
 const items=x.items.map(readOrder);if(items.some((r,i)=>i>0&&items[i-1].id>=r.id)||(x.nextCursor!==null&&(items.length!==20||x.nextCursor!==items.at(-1)?.id)))throw Error("schema");
 return {items,nextCursor:x.nextCursor as string|null};
}
class Denied extends Error{}
async function read(path:string,signal:AbortSignal):Promise<unknown>{
 const res=await fetch("/adm-lab/data/"+path,{credentials:"same-origin",cache:"no-store",redirect:"error",signal});
 if(res.status===401||res.status===403)throw new Denied();
 if(!res.ok)throw Error("unavailable");
 const x=record(await res.json());exact(x,["status","scope","manufacturable","data"]);
 if(x.status!=="ok"||x.scope!=="LAB"||x.manufacturable!==false)throw Error("schema");return x.data;
}
const iso=(d:Date)=>d.toISOString().slice(0,10);
function initialPeriod(){const t=new Date();t.setUTCHours(0,0,0,0);t.setUTCDate(t.getUTCDate()+1);const to=iso(t);t.setUTCDate(t.getUTCDate()-30);return {from:iso(t),to}}
function valid(from:string,to:string){
 const d=(x:string)=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(x)||x<"2000-01-01"||x>"2100-01-01")return NaN;const t=Date.parse(x+"T00:00:00Z");return Number.isFinite(t)&&iso(new Date(t))===x?t:NaN};
 const days=(d(to)-d(from))/86400000;return days>=1&&days<=31;
}
function money(x:string|null,na:string){if(x===null)return na;const n=BigInt(x);return (n/BigInt(100)).toString().replace(/\B(?=(\d{3})+(?!\d))/g,"\u202f")+","+(n%BigInt(100)).toString().padStart(2,"0")+" MAD"}
export function Adm01Lab(){
 const [lang,setLang]=useState<Lang>("fr"),w=words[lang];
 const [period,setPeriod]=useState(initialPeriod),[draft,setDraft]=useState(initialPeriod);
 const [state,setState]=useState<Stage>("loading"),[summary,setSummary]=useState<Summary|null>(null),[page,setPage]=useState<Page|null>(null),[selected,setSelected]=useState<Order|null>(null),[history,setHistory]=useState<(string|null)[]>([null]),[error,setError]=useState(false);
 const controller=useRef<AbortController|null>(null),busy=useRef(false),detailTrigger=useRef<HTMLElement|null>(null),detailPanel=useRef<HTMLElement|null>(null),periodDetails=useRef<HTMLDetailsElement|null>(null),periodTrigger=useRef<HTMLElement|null>(null);
 const load=useCallback(async(p:{from:string;to:string},cursor:string|null=null)=>{
  if(busy.current)return;busy.current=true;controller.current?.abort();const c=new AbortController();controller.current=c;
  setState("loading");setSummary(null);setPage(null);setSelected(null);
  try{const q="from="+p.from+"&to="+p.to;
   const s=readSummary(await read("summary?"+q,c.signal));
   const list=readPage(await read("orders?"+q+"&limit=20"+(cursor?"&after="+cursor:""),c.signal));
   if(c.signal.aborted)return;if(s.registeredOrders===0&&list.items.length!==0||s.registeredOrders>0&&!list.items.length&&!cursor)throw Error("changed cohort");
   setSummary(s);setPage(list);setState(s.registeredOrders===0?"empty":"ready");
  }catch(e){if(!c.signal.aborted)setState(e instanceof Denied?"denied":"unavailable")}
  finally{if(controller.current===c)busy.current=false}
 },[]);
 useEffect(()=>{void load(initialPeriod());return()=>{controller.current?.abort();controller.current=null;busy.current=false}},[load]);
 const restoreDetailFocus=useRef(false);
 useLayoutEffect(()=>{
  if(selected){detailPanel.current?.focus();return}
  if(restoreDetailFocus.current){restoreDetailFocus.current=false;const trigger=detailTrigger.current;if(trigger?.isConnected)trigger.focus()}
 },[selected]);
 const open=async(id:string,el:HTMLElement)=>{
  if(busy.current)return;busy.current=true;const c=new AbortController();controller.current=c;detailTrigger.current=el;
  try{const data=readOrder(await read("orders/"+id,c.signal));if(data.id!==id)throw Error("schema");if(!c.signal.aborted){setSelected(data)}}
  catch(e){if(!c.signal.aborted){setSummary(null);setPage(null);setSelected(null);setState(e instanceof Denied?"denied":"unavailable")}}
  finally{if(controller.current===c)busy.current=false}
 };
 const close=()=>{restoreDetailFocus.current=true;setSelected(null)};
 const apply=(e:React.FormEvent)=>{e.preventDefault();if(!valid(draft.from,draft.to)){setError(true);return}if(busy.current)return;setError(false);setPeriod(draft);setHistory([null]);if(periodDetails.current)periodDetails.current.open=false;periodTrigger.current?.focus();void load(draft)};
 const values=summary?[money(summary.invoicedHtMinor,w.na),money(summary.simulatedReceivedTtcMinor,w.na),summary.confirmedOrders===null?w.na:String(summary.confirmedOrders),summary.reconciliationGaps===null?w.na:String(summary.reconciliationGaps)]:["—","—","—","—"];
 const langControl=<div className="adm-lang" role="group" aria-label={lang==="fr"?"Langue":"اللغة"}>{(["fr","ar"] as const).map(x=><button key={x} type="button" aria-pressed={lang===x} onClick={()=>setLang(x)}>{x.toUpperCase()}</button>)}</div>;
 const nav=(mobile:boolean)=><nav aria-label={lang==="fr"?"Navigation commerciale":"التنقل التجاري"} className={mobile?"adm-bottom":"adm-nav"}>{navIcons.map((I,i)=><button key={i} type="button" disabled={i!==0} aria-current={i===0?"page":undefined} onClick={()=>window.scrollTo({top:0})}><I aria-hidden size={21}/><span>{(mobile?w.short:w.nav)[i]}</span>{i!==0&&!mobile&&<LockKeyhole aria-hidden size={13}/>}</button>)}</nav>;
 const brand=<div className="adm-brand" aria-label="PANOKIT"><span>PANOKIT</span><i aria-hidden/></div>;
 const defaultPeriod=initialPeriod(),periodLabel=period.from===defaultPeriod.from&&period.to===defaultPeriod.to?(lang==="fr"?"30 derniers jours":"آخر 30 يوماً"):period.from+" → "+period.to;
 const periodControl=<details ref={periodDetails} className="adm-periodwrap"><summary ref={periodTrigger}><CalendarDays aria-hidden size={18}/><span><small>{w.period}</small><bdi dir={periodLabel.includes(" → ")?"ltr":"auto"}>{periodLabel}</bdi></span><span className="adm-chevron" aria-hidden>⌄</span></summary><form className="adm-period" onSubmit={apply}><label>{w.from}<input type="date" value={draft.from} onChange={e=>setDraft(v=>({...v,from:e.target.value}))} min="2000-01-01" max="2100-01-01" required/></label><label>{w.to}<input type="date" value={draft.to} onChange={e=>setDraft(v=>({...v,to:e.target.value}))} min="2000-01-01" max="2100-01-01" required/></label><button type="submit" disabled={state==="loading"}>{w.apply}</button>{error&&<p role="alert">{w.invalid}</p>}</form></details>;
 const renderOrder=(o:Order)=>[<bdi key="id" dir="ltr" className="adm-id" title={o.id}>{o.id.slice(0,8)}…{o.id.slice(-4)}</bdi>,<span key="contact">{w.masked}</span>,<bdi key="accepted" dir="ltr">{money(o.acceptedMinor,w.na)}</bdi>,<bdi key="paid" dir="ltr">{money(o.simulatedPaidMinor,w.na)}</bdi>,<span key="status">{w.unknownStatus}</span>];
 return <div className="adm01" lang={lang} dir={lang==="ar"?"rtl":"ltr"} data-testid="adm01" data-stage={state}>
  <aside className="adm-sidebar">{brand}<small>{w.office}</small>{nav(false)}<div className="adm-sidefoot"><strong>LAB</strong><h3>{w.guard}</h3><p>{w.guardSub}</p></div></aside>
  <div className="adm-mobilebrand">{brand}{langControl}</div>
  <main className="adm-main">
   <header className="adm-top"><div className="adm-intro"><div className="adm-eyebrow">ADM-01 · PANOKIT</div><h1>{w.title}</h1><p>{w.subtitle}</p></div><div className="adm-topcontrols">{periodControl}<div className="adm-desktoplang">{langControl}</div></div></header>
   <section className="adm-guard"><LockKeyhole aria-hidden/><div><strong>{w.guard}</strong><p>{w.guardSub}</p></div><b>{w.lab}</b></section>
   <section className="adm-demo"><Info aria-hidden size={18}/><strong>{w.demo}</strong><span>{w.demoSub}</span></section>
   <section className="adm-kpis" aria-label={w.title}>{!summary&&<p className="adm-kpi-state" data-testid="adm-kpi-state" role="status"><Info aria-hidden size={16}/><span>{w.stages[state]} · {w.na}</span></p>}{kpiIcons.map((I,i)=><article key={i} className="adm-card adm-kpi"><div><span className="adm-ico"><I aria-hidden size={21}/></span><strong>{w.kpi[i]}</strong></div><bdi className="adm-value" dir={summary?"ltr":"auto"} data-testid={"adm-kpi-"+i} aria-label={!summary?w.na:undefined}>{values[i]}</bdi>{summary&&<small>{w.notes[i]}</small>}</article>)}</section>
   <div className="adm-grid">
    <div className="adm-col"><section className="adm-card adm-register"><div className="adm-panelhead"><div><h2>{w.registry}</h2><p>{w.registrySub}</p></div><ShoppingCart aria-hidden/></div>
    {state==="ready"&&page?<><table className="adm-table"><thead><tr>{w.columns.map(c=><th scope="col" key={c}>{c}</th>)}<th scope="col">{w.detail}</th></tr></thead><tbody>{page.items.map(o=><tr key={o.id}>{renderOrder(o).map((child:React.ReactNode,i:number)=><td key={i}>{child}</td>)}<td><button type="button" onClick={e=>void open(o.id,e.currentTarget)}>{w.detail}</button></td></tr>)}</tbody></table><div className="adm-mobileorders">{page.items.map(o=><article key={o.id} className="adm-ordercard"><bdi dir="ltr" title={o.id}>{o.id.slice(0,8)}…{o.id.slice(-4)}</bdi><span>{w.columns[1]} : {w.masked}</span><strong><bdi dir="ltr">{money(o.acceptedMinor,w.na)}</bdi></strong><span>{w.columns[3]} : <bdi dir="ltr">{money(o.simulatedPaidMinor,w.na)}</bdi></span><span className="adm-order-status">{w.unknownStatus}</span><button type="button" onClick={e=>void open(o.id,e.currentTarget)}>{w.detail}</button></article>)}</div><div className="adm-pagecontrols"><button type="button" disabled={history.length===1} onClick={()=>{if(busy.current)return;const h=history.slice(0,-1);setHistory(h);void load(period,h.at(-1)??null)}}><ChevronLeft aria-hidden size={16}/>{w.previous}</button><button type="button" disabled={!page.nextCursor} onClick={()=>{if(busy.current||!page.nextCursor)return;setHistory(h=>[...h,page.nextCursor]);void load(period,page.nextCursor)}}>{w.next}<ChevronRight aria-hidden size={16}/></button></div></>:<div className="adm-state" data-testid="adm-state" role={state==="denied"||state==="unavailable"?"alert":"status"}><h3>{w.stages[state]}</h3><p>{w.messages[state]}</p>{state!=="loading"&&<button type="button" onClick={()=>{setHistory([null]);void load(period)}}><RefreshCw aria-hidden size={16}/>{w.retry}</button>}</div>}
    {selected&&<section className="adm-detail" aria-label={w.detail} ref={detailPanel} tabIndex={-1} onKeyDown={e=>{if(e.key==="Escape")close()}}><h3>{w.detail}</h3><bdi dir="ltr">{selected.id}</bdi><p>{w.columns[2]} : <bdi dir="ltr">{money(selected.acceptedMinor,w.na)}</bdi></p><p>{w.columns[3]} : <bdi dir="ltr">{money(selected.simulatedPaidMinor,w.na)}</bdi></p><p>{w.masked} · PANOKIT_WEB</p><button type="button" onClick={close}>{w.close}</button></section>}
    <div className="adm-draft"><h3>{w.draft}</h3><p>{w.draftText}</p></div></section><section className="adm-card adm-sources"><Info aria-hidden/><div><h3>{w.source}</h3><p>{w.sourceText}</p></div></section></div>
    <div className="adm-col"><section className="adm-card"><div className="adm-panelhead"><div><h2>{w.actions}</h2><p>{w.actionsSub}</p></div><AlertTriangle aria-hidden/></div><div className="adm-actions"><div><strong>{summary?.reconciliationGaps??"—"}</strong>{w.reconcile}</div><div><Info aria-hidden size={18}/>{w.bat}</div><div><LockKeyhole aria-hidden size={18}/>{w.locked}</div></div></section><section className="adm-card adm-sources"><ShieldCheck aria-hidden/><div><h3>{w.sensitive}</h3><p>{w.export}</p></div></section></div>
   </div><footer className="adm-foot">{w.foot}<span>ADM-01 · R3.1 · LAB</span></footer>
  </main>{nav(true)}
 </div>
}
