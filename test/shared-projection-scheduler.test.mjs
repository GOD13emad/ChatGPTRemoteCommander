import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createWorkflowTools} from '../src/workflow-tools.mjs';
const streamId='00000000-0000-4000-8000-000000000001';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(f){const end=Date.now()+6000;while(Date.now()<end){if(f())return;await delay(20);}throw Error('FIXTURE_TIMEOUT');}
function setup(t,{enabled=true,inject=true,authorize=()=>true,hold=null,load=null,invalidBatch=false}={}){
 const root=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'rc-scheduler-projection-')));
 let lists=0,calls=0,auths=0,foreignStoreReads=0,loads=0;const events=[],loaded=[];
 const transport={async checkpoint(){calls++;return {seq:events.length,commitment:events.at(-1)?.commitment??null};},async ingest(e){calls++;if(hold)await hold;events.push(e);return 'INSERTED';}};
 const enrollment={list:async()=>{lists++;const e={workflowId:'sample',streamId,transport,store:{verifiedEventDigests(){foreignStoreReads++;throw Error('foreign store');}}};return invalidBatch?[e,e]:[e];},authorize:scope=>{auths++;assert.deepEqual(scope,{workflowId:'sample',streamId});return authorize();},loadKey:async scope=>{loads++;assert.deepEqual(scope,{workflowId:'sample',streamId});const key=load?await load():Buffer.alloc(32,7);loaded.push(key);return key;}};
 const api=createWorkflowTools({config:{durableWorkflows:{enabled:true,directory:path.join(root,'state'),scheduler:{enabled,intervalMs:1000},projectionEnrollment:{enabled:true}}},roots:[root],device:'fixture',configSha256:'0'.repeat(64),lookup:name=>({name,inputSchema:{type:'object'}}),validateSchema:()=>[],dispatch:async()=>({ok:true}),...(inject?{projectionEnrollment:enrollment}:{})});
 t.after(async()=>{await api.close();fs.rmSync(root,{recursive:true,force:true});});
 return {api,root,events,loaded,get loads(){return loads;},get lists(){return lists;},get calls(){return calls;},get auths(){return auths;},get foreignStoreReads(){return foreignStoreReads;}};
}
async function create(f){await f.api.execute('workflow_create',{id:'sample',root:f.root,goal:'Synthetic',acceptance:['Observe'],steps:[{id:'a',title:'Step'}]});}
test('configuration cannot enroll; no new projection MCP route',async t=>{
 const f=setup(t,{inject:false});await create(f);
 await f.api.execute('workflow_scheduler_tick',{});await delay(1150);
 assert.equal(f.calls,0);assert.equal(f.lists,0);assert.equal(f.loads,0);
 assert.equal(f.api.definitions.some(x=>x.name.includes('projection')),false);
});
test('disabled scheduler and manual tick do not call owner enrollment',async t=>{
 const f=setup(t,{enabled:false});await create(f);
 await f.api.execute('workflow_scheduler_tick',{});await f.api.schedulerTick({includeDisabled:false});await delay(1100);
 assert.equal(f.calls,0);assert.equal(f.lists,0);assert.equal(f.loads,0);
});
test('only private periodic scheduler origin sends and same local Store is forced',async t=>{
 const f=setup(t);await create(f);
 await f.api.execute('workflow_scheduler_tick',{origin:'periodic'});await f.api.schedulerTick({includeDisabled:false});
 assert.equal(f.calls,0);assert.equal(f.lists,0);assert.equal(f.loads,0);
 await until(()=>f.events.length===1);await f.api.close();
 assert.equal(f.foreignStoreReads,0);assert.ok(f.auths>=3);assert.equal(f.events[0].seq,1);assert.ok(f.loads>=1);assert.ok(f.loaded.every(k=>k.every(x=>x===0)));
});
test('periodic enrollment with denied authorization never invokes transport',async t=>{
 const f=setup(t,{authorize:()=>false});await create(f);await until(()=>f.auths>0);
 await f.api.close();assert.equal(f.calls,0);assert.equal(f.events.length,0);assert.equal(f.loads,0);
});
test('close drains admitted transfer and prevents new authorization/next request',async t=>{
 let release;const hold=new Promise(r=>{release=r});
 const f=setup(t,{hold});await create(f);
 try{
  await until(()=>f.calls>=2);
  let done=false;const close=Promise.resolve(f.api.close()).then(()=>{done=true;});
  await delay(50);assert.equal(done,false);assert.equal((await f.api.schedulerTick()).reason,'SCHEDULER_CLOSING');
  release();await close;assert.equal(f.events.length,1);assert.equal(f.calls,2);
  const calls=f.calls;await delay(1100);assert.equal(f.calls,calls);
 }finally{release();}
});
test('shutdown rejects a late asynchronous authorization before checkpoint',async t=>{
 let release;const gate=new Promise(r=>{release=r;});let n=0;
 const f=setup(t,{authorize:()=>++n===2?gate:true});await create(f);
 try{
   await until(()=>f.auths===2);
   const closing=f.api.close();release(true);await closing;
   assert.equal(f.calls,0,'LATE_AUTH_MUST_NOT_SEND');
 }finally{release(true);}
});

test('invalid duplicate enrollment batch does not acquire any key',async t=>{
 const f=setup(t,{invalidBatch:true});await create(f);await until(()=>f.lists>0);
 await f.api.close();assert.equal(f.loads,0);assert.equal(f.calls,0);
});
test('invalid key buffer is cleared and no transport request occurs',async t=>{
 const f=setup(t,{load:()=>Buffer.alloc(31,9)});await create(f);await until(()=>f.loaded.length>0);
 await f.api.close();assert.equal(f.calls,0);assert.ok(f.loaded.every(k=>k.every(x=>x===0)));
});
test('shutdown during key acquisition clears late buffer and prevents transfer',async t=>{
 let release;const gate=new Promise(r=>{release=r;});
 const f=setup(t,{load:()=>gate});await create(f);
 try{
  await until(()=>f.loads===1);const closing=f.api.close();release(Buffer.alloc(32,9));await closing;
  assert.equal(f.calls,0);assert.equal(f.loaded.length,1);assert.ok(f.loaded[0].every(x=>x===0));
 }finally{release(Buffer.alloc(32));}
});
