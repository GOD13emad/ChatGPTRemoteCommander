import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createProjectionTickRunner} from './core/src/shared-projection-tick.mjs';
import {createSystemdCredentialDirectoryLoader} from './core/src/native-worker-key-provider-linux.mjs';
import {createWorkflowTools} from './core/src/workflow-tools.mjs';
import {WorkflowStore} from './core/src/workflow-store.mjs';
import {syncWorkflowProjection} from './core/src/shared-projection-relay.mjs';
import {createPgCertificateTransport} from './core/src/shared-projection-pg-transport.mjs';
const [root,psql,port]=process.argv.slice(2);
const config={psql,port:Number(port),host:'127.0.0.1',database:'postgres',user:'qa_projection_a',ca:path.join(root,'certs/ca.crt'),cert:path.join(root,'certs/a.crt'),key:path.join(root,'certs/a.key'),libraryDirectory:path.join(root,'pkg/usr/lib/x86_64-linux-gnu')};
const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002';
const tx=createPgCertificateTransport(config);
const bob=createPgCertificateTransport({...config,user:'qa_projection_b',cert:path.join(root,'certs/b.crt'),key:path.join(root,'certs/b.key')});
const opts={directory:path.join(root,'store'),allowedRoots:[root],device:'tls-fixture',configSha256:'1'.repeat(64),authority:{profileId:'default',tier:'FULL_POWER',capabilities:['filesystem.full','workflow.durable','workflow.scheduler']}};
const s=new WorkflowStore(opts);
try{
 s.create({id:'sample',root,goal:'Synthetic private goal',acceptance:['Exact readback'],steps:[{id:'first',title:'Inspect'}]});
 s.note({id:'sample',expectedRevision:1,kind:'fact',text:'synthetic private note'});
 const identity=await tx.probe(),other=await bob.probe();
 assert.equal(identity.principal,'qa_projection_a');assert.equal(other.principal,'qa_projection_b');
 console.log('MTLS_IDENTITY_PASS',identity.tls,other.tls);
 const projection={streamId:a,key:Buffer.alloc(32,7)};
 const result=await syncWorkflowProjection(s,'sample',projection,tx);
 assert.equal(result.confirmedSeq,2);assert.equal(result.inserted,2);
 assert.equal((await syncWorkflowProjection(s,'sample',projection,tx)).processed,0);
 assert.deepEqual(await bob.checkpoint(b),{seq:0,commitment:null});
 await assert.rejects(bob.checkpoint(a),/PG_TRANSPORT_QUERY_FAILED/);
 await assert.rejects(tx.ingest({streamId:b,seq:1,commitment:'a'.repeat(64)}),/PG_TRANSPORT_QUERY_FAILED/);
 await assert.rejects(tx.ingest({streamId:a,seq:3,commitment:"'; DROP TABLE x;--"}),/EVENT_INVALID/);
 await assert.rejects(tx.checkpoint("invalid"),/EVENT_INVALID/);
 await assert.rejects(createPgCertificateTransport({...config,host:'localhost'}).probe(),/QUERY_FAILED/);
 await assert.rejects(createPgCertificateTransport({...config,ca:path.join(root,'certs/other.crt')}).probe(),/QUERY_FAILED/);
 await assert.rejects(createPgCertificateTransport({...config,user:'qa_projection_b'}).probe(),/QUERY_FAILED/);
 fs.chmodSync(config.key,0o644);
 try{assert.throws(()=>createPgCertificateTransport(config),/KEY_PERMISSIONS/);}finally{fs.chmodSync(config.key,0o600);}
 console.log('TLS_CA_HOSTNAME_ROLE_SCOPE_AND_INPUT_NEGATIVES_PASS');
 console.log('REAL_RELAY_OVER_MTLS_PASS');
 // Actual PostgreSQL transport and local WorkflowStore, two independently enrolled streams.
 s.note({id:'sample',expectedRevision:2,kind:'fact',text:'synthetic-2'});
 s.note({id:'sample',expectedRevision:3,kind:'fact',text:'synthetic-3'});
 s.create({id:'sample_b',root,goal:'Synthetic independent goal',acceptance:['Exact readback'],steps:[{id:'first',title:'Inspect'}]});
 for(let i=1;i<=3;i++)s.note({id:'sample_b',expectedRevision:i,kind:'fact',text:'synthetic-b-'+i});
 let allowedA=true,loseOnce=true;
 const runner=createProjectionTickRunner({batchSize:2,maxStreams:2,authorize:({workflowId,streamId})=>(workflowId==='sample'&&streamId===a&&allowedA)||(workflowId==='sample_b'&&streamId===b)});
 const jobA={workflowId:'sample',config:projection,store:s,transport:{checkpoint:tx.checkpoint,ingest:async e=>{const r=await tx.ingest(e);if(loseOnce){loseOnce=false;throw Error('SYNTHETIC_LOST_RECEIPT');}return r;}}};
 const jobB={workflowId:'sample_b',config:{streamId:b,key:Buffer.alloc(32,8)},store:s,transport:bob};
 const first=await runner.tick([jobA,jobB]);
 assert.deepEqual(first.results.map(x=>x.status),['UNCONFIRMED','CONFIRMED']);
 assert.equal((await tx.checkpoint(a)).seq,3);assert.equal((await bob.checkpoint(b)).seq,2);
 allowedA=false;jobA.transport=tx;
 const second=await runner.tick([jobA,jobB]);
 assert.deepEqual(second.results.map(x=>x.status),['DENIED','CONFIRMED']);
 assert.equal((await tx.checkpoint(a)).seq,3);assert.equal((await bob.checkpoint(b)).seq,4);
 allowedA=true;
 const third=await runner.tick([jobA,jobB]);
 assert.deepEqual(third.results.map(x=>[x.status,x.confirmedSeq,x.processed]),[['CONFIRMED',4,1],['CONFIRMED',4,0]]);
 const fourth=await runner.tick([jobA,jobB]);
 assert.deepEqual(fourth.results.map(x=>x.processed),[0,0]);
 assert.equal(s.get('sample').state.revision,4);assert.equal(s.get('sample_b').state.revision,4);
 console.log('REAL_TICK_MTLS_LOST_RECEIPT_SCOPE_AND_RESUME_PASS');

 // Exercise the existing scheduler's private periodic path, not a second timer or manual tool.
 const c='00000000-0000-4000-8000-000000000003';
 let permit=false,lists=0,calls=0,loads=0;const loaded=[];
 const syntheticDir=path.join(root,'synthetic-projection-credentials');
 const credentialName='rc-projection-hmac-'+c;
 fs.mkdirSync(syntheticDir,{mode:0o700});
 fs.writeFileSync(path.join(syntheticDir,credentialName),Buffer.alloc(32,9),{mode:0o400,flag:'wx'});
 fs.chmodSync(syntheticDir,0o500);
 const readSyntheticKey=createSystemdCredentialDirectoryLoader({credentialsDirectory:syntheticDir,credentialName});
 const delay=ms=>new Promise(r=>setTimeout(r,ms));
 const wait=async predicate=>{const end=Date.now()+15000;while(Date.now()<end){if(await predicate())return;await delay(60);}throw Error('PERIODIC_FIXTURE_TIMEOUT');};
 const counted={checkpoint:async id=>{calls++;return tx.checkpoint(id);},ingest:async event=>{calls++;return tx.ingest(event);}};
 const api=createWorkflowTools({config:{durableWorkflows:{enabled:true,directory:path.join(root,'periodic-store'),scheduler:{enabled:true,intervalMs:1000}}},roots:[root],device:'periodic-fixture',configSha256:'2'.repeat(64),lookup:name=>({name,inputSchema:{type:'object'}}),validateSchema:()=>[],dispatch:async()=>{throw Error('UNEXPECTED_TOOL_DISPATCH');},
 projectionEnrollment:{list:async()=>{lists++;return [{workflowId:'periodic',streamId:c,transport:counted}];},authorize:scope=>permit&&scope.workflowId==='periodic'&&scope.streamId===c,loadKey:async scope=>{assert.deepEqual(scope,{workflowId:'periodic',streamId:c});loads++;const key=await readSyntheticKey('periodic-fixture');loaded.push(key);return key;}}});
 try{
  await api.execute('workflow_create',{id:'periodic',root,goal:'Synthetic periodic goal',acceptance:['Exact readback'],steps:[{id:'first',title:'Inspect'}]});
  await api.execute('workflow_note',{id:'periodic',expectedRevision:1,kind:'fact',text:'synthetic periodic note'});
  await api.execute('workflow_scheduler_tick',{origin:'periodic'});
  assert.equal(calls,0);assert.equal(loads,0);
  await wait(()=>lists>=1);assert.equal(calls,0);assert.equal(loads,0);assert.equal((await tx.checkpoint(c)).seq,0);
  permit=true;
  await wait(async()=> (await tx.checkpoint(c)).seq===2);
  // Wait for that tick to finish before changing enrollment to isolate the next tick.
  await wait(async()=> !(await api.schedulerTick()).skipped);
  permit=false;
  await api.execute('workflow_note',{id:'periodic',expectedRevision:2,kind:'fact',text:'synthetic after revoke'});
  const before=lists,beforeCalls=calls,beforeLoads=loads;await wait(()=>lists>before);await delay(100);
  assert.equal(calls,beforeCalls);assert.equal(loads,beforeLoads);assert.equal((await tx.checkpoint(c)).seq,2);
  permit=true;
  await wait(async()=> (await tx.checkpoint(c)).seq===3);
  assert.equal((await api.execute('workflow_get',{id:'periodic'})).state.revision,3);
  assert.equal((await tx.checkpoint(a)).seq,4);assert.equal((await bob.checkpoint(b)).seq,4);
 }finally{await api.close();fs.chmodSync(syntheticDir,0o700);}
 assert.ok(loads>=2);assert.ok(loaded.every(k=>k.every(x=>x===0)));
 console.log('SYNTHETIC_NATIVE_CREDENTIAL_LOADER_AUTH_AND_BUFFER_CLEANUP_PASS');
 const stopped=calls;await delay(1150);assert.equal(calls,stopped);
 console.log('EXISTING_PERIODIC_SCHEDULER_REAL_MTLS_ENROLL_REVOKE_RESUME_CLOSE_PASS');
}finally{s.close();}
