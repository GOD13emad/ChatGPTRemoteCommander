// Source-only relay candidate. Trusted caller supplies enrolled stream and authenticated transport.
import {projectWorkflowEvents} from './shared-projection-events.mjs';
const HEX=/^[0-9a-f]{64}$/;
function validatedCheckpoint(cp){
  if(!cp||Object.getPrototypeOf(cp)!==Object.prototype||Object.keys(cp).sort().join(',')!=='commitment,seq'||
    !Number.isSafeInteger(cp.seq)||cp.seq<0||
    (cp.seq===0?cp.commitment!==null:typeof cp.commitment!=='string'||!HEX.test(cp.commitment)))
    throw Error('PROJECTION_INVALID_REMOTE_CHECKPOINT');
  return {seq:cp.seq,commitment:cp.commitment};
}
function verifyLocal(store,id,config,cp){
  // Never treat remote cursor as execution authority or authorize deletion of local journal.
  if(cp.seq===0){projectWorkflowEvents(store,id,{...config,after:0,limit:1});return;}
  let event;
  try{[event]=projectWorkflowEvents(store,id,{...config,after:cp.seq-1,limit:1});}
  catch(e){throw Error('PROJECTION_REMOTE_DIVERGENCE',{cause:e});}
  if(!event||event.seq!==cp.seq||event.commitment!==cp.commitment)
    throw Error('PROJECTION_REMOTE_DIVERGENCE');
}
export async function syncWorkflowProjection(store,id,config,transport,{batchSize=128}={}){
  if(!Number.isSafeInteger(batchSize)||batchSize<1||batchSize>256||
    typeof transport?.checkpoint!=='function'||typeof transport?.ingest!=='function')
    throw Error('PROJECTION_INVALID_RELAY_CONFIG');
  // Check local authority, source and key before any transport call.
  projectWorkflowEvents(store,id,{...config,after:0,limit:1});
  const first=validatedCheckpoint(await transport.checkpoint(config.streamId));
  verifyLocal(store,id,config,first);
  const batch=projectWorkflowEvents(store,id,{...config,after:first.seq,limit:batchSize});
  let inserted=0,replayed=0;
  for(const event of batch){
    const status=await transport.ingest(event);
    if(status==='INSERTED')inserted++;else if(status==='REPLAY')replayed++;
    else throw Error('PROJECTION_INVALID_INGEST_RECEIPT');
  }
  const last=validatedCheckpoint(await transport.checkpoint(config.streamId));
  verifyLocal(store,id,config,last);
  const expected=batch.at(-1)?.seq??first.seq;
  if(last.seq<expected)throw Error('PROJECTION_ACK_UNCONFIRMED');
  const hasMore=projectWorkflowEvents(store,id,{...config,after:last.seq,limit:1}).length>0;
  return {initialSeq:first.seq,confirmedSeq:last.seq,inserted,replayed,processed:batch.length,hasMore};
}
