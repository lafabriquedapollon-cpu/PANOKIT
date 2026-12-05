import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {previewEnabled} from '@/lib/j08/synthetic-preview';
export const dynamic='force-dynamic';
export const runtime='nodejs';
// Fixed synthetic drawing only; no user SVG, file path, customer data or inputs.
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="600" height="260"><rect width="600" height="260" fill="#f8f6f2"/><rect x="65" y="45" width="470" height="170" rx="10" fill="#252525"/><rect x="85" y="65" width="430" height="130" rx="4" fill="#fff"/><path d="M110 90H490M110 170H490" stroke="#f36b0a" stroke-width="4"/><text x="300" y="127" text-anchor="middle" font-family="sans-serif" font-size="30" font-weight="bold" fill="#252525">PANOKIT</text><text x="300" y="154" text-anchor="middle" font-family="sans-serif" font-size="18" fill="#a74300">TEST ONLY - V02</text></svg>';
const digest=(bytes:Buffer|string)=>createHash('sha256').update(bytes).digest('hex');
const common={'cache-control':'no-store','x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow'};
export async function GET(){
 if(!previewEnabled(process.env.VERCEL_ENV))return new Response(null,{status:404,headers:common});
 try{const png=await sharp(Buffer.from(svg),{limitInputPixels:156000,failOn:'error'}).png().toBuffer();
 return new Response(new Uint8Array(png),{headers:{...common,'content-type':'image/png','content-length':String(png.length),'x-bat-fixture-length':String(png.length),'x-bat-source-sha256':digest(svg),'x-bat-preview-sha256':digest(png)}});}
 catch{return new Response(null,{status:503,headers:common});}
}
