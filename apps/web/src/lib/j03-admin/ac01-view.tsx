import {useId} from 'react';
import {FileText,Info,LockKeyhole} from 'lucide-react';
import {groupLabel,fieldLabel,fieldValue} from './field-presentation';
import {evidenceRows,revisionChanges,reviewTiming,type Ac01Projection} from './ac01-projection';
import type {Field,HistoryRow} from './read-model';
type Lang='fr'|'ar';
const copy={
 fr:{title:'Validité et admissibilité',deadline:'Échéance de revue (LAB)',unknown:'Non établie',review:'Revue nécessaire',future:'Échéance non atteinte',admission:'Admissibilité réelle non établie · non commercialisable',evidence:'Applicabilité et pièces manquantes',required:'Obligatoire (fixture LAB)',na:'Non applicable (exclusion synthétique)',unresolved:'Applicabilité à déterminer',missing:'Pièce obligatoire manquante',declared:'Référence déclarée · non vérifiée',absent:'Non renseigné',compare:'Comparaison des révisions',unavailable:'Comparaison non disponible pour ces révisions',before:'Avant',after:'Après',impact:'Impact et dépendances à déterminer. Approbation complète requise ; aucun report automatique.',same:'Aucun changement technique dans cette projection',scope:'Projection technique synthétique uniquement',empty:'Non renseigné'},
 ar:{title:'الصلاحية والأهلية',deadline:'موعد المراجعة التجريبي',unknown:'غير محدد',review:'المراجعة مطلوبة',future:'لم يحل موعد المراجعة',admission:'الأهلية الفعلية غير مثبتة · غير قابل للبيع',evidence:'انطباق الوثائق والوثائق الناقصة',required:'إلزامي (بيانات تجريبية)',na:'غير منطبق (استثناء تجريبي)',unresolved:'الانطباق غير محدد',missing:'وثيقة إلزامية ناقصة',declared:'مرجع مصرح به · غير متحقق منه',absent:'غير محدد',compare:'مقارنة الإصدارات',unavailable:'المقارنة غير متاحة لهذه الإصدارات',before:'قبل',after:'بعد',impact:'يجب تحديد التأثير والتبعيات. يلزم اعتماد الإصدار الكامل؛ لا نقل تلقائي للاعتماد.',same:'لا تغييرات تقنية في هذا العرض',scope:'عرض تقني اصطناعي فقط',empty:'غير محدد'}
} as const;
export function Ac01Validity({lang,projection}:{lang:Lang;projection:Ac01Projection|null}){
 const w=copy[lang],t=reviewTiming(projection),id=useId();
 return <section className="cat-group ac01-block" aria-labelledby={id}><h3 id={id}>{w.title}</h3><div className="ac01-body"><p>{w.deadline}: {projection?.deadline?<bdi dir="ltr">{projection.deadline}</bdi>:w.unknown}</p><p className="ac01-status">{t==='unknown'?w.unknown:t==='review-needed'?w.review:w.future}</p><p>{w.admission}</p></div></section>;
}
export function Ac01Evidence({lang,fields,projection}:{lang:Lang;fields:readonly Field[];projection:Ac01Projection|null}){
 const w=copy[lang];
 return <div className="cat-evidence ac01-evidence" role="group" aria-label={w.evidence}>{evidenceRows(fields,projection).map(r=><article key={r.kind} data-ac01-kind={r.kind}><FileText size={19} aria-hidden/><div><h3>{groupLabel(r.kind,lang)}</h3><p>{r.declared?w.declared:w.absent}</p><p className="ac01-status">{r.requirement==='required'?(r.declared?w.required:w.missing):r.requirement==='not-applicable'?w.na:w.unresolved}</p></div>{r.declared?<Info size={18} aria-hidden/>:<LockKeyhole size={18} aria-hidden/>}</article>)}</div>;
}
export function Ac01History({lang,projection,history}:{lang:Lang;projection:Ac01Projection|null;history:readonly HistoryRow[]}){
 const w=copy[lang],id=useId(),changes=revisionChanges(projection,history),c=projection?.comparison;
 return <section className="cat-group ac01-block" aria-labelledby={id}><h3 id={id}>{w.compare}</h3><div className="ac01-body">{changes===null||!c?<p>{w.unavailable}</p>:<><p>{w.scope} · <bdi dir="ltr">R{c.before.revision} → R{c.after.revision}</bdi></p>{changes.length===0?<p>{w.same}</p>:changes.map(r=><article className="ac01-change" key={r.key}><h4>{groupLabel(r.key.split('.')[0],lang)} · {fieldLabel(r.key,lang)}{r.key.startsWith('bom.')?` · ${r.key.split('.')[1]}`:''}</h4><dl><div><dt>{w.before}</dt><dd><bdi>{r.before===null?w.empty:fieldValue({key:r.key,value:r.before},lang)}</bdi></dd></div><div><dt>{w.after}</dt><dd><bdi>{r.after===null?w.empty:fieldValue({key:r.key,value:r.after},lang)}</bdi></dd></div></dl></article>)}<p>{w.impact}</p></>}</div></section>;
}
