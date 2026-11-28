import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {projectWorkflowEvents} from './shared-projection-events.mjs';
const [source,root]=process.argv.slice(2);
const {WorkflowStore}=await import(pathToFileURL(source));
const opts={directory:path.join(root,'store'),allowedRoots:[root],device:'synthetic-fixture',configSha256:'1'.repeat(64),authority:{profileId:'default',tier:'FULL_POWER',capabilities:['filesystem.full','workflow.durable','workflow.scheduler']}};
const config={streamId:'00000000-0000-4000-8000-000000000001',key:Buffer.alloc(32,7)};
let s=new WorkflowStore(opts);
try{
 s.create({id:'sample',root,goal:'Synthetic private goal',acceptance:['Synthetic acceptance'],steps:[{id:'first',title:'Inspect'}]});
 s.note({id:'sample',expectedRevision:1,kind:'fact',text:'synthetic private note'});
 assert.throws(()=>s.note({id:'sample',expectedRevision:1,kind:'fact',text:'stale'}),/REVISION_CONFLICT/);
 const first=projectWorkflowEvents(s,'sample',config);
 assert.equal(first.length,2);
 assert.deepEqual(first.map(e=>e.seq),[1,2]);
 assert.ok(first.every(e=>Object.keys(e).sort().join(',')==='commitment,seq,streamId'));
 assert.ok(!JSON.stringify(first).includes('synthetic private'));
 assert.deepEqual(projectWorkflowEvents(s,'sample',{...config,limit:1}),first.slice(0,1));
 assert.deepEqual(projectWorkflowEvents(s,'sample',{...config,after:1}),first.slice(1));
 assert.throws(()=>projectWorkflowEvents(s,'sample',{...config,after:3}),/CURSOR_INVALID/);
 assert.throws(()=>projectWorkflowEvents(s,'sample',{...config,key:Buffer.alloc(0)}),/INVALID_CONFIG/);
 assert.notEqual(projectWorkflowEvents(s,'sample',{...config,key:Buffer.alloc(32,8)})[0].commitment,first[0].commitment);
 s.close();s=new WorkflowStore(opts);
 assert.deepEqual(projectWorkflowEvents(s,'sample',config),first);
 s.note({id:'sample',expectedRevision:2,kind:'fact',text:'second synthetic private note'});
 const later=projectWorkflowEvents(s,'sample',config);
 assert.equal(later.length,3);assert.deepEqual(later.slice(0,2),first);
 fs.writeFileSync(path.join(root,'events.tsv'),later.map(e=>[e.streamId,e.seq,e.commitment].join('\t')).join('\n')+'\n');
 console.log('ACTUAL_WORKFLOW_JOURNAL_PROJECTION_PASS');
}finally{s.close();}

