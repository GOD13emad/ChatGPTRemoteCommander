// Review-only shared projection: no network client, no auto-enrollment, no runtime activation.
import { createHmac } from 'node:crypto';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX=/^[0-9a-f]{64}$/;
export function projectWorkflowEvents(store, workflowId, {streamId, key, after=0, limit=128}){
  if(typeof streamId!=='string'||!UUID.test(streamId)||!Buffer.isBuffer(key)||key.length!==32||
    !Number.isSafeInteger(after)||after<0||!Number.isSafeInteger(limit)||limit<1||limit>256)
    throw Error('PROJECTION_INVALID_CONFIG');
  // The trusted local caller must verify enrollment and supply a stable private key.
  // WorkflowStore.export verifies the chain, snapshot and coherent read transaction.
  const {bundle}=store.export(workflowId);
  if(bundle.state.id!==workflowId||bundle.events.length!==bundle.state.revision||after>bundle.state.revision)
    throw Error('PROJECTION_SOURCE_OR_CURSOR_INVALID');
  return bundle.events.slice(after,after+limit).map((e,i)=>{
    const seq=after+i+1;
    if(!HEX.test(e.sha256))throw Error('PROJECTION_INVALID_EVENT_DIGEST');
    const commitment=createHmac('sha256',key).update(JSON.stringify(['rc-projection-v1',streamId,seq,e.sha256])).digest('hex');
    return {streamId,seq,commitment};
  });
}

