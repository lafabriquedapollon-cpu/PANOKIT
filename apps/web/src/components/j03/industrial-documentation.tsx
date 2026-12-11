"use client";

import { useState, useId } from "react";
import { FileText, UploadCloud } from "lucide-react";
import "./industrial-documentation.css";
import { appendLocalPdfSelection, localPdfRows, type LocalPdfSelection } from "./pdf-version-presentation";

type Locale = "fr" | "ar";
const copy = {
  fr: {
    title: "Documentation technique", absent: "La fiche technique de ce produit n’est pas encore disponible. Veuillez contacter notre fabricant pour obtenir davantage d’informations.",
    contactMissing: "Contact fabricant non disponible",
    onboarding: "Documentation industrielle", steps: ["Document", "Caractéristiques", "Contact", "Récapitulatif"],
    document: "Ajouter la fiche du fabricant", pick: "Sélectionner un PDF", empty: "Aucun fichier sélectionné", invalid: "Sélectionnez un fichier PDF.",
    local: "Sélection locale uniquement. Aucun transfert ni enregistrement serveur.", technical: "Renseigner les caractéristiques dans les champs existants du référentiel. Aucune donnée ne doit être inventée.",
    phone: "Numéro WhatsApp professionnel", phoneHint: "Format international, par exemple + suivi du code pays et du numéro. Le brouillon n’est pas publié.",
    recap: "Récapitulatif du brouillon", pending: "Non renseigné", locked: "Non homologué · aucune publication ou commande", back: "Retour", next: "Continuer", finish: "Préparer le brouillon", saved: "Brouillon conservé dans cet écran uniquement. Aucune persistance réelle.",
    wrongPhone: "Numéro international invalide.", missing: "Compléter plus tard",
  },
  ar: {
    title: "الوثائق التقنية", absent: "البطاقة التقنية لهذا المنتج غير متوفرة حالياً. يرجى التواصل مع المصنّع للحصول على مزيد من المعلومات.",
    contactMissing: "وسيلة الاتصال بالمصنّع غير متوفرة",
    onboarding: "الوثائق الصناعية", steps: ["الوثيقة", "المواصفات", "التواصل", "الملخص"],
    document: "إضافة بطاقة المصنّع", pick: "اختيار ملف PDF", empty: "لم يتم اختيار ملف", invalid: "اختر ملف PDF.",
    local: "اختيار محلي فقط. لا رفع أو حفظ على الخادم.", technical: "أدخل المواصفات في الحقول الموجودة في المرجع. لا تخترع أي بيانات.",
    phone: "رقم واتساب المهني", phoneHint: "رقم دولي يبدأ بعلامة + ورمز البلد. المسودة غير منشورة.",
    recap: "ملخص المسودة", pending: "غير محدد", locked: "غير معتمد · لا نشر أو طلب", back: "رجوع", next: "متابعة", finish: "إعداد المسودة", saved: "المسودة محفوظة في هذه الشاشة فقط. لا حفظ فعلي.",
    wrongPhone: "رقم دولي غير صالح.", missing: "الإكمال لاحقاً",
  },
} as const;

/** No public document or contact authority is available on the current route.
 * Never project an admin draft, test reference, filename or number to the public page. */
export function ProductDocumentation({locale}: {locale: Locale}) {
  const t = copy[locale];
  return <section className="pk-doc pk-doc-public" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} data-testid="product-documentation">
    <div className="pk-doc-heading"><span className="pk-doc-icon"><FileText size={21} aria-hidden="true"/></span><h2>{t.title}</h2></div>
    <p className="pk-doc-description">{t.absent}</p>
    <p className="pk-doc-contact-status">{t.contactMissing}</p>
  </section>;
}

/** Local UI only. Existing admin shell remains the authority boundary.
 * No network, browser persistence, actual upload, authorization or publishing. */
