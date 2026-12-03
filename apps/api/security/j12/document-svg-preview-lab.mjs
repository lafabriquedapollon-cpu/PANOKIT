import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';

// LAB-only, intentionally narrow SVG grammar. This is not a generic XML parser.
// Every accepted value is typed and reconstructed; original bytes never reach the renderer.
// Unsupported graphics remain in quarantine. PDF is not supported by this gate.
const NS='http://www.w3.org/2000/svg';
const MAX_BYTES=65536,MAX_DIM=1024,MAX_ELEMENTS=64,MAX_DEPTH=8;
const fail=()=>{throw Error('SVG_PROFILE_REJECTED')};
function number(s,{min=-4096,max=4096,integer=false}={}){
 if(typeof s!=='string'||!/^[-+]?(?:[0-9]{1,5}(?:\.[0-9]{1,4})?|\.[0-9]{1,4})$/.test(s))fail();
 const n=Number(s);if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))fail();
 return String(n);
}
function path(s){
 if(typeof s!=='string'||s.length>8192)fail();
 const tokens=s.trim().split(/[ \t\r\n]+/),out=[];
 const arity={M:2,L:2,H:1,V:1,C:6,Q:4,Z:0};
 if(tokens[0]!=='M'||tokens.length>512)fail();
 for(let i=0;i<tokens.length;){
  const c=tokens[i++];if(!Object.hasOwn(arity,c)||i+arity[c]>tokens.length)fail();
  out.push(c);for(let j=0;j<arity[c];j++)out.push(number(tokens[i++]));
 }
 return out.join(' ');
}
const required={rect:['x','y','width','height'],circle:['cx','cy','r'],ellipse:['cx','cy','rx','ry'],line:['x1','y1','x2','y2'],path:['d'],g:[]};
const styles=new Set(['fill','stroke','stroke-width','opacity']);
const positive=new Set(['width','height','r','rx','ry']);
function style(k,v){
 if(k==='fill'||k==='stroke'){if(!/^(?:none|#[0-9a-fA-F]{6})$/.test(v))fail();return v.toLowerCase();}
 return number(v,k==='opacity'?{min:0,max:1}:{min:0,max:64});
}
function attributes(raw){
 const a=Object.create(null);let rest=raw;
 while(rest.trim()){
  const m=/^[ \t\r\n]+([A-Za-z][A-Za-z0-9-]*)[ \t\r\n]*=[ \t\r\n]*"([^"]*)"/.exec(rest);
  if(!m||Object.hasOwn(a,m[1])||m[2].length>8192)fail();
  a[m[1]]=m[2];rest=rest.slice(m[0].length);
 }
 return a;
}
const attr=(k,v)=>' '+k+'="'+v+'"';
export function rebuildSvg(bytes){
 try{
  if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX_BYTES)fail();
  const input=bytes.toString('latin1');
  if(/[^\x09\x0a\x0d\x20-\x7e]/.test(input)||/[&]/.test(input)||input.includes('<!')||input.includes('<?'))fail();
  let pos=0,width=0,height=0,count=0,rootClosed=false;
  const stack=[],out=[];
  while(pos<input.length){
   const space=/^[ \t\r\n]+/.exec(input.slice(pos));if(space){pos+=space[0].length;continue;}
   if(rootClosed)fail();
   const end=input.indexOf('>',pos);if(end<0)fail();
   const token=input.slice(pos,end+1);pos=end+1;
   const closing=/^<\/([a-z]+)[ \t\r\n]*>$/.exec(token);
   if(closing){
    if(stack.pop()!==closing[1])fail();out.push('</'+closing[1]+'>');
    if(!stack.length)rootClosed=true;
    continue;
   }
   const opening=/^<([a-z]+)((?:[ \t\r\n][^<>]*)?)(\/?)>$/.exec(token);if(!opening)fail();
   const tag=opening[1];let raw=opening[2],self=opening[3]==='/';
   if(!self&&raw.endsWith('/')){self=true;raw=raw.slice(0,-1);}
   const a=attributes(raw);
   if(++count>MAX_ELEMENTS||stack.length>=MAX_DEPTH)fail();
   if(count===1){
    if(tag!=='svg'||self||a.xmlns!==NS||Object.keys(a).some(k=>!['xmlns','width','height','viewBox'].includes(k)))fail();
    width=Number(number(a.width,{min:1,max:MAX_DIM,integer:true}));height=Number(number(a.height,{min:1,max:MAX_DIM,integer:true}));
    const box=a.viewBox===undefined?[0,0,width,height].map(String):a.viewBox.trim().split(/[ \t\r\n]+/);
    if(box.length!==4)fail();
    const vb=box.map((v,i)=>number(v,i<2?{}:{min:0.01,max:4096})).join(' ');
    out.push('<svg'+attr('xmlns',NS)+attr('width',width)+attr('height',height)+attr('viewBox',vb)+'>');
    stack.push('svg');continue;
   }
   if(!stack.length||!Object.hasOwn(required,tag)||((tag==='g')===self))fail();
   const keys=required[tag],parts=[];
   for(const k of keys){
    if(!Object.hasOwn(a,k))fail();
    parts.push(attr(k,k==='d'?path(a[k]):number(a[k],positive.has(k)?{min:0.01,max:4096}:{})));
   }
   for(const k of Object.keys(a).sort()){
    if(keys.includes(k))continue;
    if(!styles.has(k))fail();parts.push(attr(k,style(k,a[k])));
   }
   out.push('<'+tag+parts.join('')+(self?'/>':'>'));
   if(!self)stack.push(tag);
  }
  if(!rootClosed||stack.length||count<2)fail();
  return Object.freeze({status:'canonical',width,height,svg:out.join('')});
 }catch{return Object.freeze({status:'denied'});}
}
const crcTable=Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;return n>>>0});
function chunk(type,data){
 const tag=Buffer.from(type),body=Buffer.concat([tag,data]),out=Buffer.alloc(data.length+12);
 out.writeUInt32BE(data.length,0);body.copy(out,4);
 let c=0xffffffff;for(const b of body)c=crcTable[(c^b)&255]^(c>>>8);
 out.writeUInt32BE((c^0xffffffff)>>>0,out.length-4);return out;
}
function encodeRGBA(data,w,h){
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w,0);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=6;
 const stride=w*4,raw=Buffer.alloc((stride+1)*h);
 for(let y=0;y<h;y++)data.copy(raw,y*(stride+1)+1,y*stride,(y+1)*stride);
 const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw,{level:6})),chunk('IEND',Buffer.alloc(0))]);
 if(png.length>4_000_000)fail();return png;
}
export async function previewSvg(original,renderRGBA){
 const denied=Object.freeze({status:'denied'});
 try{
  if(!Buffer.isBuffer(original)||!original.length||original.length>MAX_BYTES)return denied;
  const snapshot=Buffer.from(original);
  const sourceDigest=createHash('sha256').update(snapshot).digest('hex');
  const safe=rebuildSvg(snapshot);if(safe.status!=='canonical'||typeof renderRGBA!=='function')return denied;
  const result=await renderRGBA(safe.svg,safe.width,safe.height);
  if(!result||result.width!==safe.width||result.height!==safe.height||result.channels!==4||
    !Buffer.isBuffer(result.data)||result.data.length!==safe.width*safe.height*4)return denied;
  const png=encodeRGBA(Buffer.from(result.data),safe.width,safe.height);
  return Object.freeze({status:'preview_lab',mime:'image/png',width:safe.width,height:safe.height,
   sourceDigest,sha256:createHash('sha256').update(png).digest('hex'),pngBase64:png.toString('base64'),manufacturable:false});
 }catch{return denied;}
}
