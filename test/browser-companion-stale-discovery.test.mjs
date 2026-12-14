import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,utimes,rm} from 'node:fs/promises';
import {browserCompanionInstanceRoot,writeBrowserCompanionInstanceMonitor,
  listBrowserCompanionInstances} from '../src/browser-companion-monitor.mjs';

test('hundreds of expired instance records never hide one fresh verified Core',async t=>{
  const temp=await mkdtemp(path.join(os.tmpdir(),'rc012-stale-monitor-'));
  t.after(()=>rm(temp,{recursive:true,force:true}));
  const base=path.join(temp,'owned'),instances=path.join(base,'instances');
  await mkdir(instances,{recursive:true,mode:0o700});
  const old=new Date(Date.now()-120000);
  // This reproduces an actual owner root with 2263 historical monitor entries.
  // Old records are deliberately preserved; discovery must not delete them.
  for(let i=0;i<150;i++){
    const id=createHash('sha256').update('stale-scope-fixture-'+i).digest('hex');
    const dir=path.join(instances,id);
    await mkdir(dir,{mode:0o700});
    const f=path.join(dir,'commander-monitor.json');
    await writeFile(f,'{"schema":0}\n',{mode:0o600});
    await utimes(f,old,old);
  }
  const selected={profile:'qa-fresh',port:51913};
  const configSha256='a'.repeat(64);
  const snapshot={identity:{deviceName:'qa',profile:selected.profile,
    port:selected.port,version:'0.12.0-dev.151',platform:process.platform,
    configSha256},workflows:{enabled:false,engineEnabled:false,runCount:0}};
  await writeBrowserCompanionInstanceMonitor(base,selected,snapshot);
  const freshId=path.basename(browserCompanionInstanceRoot(base,selected));
  const found=await listBrowserCompanionInstances({base});
  assert.deepEqual(found.map(x=>x.scopeId),[freshId]);
  assert.equal(found[0].profile,'qa-fresh');
  assert.equal(found[0].port,51913);
  assert.equal(found[0].root,undefined);
  assert.equal((await (await import('node:fs/promises')).readdir(instances)).length,151);
});
test('oversized historical instance inventory with no fresh Core yields empty read-only results',async t=>{
  const temp=await mkdtemp(path.join(os.tmpdir(),'rc012-stale-empty-'));
  t.after(()=>rm(temp,{recursive:true,force:true}));
  const base=path.join(temp,'owned'),instances=path.join(base,'instances');
  await mkdir(instances,{recursive:true,mode:0o700});
  for(let i=0;i<145;i++){
    const id=createHash('sha256').update('legacy-empty-'+i).digest('hex');
    await mkdir(path.join(instances,id),{mode:0o700});
  }
  assert.deepEqual(await listBrowserCompanionInstances({base}),[]);
  assert.equal((await (await import('node:fs/promises')).readdir(instances)).length,145);
});
