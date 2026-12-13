import type { IncomingMessage, ServerResponse } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { createQualificationGuestSessions } from './quote-guest-sessions';
import { createQualificationPgAuthority, type QualificationAuthoritySources } from './quote-pg-authority';
import { createQualificationPgRepository, type QualificationPgConnection, type QualificationPgIdentity } from './quote-pg-qualification';
import { persistQualificationQuote, revalidateStoredQualificationQuote } from './quote-persistence';
import { createGuestHttpTransport } from './quote-guest-http-transport';

/** Actual Nest HTTP composition, not an additional LAB. Call before app.init/listen,
 * only with explicitly approved configuration and current commercial sources.
 * Not imported by default bootstrap: no real DB credentials/rights/TTL exist here. */
export function mountQualificationGuestHttp(app:INestApplication,config:Readonly<{
  origin:string;connect:QualificationPgConnection;identity:QualificationPgIdentity;lifetimeSeconds:number;
  sources:Pick<QualificationAuthoritySources,'readIndustrialV2'|'readApprovedPolicy'|'readOwnedRouting'>;
}>){
  if(!config||!config.sources||typeof config.connect!=='function'||typeof config.sources.readIndustrialV2!=='function'||typeof config.sources.readApprovedPolicy!=='function'||typeof config.sources.readOwnedRouting!=='function')throw Error('QUALIFICATION_HTTP_CONFIGURATION');
  const {origin,connect,identity,lifetimeSeconds,sources}=config;
  const store=createQualificationGuestSessions(connect,identity,lifetimeSeconds);
  const handle=createGuestHttpTransport(origin,store,async(input,bearer,revalidate)=>{
    const session=store.forBearer(bearer);
    const authority=createQualificationPgAuthority({
      ...sources,
      async lockGuestSession(client,owner){
        const result=await session.lockGuestSession(client,owner);
        if(result.active){
          // Transaction-local scope, set only after bearer proof. Not a grant or RLS policy.
          const r=await client.query("select set_config('panokit.qualification_guest_owner',$1,true) as owner",[owner]);
          if(r.command!=='SELECT'||r.rows.length!==1||r.rows[0].owner!==owner)return {sessionHash:owner,active:false};
        }
        return result;
      },
      checkGuestSession:session.checkGuestSession
    });
    const repository=createQualificationPgRepository(connect,identity,authority);
    return revalidate?revalidateStoredQualificationQuote(input,bearer,repository):persistQualificationQuote(input,bearer,repository);
  });
  app.use((req:IncomingMessage,res:ServerResponse,next:()=>void)=>{void handle(req,res).then(handled=>{if(!handled)next();}).catch(()=>{if(!res.headersSent){res.writeHead(503,{'cache-control':'no-store'});res.end();}else res.end();});});
}
