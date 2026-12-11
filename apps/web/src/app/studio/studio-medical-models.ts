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
export function medicalFit(text:string,max:number,width:number){return Math.min(max,width/Math.max(1,Array.from(text).length*1.15));}
export type MedicalIdentity=DentalIdentity;
