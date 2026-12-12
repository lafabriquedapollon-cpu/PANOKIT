"use client";

import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import Link from "next/link";
import "./studio.css";
import "./studio-dental.css";
import "./studio-liberal.css";
import { LiberalSign } from "./studio-liberal";
import { LIBERAL_PROFESSIONS, isLiberalModel, liberalDefinition, liberalModelsFor, type LiberalModel, type LiberalProfession } from "./studio-liberal-models";
import { liberalFace, liberalActivityMissing, liberalFields, type LiberalIdentity } from "./studio-liberal-layout";
import { splitPreservingText } from "./studio-text";
import { DentalSign } from "./studio-dental";
import { MedicalSign } from "./studio-medical";
import { MEDICAL_MODELS, isMedicalModel, type MedicalModel } from "./studio-medical-models";
import { DENTAL_MODELS, dentalNeedsAdaptation, type DentalModel } from "./studio-dental-models";
import PriceReview from "../prix-livraison/price-review";
import type { LabReviewProps } from "../../lab/j07/guest-checkout";

import {Sign,tr,nameNeedsAdaptation,COLOR_PRESETS,TEMPLATES,PALETTE_LABELS,MAX_LOGO_BYTES,type StudioLanguage,type Template,type View,type ColorPreset,type SignColors} from "./studio-renderer";

const EMPTY_LIBERAL_OPTIONS={activityFr:"",activityAr:"",detail:"",detail2:"",phone:"",email:"",website:""};

