import type { DentalIdentity } from './studio-dental-models';
export const MEDICAL_MODELS = [
  { id:'MED-A-v1', fr:'Contemporain', ar:'معاصر' },
  { id:'MED-B-v1', fr:'Institutionnel', ar:'مؤسسي' },
  { id:'MED-C-v1', fr:'Identité graphique', ar:'هوية بصرية' },
  { id:'MED-D-v1', fr:'Bilingue Casablanca', ar:'ثنائي اللغة الدار البيضاء' },
] as const;
export type MedicalModel=(typeof MEDICAL_MODELS)[number]['id'];
export function isMedicalModel(v:unknown):v is MedicalModel {return MEDICAL_MODELS.some(m=>m.id===v);}
// Coordinates are optical layout units only. Use a conservative per-character width bound.
export function medicalFit(text:string,max:number,width:number){return Math.min(max,width/Math.max(1,Array.from(text).reduce((n,c)=>n+(/[MW@]/u.test(c)?1.15:/[Iil1 .-]/u.test(c)?.5:/[\u0600-\u06ff]/u.test(c)?.85:/[A-Za-z0-9]/u.test(c)?.9:1.15),0)));}
export type MedicalIdentity=DentalIdentity;
