import { createHash } from 'node:crypto';
import { industrialDigest, parseIndustrialRevision, readApprovedPilotFormat, type IndustrialRevision, type PublicFormat } from './industrial-admission';

// Candidate only. No authority issuance, network, SQL, routes or publication.
// Technical bounds constrain payload complexity, not manufacturer capabilities.
const SCHEMA = 'panokit-industrial-v2' as const;
type Obj = Record<string, unknown>;
const obj = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x) && (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);
const exact = (x: unknown, keys: readonly string[]): x is Obj => obj(x) && Reflect.ownKeys(x).length === keys.length && keys.every(k => Object.hasOwn(x,k) && Object.getOwnPropertyDescriptor(x,k)?.get === undefined && Object.getOwnPropertyDescriptor(x,k)?.set === undefined);
const id = (x: unknown): x is string => typeof x === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(x);
const hash = (x: unknown): x is string => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const text = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 500 && x.trim() === x && !/[\p{Cc}\p{Cf}]/u.test(x);
const uint = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0 && !Object.is(x,-0);
const pos = (x: unknown): x is number => uint(x) && x > 0;
const isOne = <T extends string>(x:unknown, vals:readonly T[]): x is T => typeof x === 'string' && (vals as readonly string[]).includes(x);
const fail = (): never => { throw Error('INVALID_INDUSTRIAL_V2'); };
const freeze = <T>(x:T): Readonly<T> => Object.freeze(x);
const byId = <T extends {id:string}>(a:T,b:T) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const dense = (x: unknown): x is unknown[] => Array.isArray(x) && Object.keys(x).length === x.length && Array.from({length:x.length},(_,i)=>i).every(i=>Object.hasOwn(x,i));
const units = ['piece','mm','mm2','g'] as const;
const uses = ['indoor','outdoor','both'] as const;

