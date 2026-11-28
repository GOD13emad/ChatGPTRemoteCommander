import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {projectWorkflowEvents} from './shared-projection-events.mjs';
import {syncWorkflowProjection} from './shared-projection-relay.mjs';
const [source,root,psql]=process.argv.slice(2);
const {WorkflowStore}=await import(pathToFileURL(source));
const opts={directory:path.join(root,'relay-store'),allowedRoots:[root],device:'synthetic-fixture',configSha256:'1'.repeat(64),authority:{profileId:'default',tier:'FULL_POWER',capabilities:['filesystem.full','workflow.durable','workflow.scheduler']}};
const config={streamId:'00000000-0000-4000-8000-000000000001',key:Buffer.alloc(32,7)};
const bstream='00000000-0000-4000-8000-000000000002';
const p=(user,sql)=>{
  const args=['-X','-v','ON_ERROR_STOP=1','-Atq','-d','qa_relay'];
  if(user)args.push('-U',user);args.push('-c',sql);
  const r=spawnSync(psql,args,{encoding:'utf8',timeout:10000});
  if(r.status!==0)throw Error('PROJECTION_SQL_FAILED');
  return r.stdout.trimEnd();
};
const transport={
 checkpoint:async(stream)=>{
   assert.match(stream,/^[0-9a-f-]{36}$/);
   const out=p('qa_projection_a',`SELECT seq,COALESCE(commitment,'') FROM rc_projection.checkpoint('${stream}')`);
   const [seq,commitment]=out.split('|');
   return {seq:Number(seq),commitment:commitment||null};
 },
 ingest:async(event)=>{
   assert.match(event.streamId,/^[0-9a-f-]{36}$/);assert.match(event.commitment,/^[0-9a-f]{64}$/);assert.ok(Number.isSafeInteger(event.seq));
   return p('qa_projection_a',`SELECT rc_projection.ingest('${event.streamId}',${event.seq},'${event.commitment}')`);
 }
};
let s=new WorkflowStore(opts);
try{
 s.create({id:'relay',root,goal:'Synthetic relay',acceptance:['Exact readback'],steps:[{id:'first',title:'Inspect'}]});
 for(let i=1;i<=3;i++)s.note({id:'relay',expectedRevision:i,kind:'fact',text:'synthetic note '+i});
 const local=projectWorkflowEvents(s,'relay',config);
 assert.equal(local.length,4);
 // The server commits, but the client loses the returned receipt before it can act.
 await assert.rejects(syncWorkflowProjection(s,'relay',config,{...transport,ingest:async e=>{await transport.ingest(e);throw Error('SIMULATED_ACK_LOSS');}},{batchSize:1}),/SIMULATED_ACK_LOSS/);
 assert.equal((await transport.checkpoint(config.streamId)).seq,1);
 s.close();s=new WorkflowStore(opts);
 const next=await syncWorkflowProjection(s,'relay',config,transport,{batchSize:2});
 assert.deepEqual(next,{initialSeq:1,confirmedSeq:3,inserted:2,replayed:0,processed:2,hasMore:true});
 // A forged positive transport response without a committed row is not accepted.
 await assert.rejects(syncWorkflowProjection(s,'relay',config,{...transport,ingest:async()=> 'INSERTED'},{batchSize:1}),/ACK_UNCONFIRMED/);
 assert.equal((await transport.checkpoint(config.streamId)).seq,3);
 const final=await syncWorkflowProjection(s,'relay',config,transport,{batchSize:1});
 assert.deepEqual(final,{initialSeq:3,confirmedSeq:4,inserted:1,replayed:0,processed:1,hasMore:false});
 assert.deepEqual(await syncWorkflowProjection(s,'relay',config,transport),{initialSeq:4,confirmedSeq:4,inserted:0,replayed:0,processed:0,hasMore:false});
 await assert.rejects(syncWorkflowProjection(s,'relay',config,{...transport,checkpoint:async()=>({seq:4,commitment:'f'.repeat(64)})}),/REMOTE_DIVERGENCE/);
 await assert.rejects(syncWorkflowProjection(s,'relay',config,{...transport,checkpoint:async()=>({seq:999,commitment:'f'.repeat(64)})}),/REMOTE_DIVERGENCE/);
 await assert.rejects(syncWorkflowProjection(s,'relay',config,{...transport,checkpoint:async()=>({seq:0,commitment:'f'.repeat(64)})}),/INVALID_REMOTE_CHECKPOINT/);
 await assert.rejects(transport.checkpoint(bstream),/SQL_FAILED/);
 assert.equal(p(null,"SELECT count(*) FROM rc_projection.events"),'4');
 assert.deepEqual(projectWorkflowEvents(s,'relay',config),local);
 // Alter only a synthetic DB row as fixture administrator, then prove fail-closed readback.
 p(null,`UPDATE rc_projection.events SET commitment='${'e'.repeat(64)}' WHERE stream_id='${config.streamId}' AND seq=4`);
 await assert.rejects(syncWorkflowProjection(s,'relay',config,transport),/REMOTE_DIVERGENCE/);
 p(null,`UPDATE rc_projection.events SET commitment='${local[3].commitment}' WHERE stream_id='${config.streamId}' AND seq=4`);
 assert.equal((await syncWorkflowProjection(s,'relay',config,transport)).confirmedSeq,4);
 console.log('ACTUAL_RELAY_RESTART_ACK_LOSS_FALSE_ACK_AND_DIVERGENCE_PASS');
}finally{s.close();}
