// Same historical labels and test values as A01/A02; no manufacturer data.
const {fixture}=require('../lot2-a01/baseline-fixture.cjs');
module.exports=function createFixture(commonKeys,formatKeys){
 const taxonomy=fixture(), model='caisson-rectangulaire', second='neon-led-flexible';
 const ids=['test-included','test-optional','test-unavailable','test-missing'], statuses=['included','optional','unavailable','missing'];
 const missing=()=>({state:'missing'}), fields=(ks,fn)=>Object.fromEntries(ks.map(k=>[k,fn(k)]));
 const sheet=modelId=>({modelId,common:fields(commonKeys,missing),options:ids.map((optionId,i)=>({optionId,status:statuses[i]}))});
 const format=(id,modelId,order=1,state='draft')=>({id,modelId,nameFr:'TEST_ONLY format',nameAr:'مقاس تجريبي',order,state,common:fields(commonKeys,()=>({source:'model'})),specific:fields(formatKeys,missing),options:ids.map(optionId=>({optionId,choice:{source:'model'}}))});
 const catalogue={scope:'TEST_ONLY',sheets:[sheet(model),sheet(second)],formats:[format('test-b',model),format('test-a',model),format('test-archive',model,0,'archived'),format('test-other',second)],options:ids.map(id=>({id,nameFr:'TEST_ONLY option',nameAr:'خيار تجريبي'})),references:[{id:'test-bom',kind:'bomRef'},{id:'test-studio',kind:'studioConstraintRef'},{id:'test-tariff',kind:'tariffRef'},{id:'test-cost',kind:'factoryCostRef'}]};
 catalogue.sheets[0].common['electrical.lighting']={state:'described',value:'TEST_ONLY sample'};
 catalogue.sheets[0].common['mounting.method']={state:'not-applicable',reason:'TEST_ONLY exclusion'};
 catalogue.formats[0].common['electrical.lighting']={source:'format',datum:{state:'described',value:'TEST_ONLY override'}};
 catalogue.formats[0].specific['legacy.widthMm']={state:'described',value:10};catalogue.formats[0].specific['artwork.usableWidthMm']={state:'described',value:9};catalogue.formats[0].specific.bomRef={state:'described',value:'test-bom'};
 return {taxonomy,catalogue};
};
