import {createRoot} from 'react-dom/client';
import {CatalogueAdminLab} from '../apps/web/src/lib/j03-admin/catalogue-lab';
import type {LabReadPort} from '../apps/web/src/lib/j03-admin/read-model';
import type {LabDraftPort} from '../apps/web/src/lib/j03-admin/draft-contract';
import type {LabReviewPort} from '../apps/web/src/lib/j03-admin/review-contract';
const read=async(path:string,params:Record<string,string>)=>{const r=await fetch('/data/'+path+'?'+new URLSearchParams(params),{cache:'no-store',credentials:'omit',redirect:'error'});if(!r.ok)throw Error('LAB');return r.json();};
const port:LabReadPort={list:({limit,cursor,query,state})=>read('list',{limit:String(limit),cursor:cursor??'',query,state:state??''}),detail:(id,section)=>read('detail',{id,section}),history:(id,{limit,cursor})=>read('history',{id,limit:String(limit),cursor:cursor??''})};
const reviewPort:LabReviewPort={open:id=>read('review',{id}),execute:async input=>{const r=await fetch('/data/review',{method:'POST',headers:{'Content-Type':'application/json','X-Panokit-Lab':'TEST_ONLY'},body:JSON.stringify(input),credentials:'omit',cache:'no-store',redirect:'error'});if(!r.ok)throw Error('LAB');return r.json();}};
const draftPort:LabDraftPort={open:id=>read('draft',{id}),save:async input=>{const r=await fetch('/data/draft',{method:'POST',headers:{'Content-Type':'application/json','X-Panokit-Lab':'TEST_ONLY'},body:JSON.stringify(input),cache:'no-store',credentials:'omit',redirect:'error'});if(!r.ok)throw Error('LAB');return r.json();}};
createRoot(document.getElementById('root')!).render(<CatalogueAdminLab port={port} reviewPort={reviewPort} draftPort={location.pathname==='/editor'?draftPort:undefined}/>);

// LAB document shell follows the actual rendered catalogue language.
const host=document.getElementById('root')!;
function syncDocumentLanguage(){
 const shell=host.querySelector('.catlab');
 const lang=shell?.getAttribute('lang')==='ar'?'ar':'fr';
 document.documentElement.lang=lang;
 document.title=lang==='ar'?'PANOKIT - الكتالوج والتسعير - LAB':'PANOKIT - Catalogue & tarifs - LAB';
}
new MutationObserver(syncDocumentLanguage).observe(host,{subtree:true,childList:true,attributes:true,attributeFilter:['lang']});
syncDocumentLanguage();
