import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
test('a valid-shaped same-owner fake source from environment cannot be imported',t=>{
  const stage=fs.mkdtempSync(path.join(os.tmpdir(),'rc-v101-v2-interop-'));
  t.after(()=>fs.rmSync(stage,{recursive:true,force:true}));
  fs.mkdirSync(path.join(stage,'src'),{mode:0o700});
  const filename=path.join(stage,'src','v2-mcp-http-ingress.mjs');
  fs.writeFileSync(filename,[
    "import fs from 'node:fs';",
    "fs.writeFileSync(new URL('../load.marker',import.meta.url),'UNPINNED_SOURCE_LOADED',{flag:'wx'});",
    "export function createV2CandidateHttpIngress(){throw Error('UNPINNED_SOURCE_LOADED');}",
    ''
  ].join('\n'),{flag:'wx',mode:0o600});
  // Child test runners must not inherit Node's parent test context.
  const childEnv={...process.env,RC_V2_CANDIDATE_ROOT:stage};
  delete childEnv.NODE_TEST_CONTEXT;
  const result=spawnSync(process.execPath,['--test',
    path.join(root,'tools','v101-v2-protected-ingress-interop.test.mjs')],{
    env:childEnv,
    encoding:'utf8',timeout:15000,maxBuffer:512000,windowsHide:true,
    stdio:['ignore','pipe','pipe'],shell:false
  });
  assert.equal(result.error,undefined,result.error?.message);
  assert.notEqual(result.status,0,'direct invocation must refuse unbound source');
  assert.match(result.stdout+result.stderr,/V101_INTEROP_PINNED_WRAPPER_REQUIRED/);
  assert.equal(fs.existsSync(path.join(stage,'load.marker')),false,
    'an unpinned test module must never execute top-level side effects');
});