export const DENTAL_MODELS = [
  { id: "DENT-D01-v1", fr: "Marbre & Or", ar: "رخام وذهبي" },
  { id: "DENT-D02-v1", fr: "Bleu Royal & Relief", ar: "أزرق ملكي وحروف بارزة" },
  { id: "DENT-D03-v1", fr: "Noir & Or", ar: "أسود وذهبي" },
  { id: "DENT-D04-v1", fr: "Bleu Médical", ar: "أزرق طبي" },
] as const;
export type DentalModel = (typeof DENTAL_MODELS)[number]["id"];
export type DentalIdentity = { fr: string; ar: string; logo: string | null; symbol: boolean };
const invalid = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;
// Never silently shorten a name. Invalid control characters and overlong names require manual adaptation.
export function dentalNeedsAdaptation(data: DentalIdentity): boolean {
  return [data.fr, data.ar].some(s => Array.from(s.trim()).length > 32 || invalid.test(s));
}
export function dentalDisplayNames(data: DentalIdentity, lang: "fr"|"ar") {
  const long=dentalNeedsAdaptation(data),fr=data.fr.trim(),ar=data.ar.trim(),empty=!fr&&!ar;
  return {
    fr:long?(lang==="fr"?"Nom à adapter":""):fr||(empty&&lang==="fr"?"Votre nom":""),
    ar:long?(lang==="ar"?"اسم يحتاج إلى تعديل":""):ar||(empty&&lang==="ar"?"اسمكم":""),
    kind:long?"adapt":empty?"placeholder":"line",
  } as const;
}
