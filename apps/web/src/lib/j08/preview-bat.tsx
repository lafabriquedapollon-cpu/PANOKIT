'use client';
import {useMemo,useState} from 'react';
import {BatR2SyntheticPreview} from './r2/bat-r2';
import {createSyntheticTransport,fetchSyntheticPreview,TEST_CODE,type Scenario} from './synthetic-preview';
const scenarios:Scenario[]=['review','waiting','expired','replaced','locked','unavailable'];
const labels={fr:['À valider','En attente','Expiré','Remplacé','Verrouillé','Indisponible'],ar:['للموافقة','قيد الانتظار','منتهي','مستبدل','مقفل','غير متاح']};
function PreviewSession({lang,scenario}:{lang:'fr'|'ar';scenario:Scenario}){
 const transport=useMemo(()=>createSyntheticTransport(scenario,fetchSyntheticPreview),[scenario]);
 return <BatR2SyntheticPreview lang={lang} transport={transport}/>;
}
export default function PreviewBat({lang}:{lang:'fr'|'ar'}){
 const [scenario,setScenario]=useState<Scenario>('review'),[reset,setReset]=useState(0);
 return <div lang={lang} dir={lang==='ar'?'rtl':'ltr'}>
  <aside aria-label="TEST_ONLY" style={{padding:'12px 16px',background:'#fff1e3',color:'#713500',borderBottom:'1px solid #a74300',display:'flex',flexWrap:'wrap',gap:12,alignItems:'center'}}>
   <strong>TEST_ONLY · {lang==='fr'?'Simulation sans données réelles':'محاكاة دون بيانات حقيقية'}</strong>
   <span>{lang==='fr'?'Code fictif :':'رمز تجريبي:'} <bdi>{TEST_CODE}</bdi></span>
   <label>{lang==='fr'?'Scénario':'السيناريو'} <select data-testid="preview-scenario" value={scenario} onChange={e=>{setScenario(e.target.value as Scenario);setReset(n=>n+1);}}>{scenarios.map((s,i)=><option key={s} value={s}>{labels[lang][i]}</option>)}</select></label>
   <button type="button" data-testid="preview-reset" onClick={()=>setReset(n=>n+1)}>{lang==='fr'?'Réinitialiser':'إعادة تعيين'}</button>
   <a href="/preview/bat?lang=fr" lang="fr">FR</a> / <a href="/preview/bat?lang=ar" lang="ar">AR</a>
   <span>{lang==='fr'?'Aucune identité, aucun SMS, aucune fabrication. Les décisions sont perdues au rechargement.':'لا هوية ولا رسائل ولا تصنيع. تُفقد القرارات عند إعادة التحميل.'}</span>
  </aside>
  <PreviewSession key={scenario+':'+reset} lang={lang} scenario={scenario}/>
 </div>;
}
