// Explicit, bounded data-projection tick. No timer, service, tool dispatch or enrollment authority.
// Integrate only with the existing owner-authorized scheduler. Trusted caller owns transport timeouts.
import {syncWorkflowProjection} from './shared-projection-relay.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DENIED=Symbol('denied');
export function createProjectionTickRunner({authorize,maxStreams=8,batchSize=16}={}){
  if(typeof authorize!=='function'||!Number.isSafeInteger(maxStreams)||maxStreams<1||maxStreams>32||
     !Number.isSafeInteger(batchSize)||batchSize<1||batchSize>64)throw Error('PROJECTION_TICK_CONFIG_INVALID');
  let active=false;
  return Object.freeze({
    async tick(jobs){
      if(active)return {status:'BUSY',results:[]};
      if(!Array.isArray(jobs)||jobs.length>maxStreams)throw Error('PROJECTION_TICK_JOBS_INVALID');
      const seen=new Set(), normalized=[];
      // Preflight entire batch before allocating key copies or making network calls.
      for(const j of jobs){
        const id=j?.workflowId,c=j?.config,t=j?.transport;
        if(typeof id!=='string'||!id||id.length>128||typeof c?.streamId!=='string'||!UUID.test(c.streamId)||
           !Buffer.isBuffer(c.key)||c.key.length!==32||typeof j?.store?.verifiedEventDigests!=='function'||
           typeof t?.checkpoint!=='function'||typeof t?.ingest!=='function'||seen.has(c.streamId))
          throw Error('PROJECTION_TICK_JOBS_INVALID');
        seen.add(c.streamId);
        normalized.push({id,config:{streamId:c.streamId,key:c.key},store:j.store,transport:t});
      }
      active=true;
      const results=[],work=[];
      try{
        for(const j of normalized)work.push({...j,config:{...j.config,key:Buffer.from(j.config.key)}});
        for(let i=0;i<work.length;i++){
          const j=work[i];
          const allowed=async()=>{
            let yes=false;
            try{yes=(await authorize(Object.freeze({workflowId:j.id,streamId:j.config.streamId})))===true;}catch{}
            if(!yes)throw DENIED;
          };
          try{
            await allowed();
            const t={
              checkpoint:async(id)=>{await allowed();return j.transport.checkpoint(id);},
              ingest:async(event)=>{await allowed();return j.transport.ingest(event);}
            };
            const r=await syncWorkflowProjection(j.store,j.id,j.config,t,{batchSize});
            results.push({index:i,status:'CONFIRMED',confirmedSeq:r.confirmedSeq,processed:r.processed,hasMore:r.hasMore});
          }catch(e){
            // No raw exception/secret, no blind retry and no local journal mutation.
            results.push({index:i,status:e===DENIED?'DENIED':'UNCONFIRMED'});
          }
        }
        return {status:'COMPLETE',results};
      }finally{
        for(const j of work)j.config.key.fill(0);
        active=false;
      }
    }
  });
}
