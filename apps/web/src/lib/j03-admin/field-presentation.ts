import type {Field} from "./read-model";
type Lang="fr"|"ar";
type Pair=readonly [string,string];
const names:Record<string,Pair>={
 legacy:["Identité et dimensions","الهوية والأبعاد"],manufacturer:["Fabricant et référence","المصنّع والمرجع"],dimensions:["Tolérances et masse","السماحات والكتلة"],bom:["Nomenclature des composants","قائمة المكوّنات"],electrical:["Éclairage et alimentation","الإضاءة والتغذية الكهربائية"],mounting:["Pose et supports","التركيب والدعامات"],artwork:["Zone graphique","مساحة التصميم"],packaging:["Conditionnement et transport","التغليف والنقل"],quality:["Qualité et SAV","الجودة وخدمة ما بعد البيع"],commercial:["Conditions usine","شروط المصنع"],evidence:["Justificatifs industriels","الوثائق الصناعية"],
 widthMm:["Largeur","العرض"],heightMm:["Hauteur","الارتفاع"],depthMm:["Profondeur","العمق"],labelFr:["Libellé français","التسمية بالفرنسية"],labelAr:["Libellé arabe","التسمية بالعربية"],reference:["Référence fabricant","مرجع المصنّع"],documentVersion:["Version du document","إصدار الوثيقة"],documentDate:["Date du document","تاريخ الوثيقة"],widthToleranceMm:["Tolérance largeur","سماحية العرض"],heightToleranceMm:["Tolérance hauteur","سماحية الارتفاع"],depthToleranceMm:["Tolérance profondeur","سماحية العمق"],massG:["Masse","الكتلة"],grossMassG:["Masse brute","الكتلة الإجمالية"],id:["Identifiant composant","معرّف المكوّن"],partRef:["Référence composant","مرجع المكوّن"],material:["Matière","المادة"],finish:["Finition","التشطيب"],quantity:["Quantité","الكمية"],unit:["Unité","الوحدة"],lighting:["Éclairage","الإضاءة"],supply:["Alimentation","التغذية الكهربائية"],ratedVoltageMv:["Tension nominale","الجهد الاسمي"],ratedPowerMw:["Puissance nominale","القدرة الاسمية"],use:["Usage","الاستخدام"],method:["Méthode de pose","طريقة التركيب"],allowedSupports:["Supports autorisés","الدعامات المسموح بها"],installationInstructions:["Instructions de pose","تعليمات التركيب"],installerResponsibility:["Responsabilité de pose","مسؤولية التركيب"],usableWidthMm:["Largeur utile","العرض القابل للاستخدام"],usableHeightMm:["Hauteur utile","الارتفاع القابل للاستخدام"],frArRules:["Règles FR/AR","قواعد الفرنسية والعربية"],logoRules:["Règles logo","قواعد الشعار"],transportConstraints:["Contraintes de transport","قيود النقل"],currency:["Devise","العملة"],factoryCostMinor:["Coût usine","تكلفة المصنع"],leadMinDays:["Délai minimum","المدة الدنيا"],leadMaxDays:["Délai maximum","المدة القصوى"],conditions:["Conditions","الشروط"],inspection:["Inspection","الفحص"],acceptanceCriteria:["Critères d’acceptation","معايير القبول"],afterSalesLimits:["Limites SAV","حدود خدمة ما بعد البيع"],kind:["Type de justificatif","نوع الوثيقة"]
};
const lookup=(key:string,lang:Lang):string=>Object.hasOwn(names,key)?names[key][lang==="fr"?0:1]:(lang==="fr"?"Champ non reconnu":"حقل غير معروف");
const units:Record<string,Pair>={piece:["pièce","قطعة"],mm:["mm","مم"],mm2:["mm²","مم²"],g:["g","غ"]};
const uses:Record<string,Pair>={indoor:["Intérieur","داخلي"],outdoor:["Extérieur","خارجي"],both:["Intérieur et extérieur","داخلي وخارجي"]};
export const evidenceKinds=["dimensions","bom","electrical","mounting","artwork","packaging","commercial","quality"] as const;
export function fieldLabel(key:string,lang:Lang){return lookup(key.split(".").at(-1)??"",lang);}
export function groupLabel(key:string,lang:Lang){return lookup(key,lang);}
export function fieldValue(field:Field,lang:Lang):string{
 const k=field.key.split(".").at(-1)??"",v=field.value, i=lang==="fr"?0:1;
 if(k==="unit")return Object.hasOwn(units,v)?units[v][i]:lookup("",lang);
 if(k==="use")return Object.hasOwn(uses,v)?uses[v][i]:lookup("",lang);
 if(k==="kind")return lookup(v,lang);
 if(k==="factoryCostMinor"&&/^\d+$/.test(v)){const n=BigInt(v);return (n/BigInt(100)).toString()+","+String(n%BigInt(100)).padStart(2,"0")+" MAD";}
 if(k.endsWith("Mm"))return v+" "+units.mm[i];
 if(k.endsWith("G"))return v+" "+units.g[i];
 if(k.endsWith("Mv"))return v+" "+(lang==="fr"?"mV":"ميلي فولت");
 if(k.endsWith("Mw"))return v+" "+(lang==="fr"?"mW":"ميلي واط");
 if(k.endsWith("Days"))return v+" "+(lang==="fr"?"j":"يوم");
 return v;
}
export function groupFields(fields:readonly Field[]){
 const result=new Map<string,Field[]>();
 for(const f of fields){const [group,index]=f.key.split(".");const key=group==="bom"?group+"."+index:group;const prev=result.get(key);if(prev)prev.push(f);else result.set(key,[f]);}
 return [...result].map(([key,fields])=>({key,fields}));
}