function dimensions(x:unknown,r:IndustrialRevision) {
  if(!exact(x,['widthToleranceMm','heightToleranceMm','depthToleranceMm','massG']) || !uint(x.widthToleranceMm) || !uint(x.heightToleranceMm) || !uint(x.depthToleranceMm) || !pos(x.massG) || x.widthToleranceMm>=r.widthMm || x.heightToleranceMm>=r.heightMm || x.depthToleranceMm>=r.depthMm) return fail();
  return freeze({widthToleranceMm:x.widthToleranceMm,heightToleranceMm:x.heightToleranceMm,depthToleranceMm:x.depthToleranceMm,massG:x.massG});
}
function bom(x:unknown) {
  if(!Array.isArray(x)||x.length<1||x.length>256||!dense(x)) return fail();
  const rows=x.map((v:unknown)=>{
    if(!exact(v,['id','partRef','material','finish','quantity','unit'])||!id(v.id)||!text(v.partRef)||!text(v.material)||!text(v.finish)||!pos(v.quantity)||!isOne(v.unit,units)) return fail();
    return freeze({id:v.id,partRef:v.partRef,material:v.material,finish:v.finish,quantity:v.quantity,unit:v.unit});
  });
  if(rows.length!==new Set(rows.map(r=>r.id)).size) return fail();
  return freeze(rows.sort(byId));
}
function electrical(x:unknown) {
  if(!exact(x,['lighting','supply','ratedVoltageMv','ratedPowerMw','use'])||!text(x.lighting)||!text(x.supply)||!pos(x.ratedVoltageMv)||!pos(x.ratedPowerMw)||!isOne(x.use,uses)) return fail();
  return freeze({lighting:x.lighting,supply:x.supply,ratedVoltageMv:x.ratedVoltageMv,ratedPowerMw:x.ratedPowerMw,use:x.use});
}
function mounting(x:unknown) {
  if(!exact(x,['method','allowedSupports','installationInstructions','installerResponsibility'])||!text(x.method)||!text(x.allowedSupports)||!text(x.installationInstructions)||!text(x.installerResponsibility))return fail();
  return freeze({method:x.method,allowedSupports:x.allowedSupports,installationInstructions:x.installationInstructions,installerResponsibility:x.installerResponsibility});
}
function artwork(x:unknown,r:IndustrialRevision) {
  if(!exact(x,['usableWidthMm','usableHeightMm','frArRules','logoRules'])||!pos(x.usableWidthMm)||!pos(x.usableHeightMm)||x.usableWidthMm>r.widthMm||x.usableHeightMm>r.heightMm||!text(x.frArRules)||!text(x.logoRules))return fail();
  return freeze({usableWidthMm:x.usableWidthMm,usableHeightMm:x.usableHeightMm,frArRules:x.frArRules,logoRules:x.logoRules});
}
function packaging(x:unknown,massG:number) {
  if(!exact(x,['widthMm','heightMm','depthMm','grossMassG','transportConstraints'])||!pos(x.widthMm)||!pos(x.heightMm)||!pos(x.depthMm)||!pos(x.grossMassG)||x.grossMassG<massG||!text(x.transportConstraints))return fail();
  // Kits may be disassembled: packed dimensions need not exceed assembled dimensions.
  return freeze({widthMm:x.widthMm,heightMm:x.heightMm,depthMm:x.depthMm,grossMassG:x.grossMassG,transportConstraints:x.transportConstraints});
}
function commercial(x:unknown) {
  if(!exact(x,['currency','factoryCostMinor','leadMinDays','leadMaxDays','conditions'])||x.currency!=='MAD'||!uint(x.factoryCostMinor)||!uint(x.leadMinDays)||!uint(x.leadMaxDays)||x.leadMinDays>x.leadMaxDays||!text(x.conditions))return fail();
  return freeze({currency:'MAD' as const,factoryCostMinor:x.factoryCostMinor,leadMinDays:x.leadMinDays,leadMaxDays:x.leadMaxDays,conditions:x.conditions});
}
function quality(x:unknown) {
  if(!exact(x,['inspection','acceptanceCriteria','afterSalesLimits'])||!text(x.inspection)||!text(x.acceptanceCriteria)||!text(x.afterSalesLimits))return fail();
  return freeze({inspection:x.inspection,acceptanceCriteria:x.acceptanceCriteria,afterSalesLimits:x.afterSalesLimits});
}
function manufacturer(x:unknown) {
  if(!exact(x,['reference','documentVersion','documentDate'])||!text(x.reference)||!text(x.documentVersion)||typeof x.documentDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x.documentDate)) return fail();
  const d=new Date(x.documentDate+'T00:00:00.000Z');
  if(!Number.isFinite(d.valueOf())||d.toISOString().slice(0,10)!==x.documentDate)return fail();
  return freeze({reference:x.reference,documentVersion:x.documentVersion,documentDate:x.documentDate});
}
export type IndustrialValidationSection='structure'|'legacy'|'dimensions'|'manufacturer'|'bom'|'electrical'|'mounting'|'artwork'|'packaging'|'commercial'|'quality';
function normalize(x:unknown,stage:(section:IndustrialValidationSection)=>void=()=>{}) {
  stage('structure');
  if(!exact(x,['schema','legacy','manufacturer','details'])||x.schema!==SCHEMA||!exact(x.details,['dimensions','bom','electrical','mounting','artwork','packaging','commercial','quality']))return fail();
  stage('legacy');
  const legacy=parseIndustrialRevision(x.legacy);
  if(!legacy) return fail();
  const d=x.details;
  stage('dimensions');
  const dim=dimensions(d.dimensions,legacy);
  stage('manufacturer');
  const maker=manufacturer(x.manufacturer);
  stage('bom');
  const parts=bom(d.bom);
  stage('electrical');
  const electricity=electrical(d.electrical);
  stage('mounting');
  const mount=mounting(d.mounting);
  stage('artwork');
  const art=artwork(d.artwork,legacy);
  stage('packaging');
  const pack=packaging(d.packaging,dim.massG);
  stage('commercial');
  const cost=commercial(d.commercial);
  stage('quality');
  const checks=quality(d.quality);
  return freeze({schema:SCHEMA,legacy,manufacturer:maker,details:freeze({dimensions:dim,bom:parts,electrical:electricity,mounting:mount,artwork:art,packaging:pack,commercial:cost,quality:checks})});
}
/** Pure server-side document diagnostics; no authority, storage, approval,
 * evidence verification or commercial eligibility. First blocking section only. */
