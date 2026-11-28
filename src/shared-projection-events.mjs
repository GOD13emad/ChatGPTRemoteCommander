// Review-only shared projection: no network client, no auto-enrollment, no runtime activation.
import { createHmac } from 'node:crypto';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX=/^[0-9a-f]{64}$/;
export function projectWorkflowEvents(store, workflowId, {streamId, key, after=0, limit=128}){
  if(typeof streamId!=='string'||!UUID.test(streamId)||!Buffer.isBuffer(key)||key.length!==32||
    !Number.isSafeInteger(after)||after<0||!Number.isSafeInteger(limit)||limit<1||limit>256)
    throw Error('PROJECTION_INVALID_CONFIG');
  // Trusted local enrollment/key input; never send raw event bodies or source paths.
  const page=store.verifiedEventDigests(workflowId,{after,limit});
  if(!Number.isSafeInteger(page.revision)||after>page.revision||!Array.isArray(page.events)||
    page.events.length!==Math.min(limit,page.revision-after))
    throw Error('PROJECTION_SOURCE_OR_CURSOR_INVALID');
  return page.events.map((e,i)=>{
    const seq=after+i+1;
    if(e.seq!==seq||!HEX.test(e.digest))throw Error('PROJECTION_INVALID_EVENT_DIGEST');
    const commitment=createHmac('sha256',key).update(JSON.stringify(['rc-projection-v1',streamId,seq,e.digest])).digest('hex');
    return {streamId,seq,commitment};
  });
}

