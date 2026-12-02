import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('../tools/r157-private-config-path.mjs',import.meta.url));

test('R157 private Host config helper denies a non-hosted caller without creating files',()=>{
  const result=spawnSync(process.execPath,[script],{
    env:{...process.env,CI:'false',GITHUB_ACTIONS:'false'},
    encoding:'utf8',timeout:15000
  });
  assert.equal(result.status,2,result.error?.message);
  assert.equal(result.stdout,'');
  assert.equal(result.stderr.trim(),'R157_PRIVATE_CONFIG_HOSTED_SCOPE_REQUIRED');
});
