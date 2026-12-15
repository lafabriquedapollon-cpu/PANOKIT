"use client";

import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import Link from "next/link";
import "./studio.css";
import "./studio-dental.css";
import { splitPreservingText } from "./studio-text";
import { DentalSign } from "./studio-dental";
import { MedicalSign } from "./studio-medical";
import { BakerySign } from "./studio-bakery";
import { BAKERY_MODEL, BAKERY_MODELS, BAKERY_MENTIONS, bakeryNeedsAdaptation, isBakeryModel, isBakeryMention, type BakeryModel, type BakeryMention } from "./studio-bakery-models";
import { SIGNATURE_MODEL, signatureLayout, measureSignatureText, type SignatureLayout } from "./studio-bakery-signature";
import { PATISSERIE_MODEL, patisserieLayout, measurePatisserieText, type PatisserieLayout } from "./studio-bakery-patisserie";
import "./studio-bakery.css";
import { MEDICAL_MODELS, isMedicalModel, type MedicalModel } from "./studio-medical-models";
import { DENTAL_MODELS, dentalNeedsAdaptation, type DentalModel } from "./studio-dental-models";
import PriceReview from "../prix-livraison/price-review";
import type { LabReviewProps } from "../../lab/j07/guest-checkout";

import {Sign,tr,nameNeedsAdaptation,COLOR_PRESETS,TEMPLATES,PALETTE_LABELS,MAX_LOGO_BYTES,type StudioLanguage,type Template,type View,type ColorPreset,type SignColors} from "./studio-renderer";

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
  const [professionalModel,setDentalModel]=useState<DentalModel|MedicalModel|BakeryModel|null>(null);
  const medicalModel=isMedicalModel(professionalModel)?professionalModel:null;
  const dentalModel=professionalModel&&!isMedicalModel(professionalModel)&&!isBakeryModel(professionalModel)?professionalModel:null;
  const bakeryModel=isBakeryModel(professionalModel)?professionalModel:null;
  const [bakeryFr,setBakeryFr]=useState(""),[bakeryAr,setBakeryAr]=useState("");
  const [bakerySymbol,setBakerySymbol]=useState(true),[bakeryMention,setBakeryMention]=useState<BakeryMention>("both");
  const [bakeryCatalogue,setBakeryCatalogue]=useState(true);
  const bakeryData=useMemo(()=>({fr:bakeryFr,ar:bakeryAr,logo,symbol:bakerySymbol,mention:bakeryMention}),[bakeryFr,bakeryAr,logo,bakerySymbol,bakeryMention]);
  const [dentalFr,setDentalFr]=useState(""),[dentalAr,setDentalAr]=useState("");
  const [dentalSymbol,setDentalSymbol]=useState(true);
  const dentalData=useMemo(()=>({fr:dentalFr,ar:dentalAr,logo,symbol:dentalSymbol}),[dentalFr,dentalAr,logo,dentalSymbol]);
  const dentalText=(fr:string,ar:string)=>lang==="ar"?ar:fr;
  const [paletteId,setPaletteId]=useState<ColorPreset["id"]>("vert");
  const preset=COLOR_PRESETS.find(item=>item.id===paletteId)??COLOR_PRESETS[0];
  const [customColors,setCustomColors]=useState<{board:string;lettering:string;accent:string}|null>(null);
  const colors=customColors??{board:preset.board,lettering:preset.lettering,accent:preset.accent};
  const palette:SignColors={...colors,night:customColors?colors.board:preset.night};
  const data=useMemo(()=>({name,activity,phone,slogan,logo}),[name,activity,phone,slogan,logo]);
  const signatureKey=JSON.stringify([bakeryFr,bakeryAr,!!logo,bakerySymbol,bakeryMention,lang]);
  const [signatureMeasured,setSignatureMeasured]=useState<{key:string;layout:SignatureLayout}|null>(null);
  useEffect(()=>{
    if(bakeryModel!==SIGNATURE_MODEL)return;
    let cancelled=false;
    const measure=()=>{if(cancelled)return;const ctx=document.createElement("canvas").getContext("2d");if(ctx)setSignatureMeasured({key:signatureKey,layout:signatureLayout(bakeryData,lang,n=>measureSignatureText(ctx,n))});};
    void document.fonts.ready.then(measure);
    document.fonts.addEventListener("loadingdone",measure);
    return()=>{cancelled=true;document.fonts.removeEventListener("loadingdone",measure);};
  },[bakeryModel,bakeryData,lang,signatureKey]);
  const signature=bakeryModel===SIGNATURE_MODEL?(signatureMeasured?.key===signatureKey?signatureMeasured.layout:signatureLayout(bakeryData,lang)):undefined;
  const [patisserieMeasured,setPatisserieMeasured]=useState<{key:string;layout:PatisserieLayout}|null>(null);
  useEffect(()=>{
    if(bakeryModel!==PATISSERIE_MODEL)return;
    let cancelled=false;
    const measure=()=>{if(cancelled)return;const ctx=document.createElement("canvas").getContext("2d");if(ctx)setPatisserieMeasured({key:signatureKey,layout:patisserieLayout(bakeryData,lang,n=>measurePatisserieText(ctx,n))});};
    void document.fonts.ready.then(measure);
    document.fonts.addEventListener("loadingdone",measure);
    return()=>{cancelled=true;document.fonts.removeEventListener("loadingdone",measure);};
  },[bakeryModel,bakeryData,lang,signatureKey]);
  const patisserie=bakeryModel===PATISSERIE_MODEL?(patisserieMeasured?.key===signatureKey?patisserieMeasured.layout:patisserieLayout(bakeryData,lang)):undefined;
  const warning=bakeryModel?(patisserie?.adapt??signature?.adapt??bakeryNeedsAdaptation(bakeryData,lang)):professionalModel?dentalNeedsAdaptation(dentalData):nameNeedsAdaptation(name);
  const displayedName=bakeryModel?[bakeryFr,bakeryAr].filter(v=>v.trim()).join(" · "):professionalModel?[dentalFr,dentalAr].filter(v=>v.trim()).join(" · "):name;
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
      <section className="card identity studio-fields" aria-label={t("Informations de l'enseigne")}><div className="kicker">{t("01 / IDENTITÉ")}</div><h2>{t("Votre identité")}</h2>{bakeryModel?<>
        <label htmlFor="studio-bakery-fr">{dentalText("Nom commercial — alphabet latin","الاسم التجاري بالحروف اللاتينية")}</label><input className="field" id="studio-bakery-fr" value={bakeryFr} onChange={e=>setBakeryFr(e.target.value)} maxLength={240} dir="auto" required={!bakeryAr.trim()} aria-required={!bakeryAr.trim()}/>
        <label htmlFor="studio-bakery-ar">{dentalText("Nom commercial — arabe","الاسم التجاري بالعربية")}</label><input className="field" id="studio-bakery-ar" value={bakeryAr} onChange={e=>setBakeryAr(e.target.value)} maxLength={240} dir="auto" required={!bakeryFr.trim()} aria-required={!bakeryFr.trim()}/>
        <p className="hint">{dentalText(bakeryModel===PATISSERIE_MODEL?"Au moins un nom exact. Nour est un exemple fictif.":bakeryModel===SIGNATURE_MODEL?"Au moins un nom exact. Maison du Pain est un exemple fictif.":"Au moins un nom exact. Le Fournil est un exemple fictif.","أدخل اسماً واحداً على الأقل. الاسم الظاهر مثال توضيحي.")}</p>
      </>:professionalModel?<>
        <label htmlFor="studio-dental-fr">{dentalText("Nom du praticien — alphabet latin","اسم الطبيب بالحروف اللاتينية")}</label>
        <input className="field" id="studio-dental-fr" value={dentalFr} onChange={e=>setDentalFr(e.target.value)} maxLength={240} dir="auto" required={!dentalAr.trim()} aria-required={!dentalAr.trim()}/>
        <label htmlFor="studio-dental-ar">{dentalText("Nom du praticien — arabe","اسم الطبيب بالعربية")}</label>
        <input className="field" id="studio-dental-ar" value={dentalAr} onChange={e=>setDentalAr(e.target.value)} maxLength={240} dir="auto" required={!dentalFr.trim()} aria-required={!dentalFr.trim()}/>
        <p className="hint">{dentalText("Au moins un nom exact. Les deux versions restent indépendantes.","أدخل اسماً واحداً على الأقل. النسختان مستقلتان.")}</p>
      </>:<><label htmlFor="studio-name">{t("Nom commercial")} <span aria-hidden="true">*</span></label><textarea className="field" id="studio-name" value={name} onChange={e=>setName(e.target.value)} rows={1} maxLength={240} placeholder={t("Nom exact de votre établissement")} dir="auto" required aria-required="true"/><p className="hint">{t("Seul le nom commercial est obligatoire.")}</p></>}</section>
      <section className="card preview studio-preview" aria-label={t("Prévisualisation")}><div className="previewhead studio-preview-head"><h2>{t("Votre aperçu")}</h2><span className="status">{t("Indicatif · non BAT")}</span></div>
        <div className="tabs studio-views" role="group" aria-label={t("Mode de présentation")}>{bakeryModel&&<button type="button" className={"tab"+(bakeryCatalogue?" sel":"")} aria-pressed={bakeryCatalogue} onClick={()=>setBakeryCatalogue(true)}>{dentalText("Croquis","رسم")}</button>}{(["plat","jour","nuit"] as const).map(v=><button type="button" key={v} className={"tab"+(view===v&&(!bakeryModel||!bakeryCatalogue)?" sel":"")} aria-pressed={view===v&&(!bakeryModel||!bakeryCatalogue)} onClick={()=>{setBakeryCatalogue(false);setView(v);}}>{t(v==="plat"?"À plat":v==="jour"?"Façade jour":"Façade nuit")}</button>)}</div>
        <div className="scene studio-main-sign-scroll" data-patisserie-measured={bakeryModel===PATISSERIE_MODEL?String(patisserieMeasured?.key===signatureKey):undefined} data-signature-measured={bakeryModel===SIGNATURE_MODEL?String(signatureMeasured?.key===signatureKey):undefined} tabIndex={0} role="region" aria-label={t("Prévisualisation")}>
          {bakeryModel?<BakerySign model={bakeryModel} signature={signature} patisserie={patisserie} data={bakeryData} view={bakeryCatalogue?"catalogue":view} lang={lang}/>:medicalModel?<MedicalSign model={medicalModel} data={dentalData} view={view} lang={lang}/>:dentalModel?<DentalSign model={dentalModel} data={dentalData} view={view} lang={lang}/>:<Sign data={data} template={template} view={view} palette={palette} lang={lang} defaultBoard={paletteId==="vert"&&!customColors}/>}
        </div>
        <p className="caption studio-caption">{t("Façade illustrative. Éclairage non mesuré ; aucune promesse de fabrication.")}</p>
        {warning&&<><p className="statecallout studio-warning" role="alert">{t("Le nom dépasse la zone recommandée : vérification humaine nécessaire avant tout BAT. Le texte original est conservé dans le champ.")}</p><p className="original studio-original"><b>{t("Nom saisi intégralement :")}</b> <span dir="auto">{displayedName}</span></p></>}
        {!warning&&displayedName.trim()&&<p className="hint studio-original"><b>{t("Nom saisi intégralement :")}</b> <span dir="auto">{displayedName}</span></p>}
        {!warning&&displayedName.trim()&&<p className="hint" role="status">{t("Aperçu indicatif prêt à vérifier.")}</p>}
        {!professionalModel&&(activity||phone)&&splitPreservingText(name).length!==1&&<p className="hint">{t("Les informations secondaires ne sont pas toutes représentées lorsque le nom occupe la zone disponible.")}</p>}
        {!professionalModel&&slogan.trim()&&<p className="caption">{t("Slogan enregistré mais non représenté dans cet aperçu :")} <span dir="auto">{slogan}</span></p>}
        <div className="studio-dental-switch" role="group" aria-label={dentalText("Bibliothèque de modèles","مكتبة النماذج")}>
          <button type="button" aria-pressed={!professionalModel} disabled={logoPending} onClick={()=>setDentalModel(null)}>{dentalText("Compositions générales","تنسيقات عامة")}</button>
          <button type="button" aria-pressed={!!dentalModel} disabled={logoPending} onClick={()=>setDentalModel(dentalModel??DENTAL_MODELS[0].id)}>{dentalText("Chirurgien-dentiste","طبيب الأسنان")}</button>
          <button type="button" aria-pressed={!!medicalModel} disabled={logoPending} onClick={()=>setDentalModel(medicalModel??MEDICAL_MODELS[0].id)}>{dentalText("Médecin","طبيب")}</button>
          <button type="button" aria-pressed={!!bakeryModel} disabled={logoPending} onClick={()=>{setDentalModel(bakeryModel??BAKERY_MODEL);setBakeryCatalogue(true);}}>{dentalText("Boulangerie / pâtisserie","مخبزة وحلويات")}</button>
        </div>
        {bakeryModel?<div className="choices studio-dental-library"><div className="sub"><h3>{dentalText("Boulangerie / pâtisserie","مخبزة وحلويات")}</h3><small>{dentalText("3 modèles en qualification","3 نماذج قيد التحقق")}</small></div><div className="studio-dental-grid" role="group" aria-label={dentalText("Choisir un modèle de boulangerie","اختر نموذج المخبزة")}>{BAKERY_MODELS.map(m=><button key={m.id} type="button" data-bakery-choice={m.id} className={"tile studio-dental-tile studio-bakery-tile"+(bakeryModel===m.id?" selected":"")} aria-pressed={bakeryModel===m.id} disabled={logoPending} onClick={()=>{setDentalModel(m.id);setBakeryCatalogue(true);}}><BakerySign model={m.id} data={{fr:m.id===BAKERY_MODEL||lang==='fr'?m.fr:"",ar:m.id!==BAKERY_MODEL&&lang==='ar'?m.ar:"",logo:null,symbol:true,mention:"both"}} view="catalogue" lang={lang} thumb/><span className="tilelabel">{m.id.slice(0,6)} · {m.id===BAKERY_MODEL?m.fr:m[lang]}</span></button>)}</div><p className="hint">{dentalText("Composition et palette verrouillées. Aucun prix ni fabrication autorisés.","التنسيق والألوان ثابتة. لا سعر ولا تصنيع معتمدان.")}</p></div>:medicalModel?<div className="choices studio-dental-library"><div className="sub"><h3>{dentalText("Enseignes médicales","لافتات طبية")}</h3><small>{t("4 modèles")}</small></div><div className="studio-dental-grid" role="group" aria-label={dentalText("Choisir un modèle médical","اختر نموذجاً طبياً")}>{MEDICAL_MODELS.map(m=><button key={m.id} type="button" className={"tile studio-dental-tile"+(medicalModel===m.id?" selected":"")} data-medical-choice={m.id} aria-pressed={medicalModel===m.id} onClick={()=>setDentalModel(m.id)}><MedicalSign model={m.id} data={dentalData} view="plat" lang={lang} thumb/><span className="tilelabel">{m[lang]}</span></button>)}</div><p className="hint">{dentalText("Palette et composition prédéfinies. Aucun prix ni fabrication autorisés.","الألوان والتنسيق محددان مسبقاً. لا سعر ولا تصنيع معتمدان.")}</p></div>:dentalModel?<div className="choices studio-dental-library"><div className="sub"><h3>{dentalText("Enseignes dentaires","لافتات طب الأسنان")}</h3><small>{t("4 modèles")}</small></div>
          <div className="studio-dental-grid" role="group" aria-label={dentalText("Choisir un modèle dentaire","اختر نموذجاً لطب الأسنان")}>
            {DENTAL_MODELS.map(m=><button key={m.id} type="button" className={"tile studio-dental-tile"+(dentalModel===m.id?" selected":"")} data-dental-choice={m.id} aria-pressed={dentalModel===m.id} onClick={()=>setDentalModel(m.id)}><DentalSign model={m.id} data={dentalData} view="plat" lang={lang} thumb/><span className="tilelabel">{m[lang]}</span></button>)}
          </div><p className="hint">{dentalText("Palette et composition prédéfinies. Aucun prix ni fabrication autorisés.","الألوان والتنسيق محددان مسبقاً. لا سعر ولا تصنيع معتمدان.")}</p>
        </div>:<><div className="choices"><div className="sub"><h3>{t("Choisissez une composition")}</h3><small>{t("4 modèles")}</small></div><div className="templates studio-templates" role="group" aria-label={t("Choisissez une composition")}>{([1,2,3,4] as const).map(i=><button type="button" key={i} className={"tile studio-template"+(template===i?" selected":"")} aria-pressed={template===i} onClick={()=>setTemplate(i)}><Sign data={data} template={i} view="plat" palette={palette} lang={lang} thumb/><span className="tilelabel">{t(TEMPLATES[i-1][0])}</span><small>{t(TEMPLATES[i-1][1])}</small></button>)}</div></div>
        <fieldset className="palette studio-palette" aria-label={t("Couleur de l'enseigne")}><legend>{t("Ambiance couleur")}</legend><div className="swatches studio-palette-options">{COLOR_PRESETS.map((p,i)=><button key={p.id} type="button" className={"swatch studio-palette-option"+(!customColors&&paletteId===p.id?" selected":"")} aria-pressed={!customColors&&paletteId===p.id} onClick={()=>selectPreset(p.id)}><span className="dot" aria-hidden="true" style={{background:p.board}}/><span>{t(PALETTE_LABELS[i])}</span></button>)}</div></fieldset>
        </>}<details className="assistpanel"><summary>{t("Aide à la composition")}</summary><p>{professionalModel?dentalText("Choisissez un modèle, saisissez les noms exacts et vérifiez la lisibilité des deux langues.","اختر النموذج وأدخل الأسماء بدقة وتحقق من وضوح اللغتين."):t("Saisissez le nom exact, comparez les quatre compositions et vérifiez le texte et les couleurs. Toute adaptation nécessite une vérification humaine avant BAT.")}</p><p className="hint">{t("Aide fondée sur des règles, sans modification automatique du nom ou du logo.")}</p></details>
      </section>
      <section className="card options studio-options-panel"><div className="kicker">{t("02 / OPTIONS")}</div><h2>{t("Informations facultatives")}</h2>
        <details id="studio-logo-panel"><summary className="rowline"><span>{t("Ajouter un logo · PNG/JPEG")}</span><span className="plus" aria-hidden="true"/></summary><div className="statepanel"><label htmlFor="studio-logo">{t("Logo facultatif — PNG/JPEG, 2 Mo max.")}</label><input ref={fileInput} id="studio-logo" className="studio-upload-input" type="file" accept="image/png,image/jpeg" onChange={e=>void onLogo(e.target.files?.[0])}/><span className="studio-upload-name" dir="auto" aria-live="polite">{logoFileName||t("Aucun fichier sélectionné")}</span>{logoPending&&<p role="status" className="hint">{t("Vérification du fichier…")}</p>}{logo&&<><button type="button" className="studio-text-button" onClick={removeLogo}>{t("Retirer le logo")}</button><p className="statecallout">{t("Qualité du logo à vérifier avant BAT.")}</p></>}{logoError&&<p role="alert" className="statecallout reject studio-warning">{t(logoError)}</p>}</div></details>
        {bakeryModel?<div className="statepanel studio-dental-symbol"><label htmlFor="studio-bakery-mention">{dentalText("Mention métier (facultative)","وصف النشاط (اختياري)")}</label><select id="studio-bakery-mention" className="field" value={bakeryMention} onChange={e=>{if(isBakeryMention(e.target.value))setBakeryMention(e.target.value);}}>{BAKERY_MENTIONS.map(m=><option key={m.id} value={m.id}>{m[lang]}</option>)}</select><label><input id="studio-bakery-symbol" type="checkbox" checked={bakerySymbol} onChange={e=>setBakerySymbol(e.target.checked)} disabled={!!logo}/>{bakeryModel===PATISSERIE_MODEL?dentalText("Afficher le pictogramme pâtisserie","عرض رمز الحلويات"):bakeryModel===SIGNATURE_MODEL?dentalText("Afficher l’épi de blé","عرض رمز سنبلة القمح"):dentalText("Afficher le pictogramme pain et blé","عرض رمز الخبز والقمح")}</label><p className="hint">{dentalText("Le logo importé remplace le pictogramme ; sans logo, le nom est recentré.","الشعار المستورد يحل محل الرمز؛ وبدون شعار يتم توسيط الاسم.")}</p></div>:professionalModel?<div className="statepanel studio-dental-symbol"><label><input type="checkbox" checked={dentalSymbol} onChange={e=>setDentalSymbol(e.target.checked)} disabled={!!logo}/>{medicalModel?dentalText("Afficher le symbole médical indicatif (sous réserve d’autorisation)","عرض الرمز الطبي التوضيحي (رهناً بالترخيص)"):dentalText("Afficher le symbole dentaire indicatif (sous réserve d'autorisation)","عرض رمز الأسنان التوضيحي (رهناً بالترخيص)")}</label><p className="hint">{dentalText("Le logo importé remplace le symbole. Le titre professionnel reste prédéfini.","الشعار المستورد يحل محل الرمز. الصفة المهنية محددة مسبقاً.")}</p></div>:<><details id="studio-info-panel"><summary className="rowline"><span>{t("Activité, téléphone et slogan")}</span><span className="plus" aria-hidden="true"/></summary><div className="statepanel"><label htmlFor="studio-activity">{t("Activité (facultatif)")}</label><input className="field" id="studio-activity" value={activity} onChange={e=>setActivity(e.target.value)} maxLength={80} dir="auto"/><label htmlFor="studio-phone">{t("Téléphone (facultatif)")}</label><input className="field" id="studio-phone" value={phone} onChange={e=>setPhone(e.target.value)} maxLength={40} dir="ltr"/><label htmlFor="studio-slogan">{t("Slogan (facultatif)")}</label><input className="field" id="studio-slogan" value={slogan} onChange={e=>setSlogan(e.target.value)} maxLength={100} dir="auto"/></div></details>
        <details id="studio-colors-panel"><summary className="rowline"><span>{t("Personnaliser les trois couleurs")}</span><span className="plus" aria-hidden="true"/></summary><div className="statepanel colorspec studio-custom-colors">{([["board","Fond de l'enseigne"],["lettering","Lettres"],["accent","Éclairage / accents illustratifs"]] as const).map(([key,label])=><label key={key} htmlFor={"studio-color-"+key}>{t(label)}<span><input id={"studio-color-"+key} type="color" value={colors[key]} onChange={e=>updateColor(key,e.target.value)}/><output>{colors[key].toUpperCase()}</output></span></label>)}{customColors&&<button type="button" className="studio-color-reset" onClick={()=>setCustomColors(null)}>{t("Revenir au modèle ")}{t(preset.label)}</button>}<p className="hint">{t("Personnalisation indicative : teintes, matériaux et éclairage réels à confirmer avec l’atelier avant fabrication.")}</p></div></details>
      </>} </section>
      <section className="card gate studio-gate"><strong>{t("Vérification industrielle requise")}</strong><p className="hint">{t("Formats, prix, devis, commande et export sont indisponibles tant que les données usine ne sont pas homologuées.")}</p><button type="button" disabled aria-label={t("Demander un devis — indisponible")} className="disabled">{t("Devis indisponible")}</button>{professionalModel?<p className="hint" data-dental-hold={dentalModel?"true":undefined} data-medical-hold={medicalModel?"true":undefined} data-bakery-hold={bakeryModel?"true":undefined}>{bakeryModel?dentalText(`${bakeryModel.slice(0,6)} en qualification : aucun devis, commande ou export.`,"النموذج قيد التحقق: لا عرض سعر ولا طلب ولا تصدير."):medicalModel?dentalText("Modèle médical en qualification : revue réglementaire et industrielle requise. Aucun devis ni export.","نموذج طبي قيد التحقق: يلزم التحقق التنظيمي والصناعي. لا عرض سعر ولا تصدير."):dentalText("Modèle dentaire en qualification : revue réglementaire et industrielle requise. Aucun devis ni export.","نموذج أسنان قيد التحقق: يلزم التحقق التنظيمي والصناعي. لا عرض سعر ولا تصدير.")}</p>:<Link id="studio-price-review" className="studio-price-review-link" href={"/prix-livraison?lang="+lang} onClick={e=>{if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();if(logoPending)return;openedReview.current=true;setReview(true);}} aria-disabled={logoPending}>{lang==="ar"?"الاطلاع على شروط السعر والتوصيل — دون طلب":"Consulter prix et livraison — sans commande"}</Link>}</section>
    </div><p className="foot">{t("PANOKIT · Aperçu indicatif · Non BAT")}</p></div>
  </main>;
}