export function diagnoseIndustrialV2(x:unknown):Readonly<{valid:true}|{valid:false;section:IndustrialValidationSection}> {
  let section:IndustrialValidationSection='structure';
  try{normalize(x,value=>{section=value;});return freeze({valid:true as const});}
  catch{return freeze({valid:false as const,section});}
}
export type IndustrialV2 = ReturnType<typeof normalize>;
export function parseIndustrialV2(x:unknown):IndustrialV2|null {try{return normalize(x);}catch{return null;}}
export function industrialV2Digest(x:unknown):string {
  const r=normalize(x);
  return createHash('sha256').update('PANOKIT/INDUSTRIAL/V2\0','utf8').update(JSON.stringify(r),'utf8').digest('hex');
}
// Only a trusted consistent server-side snapshot may supply both approvals.
// A digest is integrity, not a signature or proof of human/role authority.
export type V2SnapshotPort={readSnapshot():Promise<unknown>};
export type Binding = Readonly<{modelId:IndustrialRevision['modelId'];formatId:string;revision:number;legacyDigest:string;industrialV2Digest:string}>;
type Verified=Readonly<{format:PublicFormat;binding:Binding}>;
async function verifySnapshot(raw:unknown):Promise<Verified|null> {
  if(!exact(raw,['document','legacyApproval','v2Approval']))return null;
  const doc=parseIndustrialV2(raw.document), a=raw.v2Approval;
  if(!doc||!exact(a,['schema','modelId','formatId','revision','legacyDigest','digest','status'])||a.schema!==SCHEMA||a.status!=='approved')return null;
  const l=doc.legacy, legacyDigest=industrialDigest(l), v2Digest=industrialV2Digest(doc);
  if(a.modelId!==l.modelId||a.formatId!==l.formatId||a.revision!==l.revision||!hash(a.legacyDigest)||a.legacyDigest!==legacyDigest||!hash(a.digest)||a.digest!==v2Digest)return null;
  const format=await readApprovedPilotFormat({readSnapshot:async()=>({revision:l,approval:raw.legacyApproval})});
  if(!format)return null;
  return freeze({format,binding:freeze({modelId:l.modelId,formatId:l.formatId,revision:l.revision,legacyDigest,industrialV2Digest:v2Digest})});
}
export async function readVerifiedV2(port:V2SnapshotPort):Promise<Verified|null>{try{return await verifySnapshot(await port.readSnapshot());}catch{return null;}}
// Public projection excludes manufacturer, costs, documents, BOM and digests.
// Bounded batch of one snapshot, no claim of actual atomic database read.
// Duplicated format identity or invalid entry fails the entire batch closed.
export async function readPublicPilotFormats(port:V2SnapshotPort):Promise<readonly PublicFormat[]|null>{
  try {
    const raw=await port.readSnapshot();
    if(!Array.isArray(raw)||raw.length>256||!dense(raw))return null;
    const results:PublicFormat[]=[];
    for(const entry of raw){const verified=await verifySnapshot(entry);if(!verified)return null;results.push(verified.format);}
    if(new Set(results.map(r=>r.id)).size!==results.length)return null;
    return freeze(results.sort(byId));
  }catch{return null;}
}
// J06 currently checks only the legacy digest. This compatibility predicate
// requires a future trusted tariff binding to BOTH digests; it is not a quote,
// not an approval generator and is deliberately not wired to existing J06.
export function matchesFutureTariffBinding(binding:Binding, tariff:unknown):boolean {
  return exact(tariff,['modelId','formatId','industrialRevision','industrialDigest','industrialV2Digest']) &&
    tariff.modelId===binding.modelId && tariff.formatId===binding.formatId && tariff.industrialRevision===binding.revision &&
    tariff.industrialDigest===binding.legacyDigest && tariff.industrialV2Digest===binding.industrialV2Digest;
}
