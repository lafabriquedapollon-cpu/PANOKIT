import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matrix,ORIGIN,allowedRequest,median,maxSessionCLS,contrastRatio} from './quality-core.mjs';
test('24 unique configurations, all exact public documents',()=>{const m=matrix();assert.equal(m.length,24);assert.equal(new Set(m.map(x=>x.key)).size,24);assert.equal(m.filter(x=>x.surface==='home').length,4);for(const s of m){assert(allowedRequest(s.url,'GET','document',true));assert.equal(s.dir,s.lang==='ar'?'rtl':'ltr');}});
for(const p of ['/api','/api/private','/action','/checkout','/bat/react-proof','/workshop/react-proof','/j07-lab','/admin'])test('deny '+p,()=>{assert(!allowedRequest(ORIGIN+p,'GET','document',true));assert(!allowedRequest(ORIGIN+p,'GET','fetch'));});
for(const [url,method,type,nav] of [['https://example.invalid/','GET','document',true],['http://127.0.0.1:39177/','GET','document',true],['http://user:pass@127.0.0.1:3000/','GET','document',true],[ORIGIN+'/studio','POST','fetch',false],[ORIGIN+'/images/a.webp','GET','document',true],[ORIGIN+'/api/private.png','GET','image',false],['not a URL','GET','document',true]])test('deny '+method+' '+url+' '+type,()=>assert(!allowedRequest(url,method,type,nav)));
for(const [p,type] of [['/_next/static/chunk.js','script'],['/images/a.webp','image'],['/studio-v4/master.svg','image'],['/robots.txt','document'],['/sitemap.xml','document'],['/studio?lang=ar','fetch']])test('allow '+p,()=>assert(allowedRequest(ORIGIN+p,'GET',type)));
test('median 3 samples',()=>assert.equal(median([3,1,2]),2));
test('median even samples',()=>assert.equal(median([4,2]),3));
test('missing measurement is not zero',()=>{for(const v of [[],[0,null],[1,NaN],[-1,2]])assert.equal(median(v),null);});
test('CLS session windows ignore input and split by gap',()=>assert.equal(maxSessionCLS([{startTime:0,value:.1},{startTime:500,value:.2},{startTime:750,value:1,hadRecentInput:true},{startTime:1600,value:.25}]),.1+.2));
test('CLS window max duration',()=>{const e=Array.from({length:7},(_,i)=>({startTime:i*900,value:.1}));assert(Math.abs(maxSessionCLS(e)-.6)<1e-8);});
test('contrast black/white and invalid samples',()=>{assert.equal(contrastRatio([0,0,0],[255,255,255]),21);assert.equal(contrastRatio([0,0,0],[0,0,0]),1);assert.equal(contrastRatio([256,0,0],[0,0,0]),null);});

// Exact public home images only; no new prefix, document, fetch or origin permission.
const approvedHomeImages=['ACC-HERO-01','ACC-CAT-01','ACC-CAT-02','ACC-CAT-03','ACC-CAT-04','ACC-CAT-05','ACC-CAT-06'].map(id=>'/visuals/accueil/'+id+'.webp');
for(const path of approvedHomeImages)test('exact public image '+path,()=>{
 const url=ORIGIN+path;
 for(const method of ['GET','HEAD'])assert(allowedRequest(url,method,'image'));
 for(const method of ['POST','PUT','DELETE','OPTIONS'])assert(!allowedRequest(url,method,'image'));
 for(const type of ['document','fetch','xhr','script','stylesheet','font','media'])assert(!allowedRequest(url,'GET',type));
 assert(!allowedRequest(url,'GET','image',true));
 for(const suffix of ['?v=1','#fragment','/extra','.svg'])assert(!allowedRequest(url+suffix,'GET','image'));
 assert(!allowedRequest('https://example.invalid'+path,'GET','image'));
 assert(!allowedRequest('http://127.0.0.1:39177'+path,'GET','image'));
 assert(!allowedRequest('http://user:pass@127.0.0.1:3000'+path,'GET','image'));
});
for(const path of ['/visuals/accueil/ACC-CAT-07.webp','/visuals/accueil/ACC-HERO-02.webp','/visuals/accueil/acc-hero-01.webp','/visuals/other/ACC-HERO-01.webp','/visuals/accueil/ACC-HERO-01.png','/visuals/accueil/%41CC-HERO-01.webp','/visuals/accueil/../accueil/ACC-HERO-01.webp','/visuals/private/customer.webp'])test('deny unapproved image '+path,()=>assert(!allowedRequest(ORIGIN+path,'GET','image')));

// Four exact catalogue images; preserve every previous boundary.
const approvedCatalogueImages=['CAT-ENS-01','CAT-ENS-02','CAT-ENS-03','CAT-ENS-04'].map(id=>'/visuals/catalogue/'+id+'.webp');
for(const path of approvedCatalogueImages)test('exact public catalogue image '+path,()=>{
 const url=ORIGIN+path;
 for(const method of ['GET','HEAD'])assert(allowedRequest(url,method,'image'));
 for(const method of ['POST','PUT','PATCH','DELETE','OPTIONS'])assert(!allowedRequest(url,method,'image'));
 for(const type of ['document','fetch','xhr','script','stylesheet','font','media','other'])assert(!allowedRequest(url,'GET',type));
 assert(!allowedRequest(url,'GET','image',true));
 for(const suffix of ['?v=1','#fragment','/extra','.svg','?'])assert(!allowedRequest(url+suffix,'GET','image'));
 for(const origin of ['https://example.invalid','https://127.0.0.1:3000','http://127.0.0.1:39177','http://localhost:3000','http://user:pass@127.0.0.1:3000'])assert(!allowedRequest(origin+path,'GET','image'));
});
for(const path of ['/visuals/catalogue/CAT-ENS-05.webp','/visuals/catalogue/cat-ens-01.webp','/visuals/catalogue/CAT-ENS-01.png','/visuals/catalogue/%43AT-ENS-01.webp','/visuals/catalogue/../catalogue/CAT-ENS-01.webp','/visuals/catalogue//CAT-ENS-01.webp','/visuals/workshop/r7-hero.webp','/visuals/workshop/r7-sign.webp','/visuals/workshop/r7-store.webp','/visuals/private/customer.webp'])test('deny out-of-scope visual '+path,()=>assert(!allowedRequest(ORIGIN+path,'GET','image')));
