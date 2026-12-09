/** Standalone in-memory AC01 visual fixture. Bundle separately in LAB only. */
import {createRoot} from 'react-dom/client';
import {CatalogueAdminLab} from '../apps/web/src/lib/j03-admin/catalogue-lab';
import type {Summary,LabReadPort} from '../apps/web/src/lib/j03-admin/read-model';
const current:Summary={formatId:'test-ac01-r1',sequence:4,revision:2,state:'draft',orderable:false};
const previous:Summary={...current,sequence:3,revision:1,state:'approved'};
const technical=(summary:Summary,legacy:Record<string,number>)=>({summary,section:'technical',data:{legacy,manufacturer:{},details:{}}});
const after=technical(current,{widthMm:200,heightMm:50});
const fixture={scope:'TEST_ONLY',summary:current,rules:[{kind:'dimensions',requirement:'required',reason:null},{kind:'bom',requirement:'required',reason:null},{kind:'electrical',requirement:'not-applicable',reason:'synthetic-exclusion'}],deadline:'2030-01-02T00:00:00.000Z',asOf:'2030-01-03T00:00:00.000Z',comparison:{before:technical(previous,{widthMm:100,depthMm:30}),after}};
const denied={ok:false,reason:'denied'};
const port:LabReadPort={
 list:async({cursor,query,state})=>cursor?denied:{ok:true,value:{items:current.formatId.includes(query)&&(!state||state===current.state)?[current]:[],nextCursor:null}},
 detail:async(id,section)=>{if(id!==current.formatId)return denied;const data=section==='technical'?after.data:section==='evidence'?{evidence:[{kind:'dimensions',privateRef:'TEST_ONLY',sha256:'a'.repeat(64)}],legacyDigest:null,digest:null}:{};return {ok:true,value:{summary:current,section,data}};},
 history:async(id,{cursor})=>id!==current.formatId||cursor?denied:{ok:true,value:{items:[{sequence:4,revision:2,state:'draft'},{sequence:3,revision:1,state:'approved'}],nextCursor:null}}
};
const root=document.getElementById('root');if(!root)throw Error('LAB root missing');
createRoot(root).render(<CatalogueAdminLab port={port} ac01Fixture={fixture}/>);
