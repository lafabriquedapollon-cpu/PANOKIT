export const BASELINE = 'e28d130639c717359c0952ef207013a9e93b4983';
export const ORIGIN = 'http://127.0.0.1:3000';
export function scenario(lang, width) {
  if (!['fr','ar'].includes(lang) || ![390,1440].includes(width)) throw new Error('Unsupported scenario');
  return Object.freeze({lang,width,dir:lang==='ar'?'rtl':'ltr',
    catalogue:`${ORIGIN}/catalogue/enseignes/lumineuses/caisson-rectangulaire?lang=${lang}`,
    studio:`${ORIGIN}/studio?lang=${lang}`,
    name:lang==='ar'?'اختبار':'TEST J13',
    unavailable:lang==='ar'?'غير متاح':'Non disponible'});
}
export function allowedDocument(raw) {
  try {
    const u=new URL(raw);
    return u.origin===ORIGIN && !u.username && !u.password &&
      ['/catalogue/enseignes/lumineuses/caisson-rectangulaire','/studio','/prix-livraison'].includes(u.pathname);
  } catch { return false; }
}