export default function StudioClient({initialLang="fr",labReview:LabReview}:{initialLang?:StudioLanguage;labReview?:ComponentType<LabReviewProps>}) {
  const [lang,setLang]=useState<StudioLanguage>(initialLang);
  const [review,setReview]=useState(false);
  const openedReview=useRef(false);
  useEffect(()=>{if(!review&&openedReview.current){document.getElementById("studio-price-review")?.focus();}},[review]);
  const t=(key:string)=>tr(lang,key);
  const [name,setName]=useState(""), [activity,setActivity]=useState(""), [phone,setPhone]=useState(""), [slogan,setSlogan]=useState("");
  const [logo,setLogo]=useState<string|null>(null), [logoFileName,setLogoFileName]=useState(""), [logoError,setLogoError]=useState(""), [logoPending,setLogoPending]=useState(false);
  const logoEpoch=useRef(0), fileInput=useRef<HTMLInputElement>(null);
  const [template,setTemplate]=useState<Template>(1), [view,setView]=useState<View>("jour");
  const [professionalModel,setDentalModel]=useState<DentalModel|MedicalModel|LiberalModel|null>(null);
  const medicalModel=isMedicalModel(professionalModel)?professionalModel:null;
  const liberalModel=isLiberalModel(professionalModel)?professionalModel:null;
  const dentalModel=professionalModel&&!isMedicalModel(professionalModel)&&!isLiberalModel(professionalModel)?professionalModel:null;
  const liberalProfession=liberalModel?liberalDefinition(liberalModel).profession:null;
  const [dentalFr,setDentalFr]=useState(""),[dentalAr,setDentalAr]=useState("");
  const [dentalSymbol,setDentalSymbol]=useState(true);
  const dentalData=useMemo(()=>({fr:dentalFr,ar:dentalAr,logo,symbol:dentalSymbol}),[dentalFr,dentalAr,logo,dentalSymbol]);
  const dentalText=(fr:string,ar:string)=>lang==="ar"?ar:fr;
  const [liberalOptionsByProfession,setLiberalOptionsByProfession]=useState<Partial<Record<LiberalProfession,{activityFr:string;activityAr:string;detail:string;detail2:string;phone:string;email:string;website:string}>>>({});
  const liberalOptions=liberalProfession?liberalOptionsByProfession[liberalProfession]??EMPTY_LIBERAL_OPTIONS:EMPTY_LIBERAL_OPTIONS;
  function setLiberalOptions(update:(old:typeof EMPTY_LIBERAL_OPTIONS)=>typeof EMPTY_LIBERAL_OPTIONS){if(liberalProfession)setLiberalOptionsByProfession(old=>({...old,[liberalProfession]:update(old[liberalProfession]??EMPTY_LIBERAL_OPTIONS)}));}
  const liberalData:LiberalIdentity=useMemo(()=>({...dentalData,...liberalOptions}),[dentalData,liberalOptions]);
  const liberalOptionLabels={detail:["Mention complémentaire","بيان إضافي"],detail2:["Deuxième mention","بيان إضافي ثانٍ"],phone:["Téléphone","الهاتف"],email:["E-mail","البريد الإلكتروني"],website:["Site web","الموقع الإلكتروني"]} as const;
  const missingActivity=liberalModel?liberalActivityMissing(liberalModel,liberalData):false;
  const [paletteId,setPaletteId]=useState<ColorPreset["id"]>("vert");
  const preset=COLOR_PRESETS.find(item=>item.id===paletteId)??COLOR_PRESETS[0];
  const [customColors,setCustomColors]=useState<{board:string;lettering:string;accent:string}|null>(null);
  const colors=customColors??{board:preset.board,lettering:preset.lettering,accent:preset.accent};
  const palette:SignColors={...colors,night:customColors?colors.board:preset.night};
  const data=useMemo(()=>({name,activity,phone,slogan,logo}),[name,activity,phone,slogan,logo]);
  const warning=liberalModel?liberalFace(liberalModel,liberalData,lang).adapt:professionalModel?dentalNeedsAdaptation(dentalData):nameNeedsAdaptation(name);
  const displayedName=professionalModel?[dentalFr,dentalAr].filter(v=>v.trim()).join(" · "):name;
  useEffect(()=>{
    const root=document.documentElement, oldLang=root.lang, oldDir=root.dir;
    root.lang=lang;root.dir=lang==="ar"?"rtl":"ltr";
    return()=>{root.lang=oldLang;root.dir=oldDir;};
  },[lang]);
  useEffect(()=>()=>{logoEpoch.current+=1},[]);
  function changeLanguage(next:StudioLanguage) {
    setLang(next);
    const url=new URL(window.location.href);url.searchParams.set("lang",next);
    window.history.replaceState(null,"",url);
  }
  function selectPreset(id:ColorPreset["id"]){setPaletteId(id);setCustomColors(null);}
  function updateColor(key:"board"|"lettering"|"accent",value:string){
    if(!/^#[0-9a-fA-F]{6}$/.test(value))return;
    setCustomColors(previous=>({...previous??{board:preset.board,lettering:preset.lettering,accent:preset.accent},[key]:value}));
  }
  function removeLogo(){
    logoEpoch.current+=1;setLogo(null);setLogoFileName("");setLogoError("");setLogoPending(false);
    if(fileInput.current)fileInput.current.value="";
  }
  async function onLogo(file?:File){
    if(!file)return;
    const epoch=++logoEpoch.current;
    setLogoError("");setLogoPending(false);
    const reject=(message:string)=>{if(epoch===logoEpoch.current){setLogoError(message);setLogoPending(false);if(fileInput.current)fileInput.current.value="";}};
    if(!["image/png","image/jpeg"].includes(file.type)||file.size===0||file.size>MAX_LOGO_BYTES){reject("Logo refusé : PNG ou JPEG uniquement, 2 Mo maximum.");return;}
    setLogoPending(true);
    try{
      const bytes=new Uint8Array(await file.slice(0,8).arrayBuffer());
      const png=bytes.length===8&&[137,80,78,71,13,10,26,10].every((byte,i)=>byte===bytes[i]);
      const jpeg=bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
      if((file.type==="image/png"&&!png)||(file.type==="image/jpeg"&&!jpeg))throw Error("signature");
      const url=await new Promise<string>((resolve,rejectRead)=>{const reader=new FileReader();reader.onload=()=>typeof reader.result==="string"?resolve(reader.result):rejectRead(Error("read"));reader.onerror=()=>rejectRead(Error("read"));reader.readAsDataURL(file);});
      const img=new Image();img.src=url;await img.decode();
      if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth>4096||img.naturalHeight>4096)throw Error("size");
      if(epoch!==logoEpoch.current)return;
      setLogo(url);setLogoFileName(file.name);if(!professionalModel)setTemplate(2);setLogoPending(false);
    }catch{reject("Logo invalide ou dimensions excessives ; aucun nouveau logo appliqué.");}
  }
  // No public route, environment flag or URL parameter supplies this component; only the isolated CI harness.
  if(review&&!professionalModel&&LabReview)return <LabReview configuration={{data,template,view,palette,lang,defaultBoard:paletteId==="vert"&&!customColors}} lang={lang} onLanguage={changeLanguage} onBack={()=>setReview(false)} preview={<Sign data={data} template={template} view={view} palette={palette} lang={lang} defaultBoard={paletteId==="vert"&&!customColors}/>}/>;
  if(review&&!professionalModel)return <PriceReview lang={lang} onLanguage={changeLanguage} onBack={()=>setReview(false)} preview={<Sign data={data} template={template} view={view} palette={palette} lang={lang} defaultBoard={paletteId==="vert"&&!customColors}/>} name={name} needsAdaptation={warning} />;
  return <main className="studio-page" lang={lang} dir={lang==="ar"?"rtl":"ltr"}>
    <header className="studio-header"><Link href={lang==="ar"?"/ar":"/"} className="brand studio-brand">PANOKIT</Link><div className="nav studio-header-actions"><Link href={"/catalogue/enseignes/lumineuses?lang="+lang} className="back studio-back"><span aria-hidden="true">{lang==="ar"?"→":"←"}</span><span>{t("Catalogue")}</span></Link><div className="lang studio-language" role="group" aria-label="Langue / اللغة"><button type="button" aria-pressed={lang==="fr"} onClick={()=>changeLanguage("fr")}>FR</button><button type="button" aria-pressed={lang==="ar"} onClick={()=>changeLanguage("ar")}>العربية</button></div></div></header>
    <div className="studio-shell"><div className="studio-heading"><p className="eyebrow">{t("CATALOGUE / CAISSON LUMINEUX / STUDIO")}</p><h1>{t("Imaginez votre")} <span>{t("enseigne.")}</span></h1><p className="intro">{t("Composez votre caisson rectangulaire. Aperçu indicatif, formats à confirmer.")}</p></div>
    <div className="layout studio-layout">
      <section className="card identity studio-fields" aria-label={t("Informations de l'enseigne")}><div className="kicker">{t("01 / IDENTITÉ")}</div><h2>{t("Votre identité")}</h2>{professionalModel?<>
        <label htmlFor="studio-dental-fr">{liberalModel?dentalText("Nom professionnel — alphabet latin","الاسم المهني بالحروف اللاتينية"):dentalText("Nom du praticien — alphabet latin","اسم الطبيب بالحروف اللاتينية")}</label>
        <input className="field" id="studio-dental-fr" value={dentalFr} onChange={e=>setDentalFr(e.target.value)} maxLength={240} dir="auto" required={!dentalAr.trim()} aria-required={!dentalAr.trim()}/>
        <label htmlFor="studio-dental-ar">{liberalModel?dentalText("Nom professionnel — arabe","الاسم المهني بالعربية"):dentalText("Nom du praticien — arabe","اسم الطبيب بالعربية")}</label>
        <input className="field" id="studio-dental-ar" value={dentalAr} onChange={e=>setDentalAr(e.target.value)} maxLength={240} dir="auto" required={!dentalFr.trim()} aria-required={!dentalFr.trim()}/>
        <p className="hint">{dentalText("Au moins un nom exact. Les deux versions restent indépendantes.","أدخل اسماً واحداً على الأقل. النسختان مستقلتان.")}</p>
        {liberalProfession==="AUT"&&<div className="studio-liberal-fields">
          <label htmlFor="studio-liberal-activity-fr">{dentalText("Activité à préciser — alphabet latin","النشاط المطلوب تحديده بالحروف اللاتينية")}</label>
          <input className="field" id="studio-liberal-activity-fr" dir="auto" maxLength={80} value={liberalOptions.activityFr} onChange={e=>setLiberalOptions(old=>({...old,activityFr:e.target.value}))} required={!liberalOptions.activityAr.trim()} aria-required={!liberalOptions.activityAr.trim()}/>
          <label htmlFor="studio-liberal-activity-ar">{dentalText("Activité à préciser — arabe","النشاط المطلوب تحديده بالعربية")}</label>
          <input className="field" id="studio-liberal-activity-ar" dir="auto" maxLength={80} value={liberalOptions.activityAr} onChange={e=>setLiberalOptions(old=>({...old,activityAr:e.target.value}))} required={!liberalOptions.activityFr.trim()} aria-required={!liberalOptions.activityFr.trim()}/>
          <p className="hint">{dentalText("Une activité exacte est obligatoire pour cette catégorie.","يجب تحديد نشاط دقيق لهذه الفئة.")}</p>
        </div>}
      </>:<><label htmlFor="studio-name">{t("Nom commercial")} <span aria-hidden="true">*</span></label><textarea className="field" id="studio-name" value={name} onChange={e=>setName(e.target.value)} rows={1} maxLength={240} placeholder={t("Nom exact de votre établissement")} dir="auto" required aria-required="true"/><p className="hint">{t("Seul le nom commercial est obligatoire.")}</p></>}</section>
      <section className="card preview studio-preview" aria-label={t("Prévisualisation")}><div className="previewhead studio-preview-head"><h2>{t("Votre aperçu")}</h2><span className="status">{t("Indicatif · non BAT")}</span></div>
        <div className="tabs studio-views" role="group" aria-label={t("Mode de présentation")}>{(["plat","jour","nuit"] as const).map(v=><button type="button" key={v} className={"tab"+(view===v?" sel":"")} aria-pressed={view===v} onClick={()=>setView(v)}>{t(v==="plat"?"À plat":v==="jour"?"Façade jour":"Façade nuit")}</button>)}</div>
        <div className="scene studio-main-sign-scroll" tabIndex={0} role="region" aria-label={t("Prévisualisation")}>
          {liberalModel?<LiberalSign model={liberalModel} data={liberalData} view={view} lang={lang}/>:medicalModel?<MedicalSign model={medicalModel} data={dentalData} view={view} lang={lang}/>:dentalModel?<DentalSign model={dentalModel} data={dentalData} view={view} lang={lang}/>:<Sign data={data} template={template} view={view} palette={palette} lang={lang} defaultBoard={paletteId==="vert"&&!customColors}/>}
        </div>
        <p className="caption studio-caption">{t("Façade illustrative. Éclairage non mesuré ; aucune promesse de fabrication.")}</p>
        {warning&&<><p className="statecallout studio-warning" role="alert">{liberalModel?dentalText("Nom ou mention à adapter : vérification humaine nécessaire. Les données saisies restent dans les champs.","الاسم أو البيان يحتاج إلى مراجعة يدوية. تبقى البيانات المدخلة محفوظة في الحقول."):t("Le nom dépasse la zone recommandée : vérification humaine nécessaire avant tout BAT. Le texte original est conservé dans le champ.")}</p><p className="original studio-original"><b>{t("Nom saisi intégralement :")}</b> <span dir="auto">{displayedName}</span></p></>}
        {!warning&&displayedName.trim()&&<p className="hint studio-original"><b>{t("Nom saisi intégralement :")}</b> <span dir="auto">{displayedName}</span></p>}
        {missingActivity&&<p className="hint" role="status">{dentalText("Précisez l’activité avant de valider l’aperçu.","حدد النشاط قبل مراجعة المعاينة.")}</p>}
        {!warning&&!missingActivity&&displayedName.trim()&&<p className="hint" role="status">{t("Aperçu indicatif prêt à vérifier.")}</p>}
        {!professionalModel&&(activity||phone)&&splitPreservingText(name).length!==1&&<p className="hint">{t("Les informations secondaires ne sont pas toutes représentées lorsque le nom occupe la zone disponible.")}</p>}
        {!professionalModel&&slogan.trim()&&<p className="caption">{t("Slogan enregistré mais non représenté dans cet aperçu :")} <span dir="auto">{slogan}</span></p>}
        <div className="studio-dental-switch" role="group" aria-label={dentalText("Bibliothèque de modèles","مكتبة النماذج")}>
          <button type="button" aria-pressed={!professionalModel} disabled={logoPending} onClick={()=>setDentalModel(null)}>{dentalText("Compositions générales","تنسيقات عامة")}</button>
          <button type="button" aria-pressed={!!dentalModel} disabled={logoPending} onClick={()=>setDentalModel(dentalModel??DENTAL_MODELS[0].id)}>{dentalText("Chirurgien-dentiste","طبيب الأسنان")}</button>
          <button type="button" aria-pressed={!!medicalModel} disabled={logoPending} onClick={()=>setDentalModel(medicalModel??MEDICAL_MODELS[0].id)}>{dentalText("Médecin","طبيب")}</button>
        </div>
        <label className="studio-liberal-select" htmlFor="studio-liberal-profession"><span>{dentalText("Autres professions","مهن أخرى")}</span>
          <select id="studio-liberal-profession" value={liberalProfession??""} disabled={logoPending} onChange={e=>{const p=LIBERAL_PROFESSIONS.find(item=>item.id===e.target.value);setDentalModel(p?liberalModelsFor(p.id)[0].id:null);}}>
            <option value="">{dentalText("Choisir une profession","اختر مهنة")}</option>
            {LIBERAL_PROFESSIONS.map(p=><option key={p.id} value={p.id}>{p[lang]}</option>)}
          </select>
        </label>
        {liberalModel&&liberalProfession?<div className="choices studio-dental-library"><div className="sub"><h3>{LIBERAL_PROFESSIONS.find(p=>p.id===liberalProfession)?.[lang]}</h3><small>{dentalText("4 modèles","4 نماذج")}</small></div>
          <div className="studio-dental-grid" role="group" aria-label={dentalText("Choisir un modèle professionnel","اختر نموذجاً مهنياً")}>
            {liberalModelsFor(liberalProfession).map(m=><button key={m.id} type="button" className={"tile studio-dental-tile"+(liberalModel===m.id?" selected":"")} data-liberal-choice={m.id} aria-pressed={liberalModel===m.id} disabled={logoPending} onClick={()=>setDentalModel(m.id)}><LiberalSign model={m.id} data={liberalData} view="plat" lang={lang} thumb/><span className="tilelabel">{m[lang]}</span></button>)}
          </div><p className="hint">{dentalText("Compositions V7R4. Aperçu indicatif : les mentions, symboles et formats restent soumis à vérification.","تنسيقات V7R4. معاينة توضيحية: تخضع البيانات والرموز والمقاسات للمراجعة.")}</p>
        </div>:medicalModel?<div className="choices studio-dental-library"><div className="sub"><h3>{dentalText("Enseignes médicales","لافتات طبية")}</h3><small>{t("4 modèles")}</small></div><div className="studio-dental-grid" role="group" aria-label={dentalText("Choisir un modèle médical","اختر نموذجاً طبياً")}>{MEDICAL_MODELS.map(m=><button key={m.id} type="button" className={"tile studio-dental-tile"+(medicalModel===m.id?" selected":"")} data-medical-choice={m.id} aria-pressed={medicalModel===m.id} onClick={()=>setDentalModel(m.id)}><MedicalSign model={m.id} data={dentalData} view="plat" lang={lang} thumb/><span className="tilelabel">{m[lang]}</span></button>)}</div><p className="hint">{dentalText("Palette et composition prédéfinies. Aucun prix ni fabrication autorisés.","الألوان والتنسيق محددان مسبقاً. لا سعر ولا تصنيع معتمدان.")}</p></div>:dentalModel?<div className="choices studio-dental-library"><div className="sub"><h3>{dentalText("Enseignes dentaires","لافتات طب الأسنان")}</h3><small>{t("4 modèles")}</small></div>
          <div className="studio-dental-grid" role="group" aria-label={dentalText("Choisir un modèle dentaire","اختر نموذجاً لطب الأسنان")}>
            {DENTAL_MODELS.map(m=><button key={m.id} type="button" className={"tile studio-dental-tile"+(dentalModel===m.id?" selected":"")} data-dental-choice={m.id} aria-pressed={dentalModel===m.id} onClick={()=>setDentalModel(m.id)}><DentalSign model={m.id} data={dentalData} view="plat" lang={lang} thumb/><span className="tilelabel">{m[lang]}</span></button>)}
          </div><p className="hint">{dentalText("Palette et composition prédéfinies. Aucun prix ni fabrication autorisés.","الألوان والتنسيق محددان مسبقاً. لا سعر ولا تصنيع معتمدان.")}</p>
        </div>:<><div className="choices"><div className="sub"><h3>{t("Choisissez une composition")}</h3><small>{t("4 modèles")}</small></div><div className="templates studio-templates" role="group" aria-label={t("Choisissez une composition")}>{([1,2,3,4] as const).map(i=><button type="button" key={i} className={"tile studio-template"+(template===i?" selected":"")} aria-pressed={template===i} onClick={()=>setTemplate(i)}><Sign data={data} template={i} view="plat" palette={palette} lang={lang} thumb/><span className="tilelabel">{t(TEMPLATES[i-1][0])}</span><small>{t(TEMPLATES[i-1][1])}</small></button>)}</div></div>
        <fieldset className="palette studio-palette" aria-label={t("Couleur de l'enseigne")}><legend>{t("Ambiance couleur")}</legend><div className="swatches studio-palette-options">{COLOR_PRESETS.map((p,i)=><button key={p.id} type="button" className={"swatch studio-palette-option"+(!customColors&&paletteId===p.id?" selected":"")} aria-pressed={!customColors&&paletteId===p.id} onClick={()=>selectPreset(p.id)}><span className="dot" aria-hidden="true" style={{background:p.board}}/><span>{t(PALETTE_LABELS[i])}</span></button>)}</div></fieldset>
        </>}<details className="assistpanel"><summary>{t("Aide à la composition")}</summary><p>{professionalModel?dentalText("Choisissez un modèle, saisissez les noms exacts et vérifiez la lisibilité des deux langues.","اختر النموذج وأدخل الأسماء بدقة وتحقق من وضوح اللغتين."):t("Saisissez le nom exact, comparez les quatre compositions et vérifiez le texte et les couleurs. Toute adaptation nécessite une vérification humaine avant BAT.")}</p><p className="hint">{t("Aide fondée sur des règles, sans modification automatique du nom ou du logo.")}</p></details>
      </section>
      <section className="card options studio-options-panel"><div className="kicker">{t("02 / OPTIONS")}</div><h2>{t("Informations facultatives")}</h2>
        <details id="studio-logo-panel"><summary className="rowline"><span>{t("Ajouter un logo · PNG/JPEG")}</span><span className="plus" aria-hidden="true"/></summary><div className="statepanel"><label htmlFor="studio-logo">{t("Logo facultatif — PNG/JPEG, 2 Mo max.")}</label><input ref={fileInput} id="studio-logo" className="studio-upload-input" type="file" accept="image/png,image/jpeg" onChange={e=>void onLogo(e.target.files?.[0])}/><span className="studio-upload-name" dir="auto" aria-live="polite">{logoFileName||t("Aucun fichier sélectionné")}</span>{logoPending&&<p role="status" className="hint">{t("Vérification du fichier…")}</p>}{logo&&<><button type="button" className="studio-text-button" onClick={removeLogo}>{t("Retirer le logo")}</button><p className="statecallout">{t("Qualité du logo à vérifier avant BAT.")}</p></>}{logoError&&<p role="alert" className="statecallout reject studio-warning">{t(logoError)}</p>}</div></details>
        {liberalModel?<>
          <div className="statepanel studio-dental-symbol"><label><input type="checkbox" checked={dentalSymbol} onChange={e=>setDentalSymbol(e.target.checked)} disabled={!!logo}/>{dentalText("Afficher l’emblème graphique indicatif","عرض الرمز البصري التوضيحي")}</label><p className="hint">{dentalText("Aucun emblème officiel n’est fourni. Un logo importé doit être autorisé. Sans zone dédiée, le logo ajoute une zone latérale à vérifier.","لا نوفر أي رمز رسمي. يجب أن يكون الشعار المستورد مرخصاً. عند غياب مكان مخصص للشعار، تضاف مساحة جانبية تستلزم المراجعة.")}</p></div>
          {liberalFields(liberalModel).some(field=>field!=="activity")&&<details className="studio-liberal-fields"><summary className="rowline"><span>{dentalText("Mentions facultatives du modèle","بيانات النموذج الاختيارية")}</span><span className="plus" aria-hidden="true"/></summary><div className="statepanel">{liberalFields(liberalModel).filter(field=>field!=="activity").map(field=><div key={field}><label htmlFor={"studio-liberal-"+field}>{liberalOptionLabels[field][lang==="ar"?1:0]}</label><input className="field" id={"studio-liberal-"+field} dir={field==="phone"||field==="email"||field==="website"?"ltr":"auto"} maxLength={80} value={liberalOptions[field]} onChange={e=>setLiberalOptions(old=>({...old,[field]:e.target.value}))}/></div>)}<p className="hint">{dentalText("Saisissez uniquement des mentions exactes et autorisées. Les autres champs ne sont pas affichés.","أدخل فقط البيانات الصحيحة والمسموح بها. لا تعرض الحقول الأخرى.")}</p></div></details>}
        </>:professionalModel?<div className="statepanel studio-dental-symbol"><label><input type="checkbox" checked={dentalSymbol} onChange={e=>setDentalSymbol(e.target.checked)} disabled={!!logo}/>{medicalModel?dentalText("Afficher le symbole médical indicatif (sous réserve d’autorisation)","عرض الرمز الطبي التوضيحي (رهناً بالترخيص)"):dentalText("Afficher le symbole dentaire indicatif (sous réserve d'autorisation)","عرض رمز الأسنان التوضيحي (رهناً بالترخيص)")}</label><p className="hint">{dentalText("Le logo importé remplace le symbole. Le titre professionnel reste prédéfini.","الشعار المستورد يحل محل الرمز. الصفة المهنية محددة مسبقاً.")}</p></div>:<><details id="studio-info-panel"><summary className="rowline"><span>{t("Activité, téléphone et slogan")}</span><span className="plus" aria-hidden="true"/></summary><div className="statepanel"><label htmlFor="studio-activity">{t("Activité (facultatif)")}</label><input className="field" id="studio-activity" value={activity} onChange={e=>setActivity(e.target.value)} maxLength={80} dir="auto"/><label htmlFor="studio-phone">{t("Téléphone (facultatif)")}</label><input className="field" id="studio-phone" value={phone} onChange={e=>setPhone(e.target.value)} maxLength={40} dir="ltr"/><label htmlFor="studio-slogan">{t("Slogan (facultatif)")}</label><input className="field" id="studio-slogan" value={slogan} onChange={e=>setSlogan(e.target.value)} maxLength={100} dir="auto"/></div></details>
        <details id="studio-colors-panel"><summary className="rowline"><span>{t("Personnaliser les trois couleurs")}</span><span className="plus" aria-hidden="true"/></summary><div className="statepanel colorspec studio-custom-colors">{([["board","Fond de l'enseigne"],["lettering","Lettres"],["accent","Éclairage / accents illustratifs"]] as const).map(([key,label])=><label key={key} htmlFor={"studio-color-"+key}>{t(label)}<span><input id={"studio-color-"+key} type="color" value={colors[key]} onChange={e=>updateColor(key,e.target.value)}/><output>{colors[key].toUpperCase()}</output></span></label>)}{customColors&&<button type="button" className="studio-color-reset" onClick={()=>setCustomColors(null)}>{t("Revenir au modèle ")}{t(preset.label)}</button>}<p className="hint">{t("Personnalisation indicative : teintes, matériaux et éclairage réels à confirmer avec l’atelier avant fabrication.")}</p></div></details>
      </>} </section>
      <section className="card gate studio-gate"><strong>{t("Vérification industrielle requise")}</strong><p className="hint">{t("Formats, prix, devis, commande et export sont indisponibles tant que les données usine ne sont pas homologuées.")}</p><button type="button" disabled aria-label={t("Demander un devis — indisponible")} className="disabled">{t("Devis indisponible")}</button>{professionalModel?<p className="hint" data-dental-hold={dentalModel?"true":undefined} data-medical-hold={medicalModel?"true":undefined} data-liberal-hold={liberalModel?"true":undefined}>{liberalModel?dentalText("Modèle professionnel en qualification : revue réglementaire et industrielle requise. Aucun devis, commande ni export.","نموذج مهني قيد التحقق: يلزم التحقق التنظيمي والصناعي. لا عرض سعر ولا طلب ولا تصدير."):medicalModel?dentalText("Modèle médical en qualification : revue réglementaire et industrielle requise. Aucun devis ni export.","نموذج طبي قيد التحقق: يلزم التحقق التنظيمي والصناعي. لا عرض سعر ولا تصدير."):dentalText("Modèle dentaire en qualification : revue réglementaire et industrielle requise. Aucun devis ni export.","نموذج أسنان قيد التحقق: يلزم التحقق التنظيمي والصناعي. لا عرض سعر ولا تصدير.")}</p>:<Link id="studio-price-review" className="studio-price-review-link" href={"/prix-livraison?lang="+lang} onClick={e=>{if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();if(logoPending)return;openedReview.current=true;setReview(true);}} aria-disabled={logoPending}>{lang==="ar"?"الاطلاع على شروط السعر والتوصيل — دون طلب":"Consulter prix et livraison — sans commande"}</Link>}</section>
    </div><p className="foot">{t("PANOKIT · Aperçu indicatif · Non BAT")}</p></div>
  </main>;
}
