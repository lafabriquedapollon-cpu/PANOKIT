import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scenario,allowedDocument,ORIGIN} from './boundary.mjs';
for(const lang of ['fr','ar']) for(const width of [390,1440]) test(`scenario ${lang}-${width}`,()=>{
 const s=scenario(lang,width);assert.equal(s.dir,lang==='ar'?'rtl':'ltr');assert(allowedDocument(s.catalogue));assert(allowedDocument(s.studio));assert.equal(new URL(s.studio).searchParams.get('lang'),lang);assert.equal(s.width,width);
});
for(const path of ['/studio','/prix-livraison','/catalogue/enseignes/lumineuses/caisson-rectangulaire'])test(`allow ${path}`,()=>assert(allowedDocument(ORIGIN+path)));
for(const url of [ORIGIN+'/j07-lab',ORIGIN+'/bat/react-proof',ORIGIN+'/workshop/react-proof',ORIGIN+'/api',ORIGIN+'/action',ORIGIN+'/checkout','http://127.0.0.1:39177/studio','https://example.invalid/studio','http://name:pass@127.0.0.1:3000/studio','not a URL'])test(`deny ${url}`,()=>assert(!allowedDocument(url)));
for(const [lang,w] of [['en',390],['ar',320],['fr','390']])test(`reject ${lang}-${w}`,()=>assert.throws(()=>scenario(lang,w)));