export function IndustrialDocumentationOnboarding({locale, modelId}: {locale: Locale; modelId: string}) {
  const t = copy[locale];
  const id = useId();
  const [step, setStep] = useState(0);
  const [selections, setSelections] = useState<readonly LocalPdfSelection[]>([]);
  const filename = selections.at(-1)?.filename ?? "";
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);
  const phoneValid = !phone.trim() || /^\+[1-9]\d{6,14}$/.test(phone.trim());
  function advance(){if(step === 2 && !phoneValid){setMessage(t.wrongPhone);return;}setMessage("");setSaved(false);setStep(n=>Math.min(3,n+1));}
  return <section className="pk-doc pk-doc-admin" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} data-testid="industrial-documentation" aria-labelledby={id+"-title"}>
    <header className="pk-doc-heading"><span className="pk-doc-icon"><FileText size={23} aria-hidden="true"/></span><div><h2 id={id+"-title"}>{t.onboarding}</h2><p><bdi>{modelId}</bdi></p></div></header>
    <ol className="pk-doc-steps">{t.steps.map((label,i)=><li key={label} aria-current={step===i?"step":undefined}><span>{i+1}</span>{label}</li>)}</ol>
    <div className="pk-doc-body">
      {step===0&&<><h3>{t.document}</h3><div className="pk-doc-upload"><UploadCloud size={29} aria-hidden="true"/><p>{filename||t.empty}</p><label htmlFor={id+"-pdf"}>{t.pick}</label><input id={id+"-pdf"} type="file" accept="application/pdf,.pdf" onChange={e=>{const file=e.target.files?.[0];setSaved(false);if(!file){setMessage("");return;}if(!/\.pdf$/i.test(file.name)||(file.type!==""&&file.type!=="application/pdf")){setMessage(t.invalid);e.target.value="";return;}setSelections(previous=>appendLocalPdfSelection(previous,file.name));e.target.value="";setMessage("");}}/></div><p>{t.local}</p></>}
      {(step===0||step===3)&&selections.length>0&&<section aria-labelledby={id+"-local-history"}>
        <h3 id={id+"-local-history"}>{locale==="ar"?"سجل الاختيارات المحلية":"Historique des sélections locales"}</h3>
        <p>{locale==="ar"?"أسماء الملفات فقط، لا توجد نسخ محفوظة على الخادم.":"Noms des fichiers uniquement, aucune version enregistrée sur le serveur."}</p>
        <ol>{localPdfRows(selections,locale).map(row=><li key={row.ordinal}><p>{row.label} : <bdi>{row.filename}</bdi></p></li>)}</ol>
      </section>}
      {step===1&&<p>{t.technical}</p>}
      {step===2&&<><label htmlFor={id+"-phone"}>{t.phone}</label><input id={id+"-phone"} type="tel" dir="ltr" maxLength={16} autoComplete="off" value={phone} onChange={e=>{setPhone(e.target.value);setSaved(false);setMessage("");}} aria-describedby={id+"-phone-hint"}/><p id={id+"-phone-hint"}>{t.phoneHint}</p></>}
      {step===3&&<><h3>{t.recap}</h3><dl><dt>{t.steps[0]}</dt><dd><bdi>{filename||t.pending}</bdi></dd><dt>{t.phone}</dt><dd><bdi>{phone||t.pending}</bdi></dd></dl></>}
      {message&&<p role="alert">{message}</p>}{saved&&<p role="status">{t.saved}</p>}
      <div className="pk-doc-actions">{step>0&&<button type="button" onClick={()=>{setStep(n=>n-1);setMessage("");setSaved(false);}}>{t.back}</button>}{step<3?<button type="button" className="pk-doc-primary" onClick={advance}>{t.next}</button>:<button type="button" className="pk-doc-primary" onClick={()=>{if(phoneValid)setSaved(true);}}>{t.finish}</button>}</div>
    </div><p className="pk-doc-lock">{t.locked}</p>
  </section>;
}
