"use client";
import {useEffect,useId,useRef,useState,type FocusEvent} from 'react';
import {LatestRead,parseList,parseDetail,parseHistory,validQuery,type LabReadPort,type Summary,type Detail,type HistoryRow,type Page,type State,type Reason,type Section,type Result} from './read-model';
import {AdmShell,AdmLanguage} from '../j10/adm-shell';
import {Layers,Ruler,FileText,Wallet,ShieldCheck,History,LockKeyhole,Info,Package,ChevronDown} from 'lucide-react';
import {fieldLabel,fieldValue,groupLabel,groupFields} from './field-presentation';
import {parseAc01} from './ac01-projection';
import {Ac01Validity,Ac01Evidence,Ac01History} from './ac01-view';
import './ac01-style.css';
import '../j10/adm01.css';
import './catalogue-lab.css';
import {ReviewPanel} from './review-panel';
import type {LabReviewPort,ReviewReason} from './review-contract';
import {DraftEditor} from './draft-editor';
import type {LabDraftPort} from './draft-contract';
import {DiscoveryCatalogueLab} from '../j03-discovery/discovery-lab';
import type {DiscoveryFixture} from '../j03-discovery/discovery-session';
const copy={fr:{title:'Catalogue & tarifs',lab:'LAB · DONNÉES SYNTHÉTIQUES UNIQUEMENT',guard:'Aucune publication, vente ou fabrication réelle',tabs:['Produits','Formats','Fiche industrielle','Tarification','Validation','Historique'],sections:['Synthèse','Technique','Coûts usine','Justificatifs'],product:'Caisson lumineux rectangulaire · périmètre pilote',query:'Identifiant du format',search:'Rechercher',all:'Tous les états',states:{draft:'Brouillon',submitted:'Soumis',approved:'Approuvé',rejected:'Rejeté',withdrawn:'Retiré'},loading:'Chargement',empty:'Aucun résultat vérifié',select:'Sélectionner un format',next:'Suivant',previous:'Précédent',reload:'Recharger',unavailable:'Indisponible',denied:'Accès refusé',invalid:'Demande invalide',missing:'Introuvable',conflict:'Révision modifiée — relire la liste',pricing:'Tarification J06 non raccordée. Aucun prix de vente vérifié.',action:'Actions de modification et de validation indisponibles',readonly:'Lecture seule',revision:'Révision',sequence:'Séquence',format:'Format',status:'État',none:'Non renseigné',language:'Langue'},ar:{title:'الكتالوج والتسعير',lab:'LAB · بيانات اصطناعية فقط',guard:'لا نشر أو بيع أو تصنيع فعلي',tabs:['المنتجات','المقاسات','الملف الصناعي','التسعير','المراجعة','السجل'],sections:['ملخص','المواصفات التقنية','تكلفة المصنع','المستندات'],product:'لافتة صندوقية مضيئة مستطيلة · نطاق تجريبي',query:'معرّف المقاس',search:'بحث',all:'جميع الحالات',states:{draft:'مسودة',submitted:'مُرسل للمراجعة',approved:'معتمد',rejected:'مرفوض',withdrawn:'مسحوب'},loading:'جار التحميل',empty:'لا نتائج مؤكدة',select:'اختر مقاساً',next:'التالي',previous:'السابق',reload:'إعادة التحميل',unavailable:'غير متاح',denied:'الوصول مرفوض',invalid:'طلب غير صالح',missing:'غير موجود',conflict:'تغير الإصدار — أعد تحميل القائمة',pricing:'نظام التسعير غير مرتبط بعد. لا سعر بيع مؤكد.',action:'إجراءات التعديل والمراجعة غير متاحة',readonly:'للقراءة فقط',revision:'الإصدار',sequence:'التسلسل',format:'المقاس',status:'الحالة',none:'غير محدد',language:'اللغة'}} as const;
const sections:Section[]=['summary','technical','commercial','evidence'];
const states:State[]=['draft','submitted','approved','rejected','withdrawn'];
/** Native focus scrolling can treat a fixed footer as transparent. Only
 * reveal a keyboard-focused control when it would enter that footer's space. */
