import {createHash} from 'node:crypto';

// LAB only: an admission decision is NOT a sanitization verdict.
// No caller-selected paths, file names, storage credentials, rendering or I/O.
// Transport must independently enforce its byte limit before buffering.
// Only candidate SVG/PDF originals may enter a private quarantine.
export const MAX_ORIGINAL_BYTES=2_000_000;
const denied=()=>Object.freeze({status:'denied'});
export function inspectOriginal(declaredMime,bytes){
 if(declaredMime!=='image/svg+xml'&&declaredMime!=='application/pdf')return denied();
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>MAX_ORIGINAL_BYTES)return denied();
 const snapshot=Buffer.from(bytes);
 if(declaredMime==='image/svg+xml'){
  // Deliberately restrictive initial profile: UTF-8, direct svg root marker.
  // This does not parse XML or assert that the content is safe.
  let prefix;
  try{prefix=new TextDecoder('utf-8',{fatal:true}).decode(snapshot);}catch{return denied();}
  if(!/^[ \t\r\n]*<svg(?=[ \t\r\n/>])/.test(prefix)||prefix.includes('\u0000'))return denied();
 }else{
  // A magic header is a type hint, not a PDF parser or proof of validity.
  if(!/^%PDF-(?:1\.[0-7]|2\.0)(?:\r\n|\r|\n)/.test(snapshot.subarray(0,16).toString('latin1')))return denied();
 }
 return Object.freeze({status:'quarantine_only',mime:declaredMime,
  size:snapshot.length,sha256:createHash('sha256').update(snapshot).digest('hex'),
  renderable:false,downloadable:false,manufacturable:false});
}
