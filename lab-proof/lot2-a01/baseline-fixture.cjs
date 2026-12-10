// TEST_ONLY snapshot of existing presentation labels and IDs, copied from the
// exact GitHub source blobs recorded in README. No industrial or price data.
const families = [
 ['enseignes','Enseignes','اللافتات'],['drapeaux','Drapeaux','الأعلام'],
 ['signaletique','Signalétique','اللافتات الإرشادية'],['plv','PLV','الدعاية في نقطة البيع'],
 ['impression','Impression','الطباعة'],['habillage','Habillage de façade','تكسية الواجهات']
];
const subcategories = [
 ['lumineuses','Enseignes lumineuses','اللافتات المضيئة'],['non-lumineuses','Enseignes non lumineuses','اللافتات غير المضيئة']
];
const models = [
 ['lettres-frontales','Lettres lumineuses frontales','حروف مضيئة من الأمام','CAT-ENS-01'],
 ['lettres-retroeclairees','Lettres rétroéclairées','حروف بإضاءة خلفية','CAT-ENS-02'],
 ['caisson-rectangulaire','Caisson lumineux rectangulaire','صندوق ضوئي مستطيل','CAT-ENS-03'],
 ['neon-led-flexible','Néon LED flexible','نيون LED مرن','CAT-ENS-04']
];
const activities = [
 ['medecin','Médecin','طبيب','liberal'],['chirurgien-dentiste','Chirurgien-dentiste','طبيب أسنان','liberal'],
 ['pharmacien','Pharmacien','صيدلي','liberal'],['kinesitherapeute','Kinésithérapeute','أخصائي العلاج الطبيعي','liberal'],
 ['avocat','Avocat','محام','liberal'],['notaire','Notaire','موثق','liberal'],
 ['architecte','Architecte','مهندس معماري','liberal'],['expert-comptable','Expert-comptable','محاسب خبير','liberal'],
 ['consultant','Consultant','مستشار','liberal'],['restaurant-snack','Restaurant / snack','مطعم / وجبات سريعة','commerce'],
 ['cafe','Café','مقهى','commerce'],['boulangerie-patisserie','Boulangerie / pâtisserie','مخبزة / حلويات','commerce'],
 ['boutique-vetements','Boutique de vêtements','متجر ملابس','commerce'],['salon-coiffure-beaute','Salon de coiffure / beauté','صالون حلاقة / تجميل','commerce'],
 ['superette-alimentation','Supérette / alimentation','بقالة / مواد غذائية','commerce'],['agence-immobiliere','Agence immobilière','وكالة عقارية','commerce'],
 ['garage-automobile','Garage / automobile','ورشة سيارات','commerce'],['ecole-formation','École / centre de formation','مدرسة / مركز تدريب','commerce'],
 ['hotel-hebergement','Hôtel / hébergement','فندق / إقامة','commerce']
];
const base = ([id,nameFr,nameAr],order)=>({id,nameFr,nameAr,descriptionFr:null,descriptionAr:null,order,state:'indicative'});
const fixture = ()=>({families:families.map((x,i)=>({...base(x,i),mode:i===0?'browse':'placeholder'})),subcategories:subcategories.map((x,i)=>({...base(x,i),familyId:'enseignes',mode:i===0?'browse':'placeholder'})),models:models.map((x,i)=>({...base(x,i),subcategoryId:'lumineuses',asset:x[3]})),activities:activities.map((x,i)=>({...base(x,i),category:x[3]}))});
module.exports={fixture, baseline:{families,subcategories,models,activities}};
