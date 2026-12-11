export const BASELINE='0a1276b2ffcaff6e3d7e71af2c750e3091dc6521';
export const ORIGIN='http://127.0.0.1:3000';
const paths=['/','/ar','/catalogue/enseignes','/catalogue/enseignes/lumineuses','/catalogue/enseignes/lumineuses/caisson-rectangulaire','/studio','/prix-livraison'];
const approvedVisualPaths=new Set([
 '/visuals/accueil/ACC-HERO-01.webp',
 '/visuals/accueil/ACC-CAT-01.webp',
 '/visuals/accueil/ACC-CAT-02.webp',
 '/visuals/accueil/ACC-CAT-03.webp',
 '/visuals/accueil/ACC-CAT-04.webp',
 '/visuals/accueil/ACC-CAT-05.webp',
 '/visuals/accueil/ACC-CAT-06.webp',
 '/visuals/catalogue/CAT-ENS-01.webp',
 '/visuals/catalogue/CAT-ENS-02.webp',
 '/visuals/catalogue/CAT-ENS-03.webp',
 '/visuals/catalogue/CAT-ENS-04.webp',
]);
export function matrix(){
 return ['fr','ar'].flatMap(lang=>[390,1440].flatMap(width=>[
 ['home',lang==='ar'?'/ar':'/'],['family',paths[2]],['models',paths[3]],['model',paths[4]],['studio',paths[5]],['price',paths[6]]
 ].map(([surface,path])=>({key:`${surface}-${lang}-${width}`,surface,lang,width,dir:lang==='ar'?'rtl':'ltr',url:ORIGIN+path+(surface==='home'?'':`?lang=${lang}`)}))));
}
export function allowedRequest(raw,method,type,navigation=false){
 try{
  const u=new URL(raw);
  if(u.origin!==ORIGIN||u.username||u.password||!['GET','HEAD'].includes(method))return false;
  const publicPage=paths.includes(u.pathname);
  if(navigation||type==='document')return publicPage||['/robots.txt','/sitemap.xml'].includes(u.pathname);
  if(type==='image'&&approvedVisualPaths.has(u.pathname)&&raw===ORIGIN+u.pathname)return true;
  if(publicPage&&['fetch','xhr'].includes(type))return true;
  if(['/robots.txt','/sitemap.xml'].includes(u.pathname)&&['fetch','xhr'].includes(type))return true;
  return ['script','stylesheet','image','font','media'].includes(type)&&!u.pathname.startsWith('/api/')&&/^\/(?:_next\/static\/|_next\/image$|images\/|studio-v4\/|[^/]+\.(?:ico|png|svg|webp|woff2?|jpg|jpeg)$)/i.test(u.pathname);
 }catch{return false;}
}
export function median(values){
 if(!Array.isArray(values)||values.length===0||values.some(x=>!Number.isFinite(x)||x<0))return null;
 const a=[...values].sort((x,y)=>x-y),i=Math.floor(a.length/2);
 return a.length%2?a[i]:(a[i-1]+a[i])/2;
}
export function maxSessionCLS(entries){
 let best=0,sum=0,start=null,last=null;
 for(const e of [...entries].sort((a,b)=>a.startTime-b.startTime)){
  if(e.hadRecentInput)continue;
  if(start===null||e.startTime-last>=1000||e.startTime-start>=5000){start=e.startTime;sum=0;}
  sum+=e.value;last=e.startTime;best=Math.max(best,sum);
 }
 return best;
}
export function contrastRatio(a,b){
 if(![a,b].every(x=>Array.isArray(x)&&x.length===3&&x.every(v=>Number.isFinite(v)&&v>=0&&v<=255)))return null;
 const lum=x=>x.map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
 const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
