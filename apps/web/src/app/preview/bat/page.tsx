import {notFound} from 'next/navigation';
import type {Metadata} from 'next';
import PreviewBat from '@/lib/j08/preview-bat';
import {previewEnabled} from '@/lib/j08/synthetic-preview';
import '@/lib/j08/r2/r2.css';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'PANOKIT · BAT TEST_ONLY',robots:{index:false,follow:false}};
export default async function Page({searchParams}:{searchParams:Promise<{lang?:string}>}){
 if(!previewEnabled(process.env.VERCEL_ENV))notFound();
 const p=await searchParams;
 return <PreviewBat lang={p.lang==='ar'?'ar':'fr'}/>;
}
