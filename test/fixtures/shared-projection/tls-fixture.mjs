import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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
}finally{s.close();}