function revealCatalogueFocus(event:FocusEvent<HTMLElement>){
 const target=event.target;
 if(!(target instanceof HTMLElement)||!target.matches(':focus-visible'))return;
 const nav=event.currentTarget.closest('.catlab')?.querySelector<HTMLElement>('.adm-bottom');
 if(!nav||getComputedStyle(nav).position!=='fixed')return;
 const bar=nav.getBoundingClientRect(),control=target.getBoundingClientRect();
 if(bar.height<=0||bar.top>=window.innerHeight||control.width<=0||control.height<=0)return;
 if(control.right<=bar.left||control.left>=bar.right)return;
 if(control.bottom+8>bar.top)target.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
}
/** LAB host must inject synthetic port; no default transport or credentials. */
export function CatalogueAdminLab({port,draftPort,reviewPort,ac01Fixture,discoveryFixture}:{port:LabReadPort;draftPort?:LabDraftPort;reviewPort?:LabReviewPort;ac01Fixture?:unknown;discoveryFixture?:DiscoveryFixture}){
 const [lang,setLang]=useState<'fr'|'ar'>('fr'),[tab,setTab]=useState(1),[section,setSection]=useState<Section>('summary');const w=copy[lang];
 const [reviewNotice,setReviewNotice]=useState<{port:LabReviewPort;result:ReviewReason|'saved'}|null>(null);
 const [editing,setEditing]=useState<{port:LabDraftPort;id:string}|null>(null);
 const [query,setQuery]=useState(''),[applied,setApplied]=useState(''),[filter,setFilter]=useState<State|null>(null),[cursor,setCursor]=useState<string|null>(null),[trail,setTrail]=useState<(string|null)[]>([]);
 const [listRead,setListRead]=useState<{port:LabReadPort;key:string;result:Result<Page<Summary>>}|null>(null);
 const [selection,setSelection]=useState<{port:LabReadPort;key:string;summary:Summary}|null>(null);
 const [detailRead,setDetailRead]=useState<{port:LabReadPort;key:string;detail:Detail|null;history:Page<HistoryRow>|null}|null>(null);
 const [hc,setHc]=useState<string|null>(null),[ht,setHt]=useState<(string|null)[]>([]),[reload,setReload]=useState(0),[detailEpoch,setDetailEpoch]=useState(0);
 const listGate=useRef(new LatestRead()),detailGate=useRef(new LatestRead());
 const listKey=JSON.stringify([cursor,applied,filter,reload]);
 const currentList=listRead?.port===port&&listRead.key===listKey?listRead.result:null;
 const list=currentList?.ok?currentList.value:null;
 const error=currentList&&!currentList.ok?currentList.reason:null;
 const selected=list&&selection?.port===port&&selection.key===listKey?selection.summary:null;
 const detailKey=JSON.stringify([listKey,selected?.formatId,selected?.sequence,tab,section,hc,detailEpoch]);
 const currentDetail=detailRead?.port===port&&detailRead.key===detailKey?detailRead:null;
 const detail=currentDetail?.detail??null,history=currentDetail?.history??null;
 // Explicit TEST_ONLY fixture; never request extra data or infer an admission.
 const ac01=selected&&currentDetail?parseAc01(ac01Fixture,selected):null;
 const listLoading=currentList===null,detailLoading=!!selected&&(tab===2||tab===4||tab===5)&&!currentDetail;
 const loading=listLoading||detailLoading;
 useEffect(()=>{const g=listGate.current;void g.run(()=>port.list({limit:20,cursor,query:applied,state:filter}),parseList,result=>setListRead({port,key:listKey,result}));return()=>g.cancel();},[port,cursor,applied,filter,listKey]);
 useEffect(()=>{if(!selected||!(tab===2||tab===4||tab===5))return;const g=detailGate.current;const clear=(reason:Reason)=>{setListRead({port,key:listKey,result:{ok:false,reason}});setDetailRead(null);setSelection(null);};if(tab===5){void g.run(()=>port.history(selected.formatId,{limit:20,cursor:hc}),parseHistory,r=>{if(r.ok)setDetailRead({port,key:detailKey,history:r.value,detail:null});else clear(r.reason);});}else{const wanted=tab===4?'summary':section;void g.run(()=>port.detail(selected.formatId,wanted),x=>parseDetail(x,selected,wanted),r=>{if(r.ok)setDetailRead({port,key:detailKey,detail:r.value,history:null});else clear(r.reason);});}return()=>g.cancel();},[port,selected,tab,section,hc,listKey,detailKey]);
 function resetDetail(){detailGate.current.cancel();setDetailRead(null);setHc(null);setHt([]);setDetailEpoch(n=>n+1);}
 function navigate(i:number){if(i===tab)return;resetDetail();setTab(i);}
 function choose(s:Summary){setReviewNotice(null);resetDetail();setSelection({port,key:listKey,summary:s});setTab(2);setSection('summary');}
 function resetList(){listGate.current.cancel();setListRead(null);setSelection(null);resetDetail();}
 function refresh(){resetList();setCursor(null);setTrail([]);setReload(n=>n+1);}
 const status=loading?w.loading:error?w[error]:null;
 const icons=[Layers,Ruler,FileText,Wallet,ShieldCheck,History];
 const fr=lang==='fr';
 const descriptions=fr?['Périmètre industriel du pilote','Consulter les formats et révisions','Caractéristiques et preuves de la révision','Conditions commerciales non raccordées',reviewPort?'Décisions industrielles de test':'Décisions industrielles en lecture seule','Traçabilité des événements']:['النطاق الصناعي التجريبي','عرض المقاسات والإصدارات','خصائص الإصدار والوثائق','الشروط التجارية غير متصلة',reviewPort?'القرارات الصناعية التجريبية':'القرارات الصناعية للقراءة فقط','تتبع الأحداث'];
 const editor=editing&&editing.port===draftPort?editing:null;
 const discovery=tab===0&&discoveryFixture!==undefined?discoveryFixture:null;
 const sectionId=useId();
 const sheetView=!!selected&&(tab===2||tab===4||tab===5);
 const nav=<nav className={'catmobile cat-tabs'+(sheetView?' cat-sheet-tabs':'')} aria-label={w.title}>{w.tabs.map((t,i)=>{const Icon=icons[i];return <button type="button" key={i} aria-current={tab===i?'page':undefined} onClick={()=>navigate(i)}><Icon size={17} aria-hidden/>{t}</button>})}</nav>;
 return <AdmShell lang={lang} onLanguage={setLang} active={2} onActive={()=>{if(!editor)navigate(0)}} className="catlab" testId="cat-admin" onMainFocus={revealCatalogueFocus}>
 <header className="adm-top"><div className="adm-intro"><div className="adm-eyebrow">CAT-ADM-0{tab+1} · PANOKIT</div><h1>{w.title}</h1><p>{discovery?(fr?'Référentiel de découverte · familles, modèles et formats':'مرجع الاستكشاف · الفئات والنماذج والمقاسات'):descriptions[tab]}</p></div><div className="adm-desktoplang"><AdmLanguage lang={lang} onChange={setLang}/></div></header>
 <section className="adm-guard"><LockKeyhole aria-hidden/><div><strong>{w.guard}</strong><p>{discovery?(fr?'Saisie descriptive LAB en mémoire uniquement':'إدخال وصفي تجريبي في الذاكرة فقط'):draftPort?(fr?'Saisie LAB uniquement':'إدخال تجريبي فقط'):w.readonly}</p></div><b>LAB</b></section><section className="adm-demo"><Info size={18} aria-hidden/><strong>{w.lab}</strong></section>
 {editor?<DraftEditor port={editor.port} lang={lang} initialId={editor.id} onClose={()=>setEditing(null)} onSaved={refresh}/>:<>{!sheetView&&nav}{discovery?<div className="catpanel"><DiscoveryCatalogueLab lang={lang} fixture={discovery}/></div>:<section className={'adm-card catpanel'+(sheetView?' cat-sheet':'')}><div className="adm-panelhead"><div>{sheetView&&<span className="cat-sheet-kicker">{w.tabs[1]} / {w.tabs[2]}</span>}<h2>{sheetView?w.product:w.tabs[tab]}</h2><p>{descriptions[tab]}</p></div><Package aria-hidden size={22}/></div><div className="catcontent">{status&&<p role={error?'alert':'status'}>{status} {error&&<button type="button" onClick={refresh}>{w.reload}</button>}</p>}
 {tab===0&&<article className="cat-product"><span className="adm-ico"><Layers aria-hidden/></span><div><h3>{w.product}</h3><p>{fr?'Qualification industrielle uniquement. Aucun format commercial actif.':'التأهيل الصناعي فقط. لا مقاس تجاري نشط.'}</p></div><button type="button" onClick={()=>navigate(1)}>{w.tabs[1]}</button></article>}
 {tab===1&&<>{draftPort&&!loading&&!error&&<button className="draft-start" type="button" onClick={()=>setEditing({port:draftPort,id:''})}>{fr?'Créer un brouillon LAB':'إنشاء مسودة تجريبية'}</button>}<form className="catfilters" onSubmit={e=>{e.preventDefault();if(validQuery(query)){setApplied(query);refresh();}}}><label>{w.query}<input maxLength={64} value={query} onChange={e=>setQuery(e.target.value)} pattern="[a-z0-9-]*"/></label><label>{w.status}<select value={filter??''} onChange={e=>{setFilter((e.target.value||null) as State|null);refresh();}}><option value="">{w.all}</option>{states.map(s=><option key={s} value={s}>{w.states[s]}</option>)}</select></label><button type="submit" disabled={loading||!validQuery(query)}>{w.search}</button></form>{!loading&&!error&&list?.items.length===0&&<p>{w.empty}</p>}<div className="catrows">{!loading&&!error&&list?.items.map(s=><button type="button" key={s.formatId} onClick={()=>choose(s)}><bdi dir="ltr">{s.formatId}</bdi><span className="cat-rowmeta"><span className="cat-state">{w.states[s.state]}</span> {w.revision} {s.revision}</span></button>)}</div><div className="catpager"><button type="button" disabled={loading||!trail.length} onClick={()=>{resetList();setCursor(trail.at(-1)??null);setTrail(t=>t.slice(0,-1));}}>{w.previous}</button><button type="button" disabled={loading||!list?.nextCursor} onClick={()=>{if(list?.nextCursor){resetList();setTrail(t=>[...t,cursor]);setCursor(list.nextCursor);}}}>{w.next}</button></div></>}
 {(tab===2||tab===4||tab===5)&&!selected&&!loading&&!error&&<button type="button" onClick={()=>navigate(1)}>{w.select}</button>}
 {selected&&!loading&&!error&&((tab===2||tab===4)&&detail!==null||tab===5&&history!==null)&&<div className="cat-sheet-heading"><p className="catcontext"><bdi dir="ltr">{selected.formatId}</bdi>{tab!==5&&<> · {w.revision} {selected.revision} · <span className="cat-state">{w.states[selected.state]}</span></>}</p></div>}
 {sheetView&&nav}
 {tab===2&&selected&&<>{draftPort&&!loading&&!error&&selected.state!=='submitted'&&<button className="draft-start" type="button" onClick={()=>setEditing({port:draftPort,id:selected.formatId})}>{fr?'Modifier le brouillon LAB':'تعديل المسودة التجريبية'}</button>}<div className="catsections cat-sheet-sections">{sections.map((s,i)=><div className="cat-sheet-section" key={s}><button type="button" aria-expanded={section===s} aria-controls={sectionId+'-'+s} onClick={()=>{if(s===section)return;resetDetail();setSection(s);}}><span>{w.sections[i]}</span><ChevronDown size={18} aria-hidden/></button><div id={sectionId+'-'+s} hidden={section!==s}>{section===s&&detail&&!loading&&!error&&<div className="cat-details">{section==='summary'?<><div className="cat-summary"><span className="cat-state">{w.states[detail.summary.state]}</span><p>{w.revision} {detail.summary.revision} · {w.sequence} {detail.summary.sequence}</p><p>{fr?'Non commercialisable dans ce LAB':'غير قابل للبيع في هذا المختبر'}</p></div><Ac01Validity lang={lang} projection={ac01}/></>:section==='evidence'?<><p className="cat-note">{fr?'Références déclarées uniquement ; aucune pièce authentifiée ni téléchargement.':'مراجع مصرح بها فقط؛ لا وثائق مصادق عليها ولا تنزيل.'}</p><Ac01Evidence lang={lang} fields={detail.fields} projection={ac01}/></>:<>{groupFields(detail.fields).map(g=><section className="cat-group" key={g.key}><h3>{groupLabel(g.key.split('.')[0],lang)}{g.key.startsWith('bom.')?' · '+g.key.split('.')[1]:''}</h3><dl>{g.fields.map(f=><div key={f.key}><dt>{fieldLabel(f.key,lang)}</dt><dd><bdi>{fieldValue(f,lang)}</bdi></dd></div>)}</dl></section>)}{!detail.fields.length&&<p>{w.none}</p>}</>}</div>}</div></div>)}</div></>}
 {tab===3&&<p>{w.pricing}</p>}{tab===4&&<>{reviewNotice?.port===reviewPort&&reviewNotice&&<p role={reviewNotice.result==='saved'?'status':'alert'}>{reviewNotice.result==='saved'?(fr?'Décision enregistrée en mémoire — sélectionner à nouveau le format':'تم تسجيل القرار في الذاكرة — اختر المقاس مجدداً'):w[reviewNotice.result==='unverified'?'invalid':reviewNotice.result]}</p>}{reviewPort&&selected&&detail&&!loading&&!error?<ReviewPanel key={selected.formatId+':'+selected.sequence} port={reviewPort} selected={selected} lang={lang} onInvalidate={result=>{setReviewNotice({port:reviewPort,result});refresh();}}/>:<p>{w.action}</p>}</>}
 {tab===5&&history&&!loading&&!error&&<><div className="catrows">{history.items.map(h=><article key={h.sequence}>{w.sequence} {h.sequence} · {w.revision} {h.revision} · {w.states[h.state]}</article>)}</div>{!history.items.length&&<p>{w.empty}</p>}<Ac01History lang={lang} projection={ac01} history={history.items}/><div className="catpager"><button type="button" disabled={!ht.length} onClick={()=>{detailGate.current.cancel();setDetailRead(null);setHc(ht.at(-1)??null);setDetailEpoch(n=>n+1);setHt(t=>t.slice(0,-1));}}>{w.previous}</button><button type="button" disabled={!history.nextCursor} onClick={()=>{detailGate.current.cancel();setDetailRead(null);setHt(t=>[...t,hc]);setHc(history.nextCursor);setDetailEpoch(n=>n+1);}}>{w.next}</button></div></>}
 </div></section>}</>}<footer className="adm-foot"><span>{discovery?(fr?'Modifications en mémoire · publication verrouillée':'تغييرات في الذاكرة · النشر مقفل'):reviewPort?(fr?'Décisions LAB uniquement · publication verrouillée':'قرارات تجريبية فقط · النشر مقفل'):draftPort?(fr?'Validation et publication verrouillées':'المراجعة والنشر مقفلان'):w.action}</span><span>CAT-ADM · LAB · R6</span></footer></AdmShell>;
}
