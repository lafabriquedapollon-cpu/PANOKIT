/** LOT2-A01: pure descriptive discovery contract. No route, persistence,
 * publication, industrial admission or orderability. Test-only preview consumer.
 */
export type DiscoveryState = 'indicative' | 'draft' | 'archived';
export type DiscoveryMode = 'browse' | 'placeholder';
export type ActivityGroup = 'liberal' | 'commerce';
export type Base = Readonly<{
  id: string; nameFr: string; nameAr: string;
  descriptionFr: string | null; descriptionAr: string | null;
  order: number; state: DiscoveryState;
}>;
export type Family = Base & Readonly<{ mode: DiscoveryMode }>;
export type Subcategory = Family & Readonly<{ familyId: string }>;
export type Model = Base & Readonly<{ subcategoryId: string; asset: string | null }>;
export type Activity = Base & Readonly<{ category: ActivityGroup }>;
export type Taxonomy = Readonly<{
  families: readonly Family[]; subcategories: readonly Subcategory[];
  models: readonly Model[]; activities: readonly Activity[];
}>;
export const existingAssets = Object.freeze(['CAT-ENS-01','CAT-ENS-02','CAT-ENS-03','CAT-ENS-04'] as const);
const baseKeys = ['id','nameFr','nameAr','descriptionFr','descriptionAr','order','state'];
const invalid = (reason: string): never => { throw new Error(`A01: ${reason}`); };
function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return invalid('record');
  if (Reflect.ownKeys(value).length !== keys.length || !keys.every(k => {
    const d = Object.getOwnPropertyDescriptor(value,k); return !!d && 'value' in d && d.enumerable;
  })) return invalid('unexpected or missing fields');
  return value as Record<string,unknown>;
}
function id(v: unknown): string {
  if (typeof v !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(v) || ['__proto__','constructor','prototype'].includes(v)) return invalid('identifier');
  return v;
}
function plain(v: unknown, max: number): string {
  if (typeof v !== 'string' || !v.length || v.length > max || v.trim() !== v || /[\p{Cc}\p{Cf}<>]/u.test(v)) return invalid('text');
  return v;
}
function description(v: unknown): string | null { return v === null ? null : plain(v,1000); }
function base(r: Record<string,unknown>): Base {
  const state = r.state;
  if (state !== 'indicative' && state !== 'draft' && state !== 'archived') return invalid('state');
  const order = r.order;
  if (typeof order !== 'number' || !Number.isSafeInteger(order) || order < 0 || order > 100000 || Object.is(order,-0)) return invalid('order');
  const descriptionFr = description(r.descriptionFr), descriptionAr = description(r.descriptionAr);
  if ((descriptionFr === null) !== (descriptionAr === null)) return invalid('bilingual description');
  return {id:id(r.id),nameFr:plain(r.nameFr,160),nameAr:plain(r.nameAr,160),descriptionFr,descriptionAr,order,state};
}
function mode(v: unknown): DiscoveryMode { if (v !== 'browse' && v !== 'placeholder') return invalid('mode'); return v; }
function family(v: unknown): Family {
  const r = record(v,[...baseKeys,'mode']); return {...base(r),mode:mode(r.mode)};
}
function subcategory(v: unknown): Subcategory {
  const r = record(v,[...baseKeys,'mode','familyId']); return {...base(r),mode:mode(r.mode),familyId:id(r.familyId)};
}
function model(v: unknown): Model {
  const r = record(v,[...baseKeys,'subcategoryId','asset']);
  const asset = r.asset;
  if (asset !== null && (typeof asset !== 'string' || !(existingAssets as readonly string[]).includes(asset))) return invalid('unknown asset');
  return {...base(r),subcategoryId:id(r.subcategoryId),asset};
}
function activity(v: unknown): Activity {
  const r = record(v,[...baseKeys,'category']);
  if (r.category !== 'liberal' && r.category !== 'commerce') return invalid('activity category');
  const b = base(r); if (b.id === 'other') return invalid('reserved Other choice');
  return {...b,category:r.category};
}
function rows<T extends Base>(value: unknown, parse: (v: unknown)=>T): T[] {
  if (!Array.isArray(value) || value.length > 1000 || Reflect.ownKeys(value).length !== value.length+1) return invalid('collection');
  const result:T[] = [];
  for (let i=0;i<value.length;i++) {
    const d = Object.getOwnPropertyDescriptor(value,String(i));
    if (!d || !('value' in d) || !d.enumerable) return invalid('array entry');
    result.push(parse(d.value));
  }
  if (new Set(result.map(r=>r.id)).size !== result.length) return invalid('duplicate id');
  return result;
}
export function validateTaxonomy(value: unknown): Taxonomy {
  const r = record(value,['families','subcategories','models','activities']);
  const families = rows(r.families,family), subcategories = rows(r.subcategories,subcategory), models = rows(r.models,model), activities = rows(r.activities,activity);
  const familyIds = new Set(families.map(x=>x.id)), subcategoryIds = new Set(subcategories.map(x=>x.id));
  if (subcategories.some(x=>!familyIds.has(x.familyId))) return invalid('orphan subcategory');
  if (models.some(x=>!subcategoryIds.has(x.subcategoryId))) return invalid('orphan model');
  return {families,subcategories,models,activities};
}
function ordered<T extends Base>(rows: readonly T[]): T[] {
  return [...rows].sort((a,b)=>a.order-b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
function label(r: Base) { return {id:r.id,nameFr:r.nameFr,nameAr:r.nameAr,descriptionFr:r.descriptionFr,descriptionAr:r.descriptionAr,order:r.order}; }
/** Local preview of the public allowlist; it is NOT connected to a public route. */
export function projectDiscoveryPreview(value: unknown) {
  const data = validateTaxonomy(value);
  const families = ordered(data.families.filter(x=>x.state==='indicative'));
  const browsableFamilies = new Set(families.filter(x=>x.mode==='browse').map(x=>x.id));
  const subcategories = ordered(data.subcategories.filter(x=>x.state==='indicative' && browsableFamilies.has(x.familyId)));
  const browsableSubcategories = new Set(subcategories.filter(x=>x.mode==='browse').map(x=>x.id));
  const models = ordered(data.models.filter(x=>x.state==='indicative' && browsableSubcategories.has(x.subcategoryId)));
  const activities = ordered(data.activities.filter(x=>x.state==='indicative'));
  return {orderable:false as const,
    families: families.map(x=>({...label(x),mode:x.mode})),
    subcategories: subcategories.map(x=>({...label(x),mode:x.mode,familyId:x.familyId})),
    models: models.map(x=>({...label(x),subcategoryId:x.subcategoryId,asset:x.asset,orderable:false as const})),
    activities: activities.map(x=>({...label(x),category:x.category})),
    other: {id:'other' as const, requiresText:true as const}
  };
}
