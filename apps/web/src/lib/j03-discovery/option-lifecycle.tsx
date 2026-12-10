'use client';
import * as React from 'react';
import type {Option} from './model-formats';
const copy={fr:{active:'Active',archived:'Archivée',archive:'Archiver l’option',confirm:'Confirmer l’archivage',cancel:'Annuler',save:'Préparer le brouillon LAB',stable:'Identifiant stable',fr:'Nom FR',ar:'Nom AR',confirmText:'L’option reste consultable avec son identifiant et ses liens existants. Elle ne pourra plus être sélectionnée.',blocked:'Si une option archivée est incluse, la nouvelle sélection du format est bloquée jusqu’à correction de sa compatibilité.',history:'Option archivée — définition en lecture seule, identifiant et liens conservés. Les compatibilités LAB restent ajustables.',unsaved:'L’archivage conserve les libellés enregistrés dans cette session, sans appliquer les saisies non validées.'},ar:{active:'نشط',archived:'مؤرشف',archive:'أرشفة الخيار',confirm:'تأكيد الأرشفة',cancel:'إلغاء',save:'إعداد مسودة تجريبية',stable:'معرّف ثابت',fr:'الاسم بالفرنسية',ar:'الاسم بالعربية',confirmText:'يبقى الخيار قابلاً للعرض مع معرّفه وروابطه الحالية. لن يكون قابلاً للاختيار مجدداً.',blocked:'إذا كان الخيار المؤرشف مشمولاً، يُمنع الاختيار الجديد للمقاس حتى تصحيح توافقه.',history:'خيار مؤرشف — التعريف للقراءة فقط مع الحفاظ على المعرّف والروابط. يمكن تعديل التوافق التجريبي.',unsaved:'تحتفظ الأرشفة بالأسماء المحفوظة في هذه الجلسة دون تطبيق المدخلات غير المعتمدة.'}} as const;
type Lang=keyof typeof copy;
export function OptionStateBadge({option,lang}:{option:Option;lang:Lang}){const archived=option.state==='archived';return <span className={'d-optionstate'+(archived?' d-archived':'')} data-testid="option-state">{archived?copy[lang].archived:copy[lang].active}</span>;}
export function ArchiveNotice({lang}:{lang:Lang}){return <p className="d-archivewarning" data-testid="archive-blocked">{copy[lang].blocked}</p>;}
type Props={lang:Lang;option:Option|undefined;create:boolean;version:number;onSave:(option:Option)=>void;onCancel:()=>void;onArchive:(option:Option)=>void};
export class OptionLifecycle extends React.Component<Props,{confirm:boolean}>{
 state={confirm:false};
 private archiveButton:HTMLButtonElement|null=null;
 private cancelButton:HTMLButtonElement|null=null;
 private archivedHeading:HTMLParagraphElement|null=null;
 componentDidUpdate(prev:Props){if(prev.option?.state!=='archived'&&this.props.option?.state==='archived'){this.setState({confirm:false});this.archivedHeading?.focus();}}
 private close(){this.setState({confirm:false},()=>this.archiveButton?.focus());}
 render(){const {lang,option,create,version,onSave,onCancel,onArchive}=this.props,w=copy[lang],archived=!create&&option?.state==='archived',confirm=this.state.confirm&&!archived&&!create;
 const field=(label:string,control:React.ReactNode)=><label className="d-field"><span>{label}</span>{control}</label>;
 return <div className="d-lifecycle" data-testid="option-lifecycle">{!create&&option&&<div className="d-lifecyclehead"><bdi>{option.id}</bdi><OptionStateBadge option={option} lang={lang}/></div>}
 <form key={version} className="d-form" data-testid="option-form" onSubmit={e=>{e.preventDefault();if(archived||confirm)return;const fd=new FormData(e.currentTarget);onSave({id:String(fd.get('id')??''),nameFr:String(fd.get('nameFr')??''),nameAr:String(fd.get('nameAr')??'')});}}>
 {field(w.stable,<input name="id" required readOnly={!create} dir="ltr" defaultValue={create?'test-':option?.id} maxLength={64}/>)}
 <div className="d-fields">{field(w.fr,<input name="nameFr" required readOnly={archived||confirm} dir="ltr" maxLength={160} defaultValue={create?'':option?.nameFr}/>)}{field(w.ar,<input name="nameAr" required readOnly={archived||confirm} dir="rtl" maxLength={160} defaultValue={create?'':option?.nameAr}/>)}</div>
 {!archived&&!confirm&&<div className="d-actions"><button type="button" onClick={onCancel}>{w.cancel}</button><button type="submit" className="d-primary">{w.save}</button></div>}
 </form>
 {archived?<div className="d-archivewarning"><p tabIndex={-1} ref={el=>{this.archivedHeading=el;}} data-testid="archived-notice">{w.history}</p><ArchiveNotice lang={lang}/></div>:!create&&option&&(confirm?<section className="d-archivewarning" aria-label={w.archive} data-testid="archive-confirmation" onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();this.close();}}}><h3>{w.archive}</h3><p>{w.confirmText}</p><p>{w.unsaved}</p><ArchiveNotice lang={lang}/><div className="d-actions"><button type="button" data-testid="archive-cancel" ref={el=>{this.cancelButton=el;}} onClick={()=>this.close()}>{w.cancel}</button><button type="button" className="d-primary" data-testid="archive-confirm" onClick={()=>onArchive({...option,state:'archived'})}>{w.confirm}</button></div></section>:<button type="button" className="d-archivebutton" data-testid="archive-option" ref={el=>{this.archiveButton=el;}} onClick={()=>this.setState({confirm:true},()=>this.cancelButton?.focus())}>{w.archive}</button>)}
 </div>;
 }
}
