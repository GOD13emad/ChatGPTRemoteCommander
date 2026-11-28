import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {WorkflowStore} from '../src/workflow-store.mjs';
import {projectWorkflowEvents} from '../src/shared-projection-events.mjs';
import {syncWorkflowProjection} from '../src/shared-projection-relay.mjs';
const config={streamId:'00000000-0000-4000-8000-000000000001',key:Buffer.alloc(32,7)};
const fixture=()=>{
 const root=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'rc-projection-source-')));
 const opts={directory:path.join(root,'store'),allowedRoots:[root],device:'fixture',configSha256:'1'.repeat(64),authority:{profileId:'default',tier:'FULL_POWER',capabilities:['filesystem.full','workflow.durable','workflow.scheduler']}};
 const s=new WorkflowStore(opts);
 s.create({id:'sample',root,goal:'Synthetic private goal',acceptance:['Exact readback'],steps:[{id:'first',title:'Inspect'}]});
 s.note({id:'sample',expectedRevision:1,kind:'fact',text:'synthetic private note'});
 return {root,opts,s,dispose(){s.close();fs.rmSync(root,{recursive:true,force:true});}};
};
test('verified digest page is bounded, ordered and contains no raw project fields',()=>{
 const f=fixture();try{
   const first=f.s.verifiedEventDigests('sample',{after:0,limit:1});
   assert.deepEqual(Object.keys(first).sort(),['events','revision']);
   assert.equal(first.revision,2);
   assert.deepEqual(Object.keys(first.events[0]).sort(),['digest','seq']);
   assert.equal(first.events[0].seq,1);assert.match(first.events[0].digest,/^[a-f0-9]{64}$/);
   assert.equal(f.s.verifiedEventDigests('sample',{after:1}).events[0].seq,2);
   assert.deepEqual(f.s.verifiedEventDigests('sample',{after:2}).events,[]);
   for(const args of [{after:-1},{after:3},{limit:257},{limit:0},{after:0.5}])assert.throws(()=>f.s.verifiedEventDigests('sample',args),/PROJECTION_CURSOR_INVALID/);
   f.s.export=()=>{throw Error('full export must not be used');};
   const out=projectWorkflowEvents(f.s,'sample',config);
   assert.equal(out.length,2);
   assert.ok(out.every(e=>Object.keys(e).sort().join(',')==='commitment,seq,streamId'));
   assert.ok(!JSON.stringify(out).includes('synthetic private'));
 }finally{f.dispose();}
});
test('source identity mismatch stops before transport',async()=>{
 const f=fixture();try{
   const other=new WorkflowStore({...f.opts,device:'other'});
   try{
     assert.throws(()=>other.verifiedEventDigests('sample'),/IDENTITY_CHANGED/);
     let called=0;
     const tx={checkpoint:async()=>{called++;return {seq:0,commitment:null}},ingest:async()=>{called++;return 'INSERTED'}};
     await assert.rejects(syncWorkflowProjection(other,'sample',config,tx),/IDENTITY_CHANGED/);
     assert.equal(called,0);
   }finally{other.close();}
 }finally{f.dispose();}
});
test('tampered source journal fails closed before transport',async()=>{
 const f=fixture();try{
   const d=new DatabaseSync(path.join(f.opts.directory,'workflows.sqlite'));
   try{d.exec("DROP TRIGGER events_no_update; UPDATE events SET digest='"+'f'.repeat(64)+"' WHERE workflow='sample' AND seq=1");}finally{d.close();}
   assert.throws(()=>f.s.verifiedEventDigests('sample'),/CORRUPT_EVENT/);
   let called=0;
   await assert.rejects(syncWorkflowProjection(f.s,'sample',config,{checkpoint:async()=>{called++;return {seq:0,commitment:null}},ingest:async()=>{called++;return 'INSERTED'}}),/CORRUPT_EVENT/);
   assert.equal(called,0);
 }finally{f.dispose();}
});
