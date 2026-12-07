import { NextRequest, NextResponse } from "next/server";
import { config as labConfig } from "./app/preview/j10d/config";
export function proxy(request:NextRequest){
 const c=labConfig(process.env);
 if(!c||request.headers.get("host")!==new URL(c.origin).host||request.headers.get("x-forwarded-proto")!=="https")return new NextResponse("Not found",{status:404,headers:{"Cache-Control":"no-store"}});
 const nonce=Buffer.from(crypto.randomUUID()).toString("base64");
 const policy="default-src 'none'; script-src 'self' 'nonce-"+nonce+"' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src "+c.url+"; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'";
 const h=new Headers(request.headers);h.set("x-nonce",nonce);h.set("Content-Security-Policy",policy);
 const response=NextResponse.next({request:{headers:h}});
 response.headers.set("Content-Security-Policy",policy);response.headers.set("Cache-Control","private, no-store");response.headers.set("Referrer-Policy","no-referrer");response.headers.set("X-Content-Type-Options","nosniff");response.headers.set("X-Robots-Tag","noindex, nofollow");
 return response;
}
export const config={matcher:"/preview/j10d"};
