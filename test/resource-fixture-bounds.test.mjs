import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const base = path.dirname(fileURLToPath(import.meta.url));
function probe(file, args) {
  return spawnSync(process.execPath, [path.join(base, file), ...args], {
    encoding:'utf8',timeout:3000,maxBuffer:16384,windowsHide:true
  });
}
test('async output fixture rejects unbounded allocation and timers without creating output', () => {
  for(const args of [ ['large','1048577'], ['large','Infinity'], ['large','-1'], ['sleep','120001'], ['sleep','NaN'], ['linger-stdio','x','','120001'] ]) {
    const result = probe('async-operation-fixture.mjs',args);
    assert.equal(result.status,1,JSON.stringify(args));
    assert.match(result.stderr,/ASYNC_FIXTURE_RESOURCE_LIMIT/);
    assert.equal(result.stdout,'');
  }
});
test('tunnel log fixture rejects huge buffers, chunk counts and aggregate output before writing a pid file', () => {
  for(const args of [['/nonexistent/rc-do-not-write','0','65536'],['/nonexistent/rc-do-not-write','65','65536'],['/nonexistent/rc-do-not-write','12','1048577'],['/nonexistent/rc-do-not-write','64','1048576']]) {
    const result=probe('tunnel-log-child-fixture.mjs',args);
    assert.equal(result.status,1,JSON.stringify(args));
    assert.match(result.stderr,/TUNNEL_FIXTURE_(?:RESOURCE|TOTAL)_LIMIT/);
  }
});
