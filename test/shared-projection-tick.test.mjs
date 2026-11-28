import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {WorkflowStore} from '../src/workflow-store.mjs';
import {createProjectionTickRunner} from '../src/shared-projection-tick.mjs';
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
function fixture(){
 const root=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'rc-projection-tick-')));
 const s=new WorkflowStore({directory:path.join(root,'store'),allowedRoots:[root],device:'fixture',configSha256:'1'.repeat(64),authority:{profileId:'default',tier:'FULL_POWER',capabilities:['filesystem.full','workflow.durable','workflow.scheduler']}});
 for(const id of ['a','b']){s.create({id,root,goal:'Synthetic',acceptance:['Exact readback'],steps:[{id:'first',title:'Inspect'}]});for(let i=1;i<=3;i++)s.note({id,expectedRevision:i,kind:'fact',text:'synthetic-'+i});}
 function job(id,streamId){
  const events=[];let calls=0;
  const transport={async checkpoint(){calls++;return {seq:events.length,commitment:events.at(-1)?.commitment??null};},async ingest(e){calls++;assert.equal(e.seq,events.length+1);events.push(e);return 'INSERTED';}};
  return {events,get calls(){return calls},job:{workflowId:id,config:{streamId,key:Buffer.alloc(32,7)},store:s,transport}};
 }
 return {a:job('a',A),b:job('b',B),s,close(){s.close();fs.rmSync(root,{recursive:true,force:true});}};
}
test('bounded ticks drain both enrolled streams without modifying source or leaking key',async()=>{
 const f=fixture();try{
  const r=createProjectionTickRunner({authorize:()=>true,batchSize:2,maxStreams:2});
  const first=await r.tick([f.a.job,f.b.job]);
  assert.deepEqual(first.results.map(x=>[x.status,x.confirmedSeq,x.processed,x.hasMore]),[['CONFIRMED',2,2,true],['CONFIRMED',2,2,true]]);
  const second=await r.tick([f.a.job,f.b.job]);
  assert.deepEqual(second.results.map(x=>[x.confirmedSeq,x.hasMore]),[[4,false],[4,false]]);
  assert.equal(f.s.get('a').state.revision,4);assert.equal(f.s.get('b').state.revision,4);
  assert.ok(f.a.job.config.key.every(x=>x===7));
  assert.ok(!JSON.stringify(second).includes(A));
 }finally{f.close();}
});
test('invalid whole batch, duplicates and over-limit fail before transport',async()=>{
 const f=fixture();try{
  const r=createProjectionTickRunner({authorize:()=>true,maxStreams:2});
  for(const jobs of [[f.a.job,f.a.job],[f.a.job,{...f.b.job,config:{streamId:'invalid',key:Buffer.alloc(32)}}],[f.a.job,f.b.job,f.b.job]])await assert.rejects(r.tick(jobs),/JOBS_INVALID/);
  assert.equal(f.a.calls+f.b.calls,0);
 }finally{f.close();}
});
test('deny and revoke between requests, preserve independent authorized stream',async()=>{
 const f=fixture();try{
  let permitted=true;
  const a=f.a.job,t=a.transport;
  a.transport={checkpoint:t.checkpoint,ingest:async e=>{const x=await t.ingest(e);permitted=false;return x;}};
  const r=createProjectionTickRunner({authorize:({streamId})=>streamId===B||permitted,batchSize:4});
  const out=await r.tick([a,f.b.job]);
  assert.deepEqual(out.results.map(x=>x.status),['DENIED','CONFIRMED']);
  assert.equal(f.a.events.length,1);assert.equal(f.b.events.length,4);
  const calls=f.a.calls;await r.tick([a]);assert.equal(f.a.calls,calls);
  permitted=true;a.transport=t;
  assert.equal((await r.tick([a])).results[0].confirmedSeq,4);
 }finally{f.close();}
});
test('lost receipt stays unconfirmed, next explicit tick reconciles from remote',async()=>{
 const f=fixture();try{
  const a=f.a.job,t=a.transport;
  a.transport={checkpoint:t.checkpoint,ingest:async e=>{await t.ingest(e);throw Error('synthetic private error');}};
  const r=createProjectionTickRunner({authorize:()=>true});
  const first=await r.tick([a]);
  assert.deepEqual(first.results,[{index:0,status:'UNCONFIRMED'}]);assert.equal(f.a.events.length,1);
  a.transport=t;const second=await r.tick([a]);assert.equal(second.results[0].confirmedSeq,4);assert.equal(second.results[0].processed,3);
 }finally{f.close();}
});
test('overlapping tick on same runner is BUSY; authorization failure sends nothing',async()=>{
 const f=fixture();try{
  let release;const gate=new Promise(r=>{release=r});
  const r=createProjectionTickRunner({authorize:async()=>{await gate;return true;}});
  const first=r.tick([f.a.job]);assert.deepEqual(await r.tick([f.a.job]),{status:'BUSY',results:[]});release();await first;
  const denied=createProjectionTickRunner({authorize:()=>{throw Error('synthetic');}});
  assert.equal((await denied.tick([f.b.job])).results[0].status,'DENIED');assert.equal(f.b.calls,0);
 }finally{f.close();}
});
