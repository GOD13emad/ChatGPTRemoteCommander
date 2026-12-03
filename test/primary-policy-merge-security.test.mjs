import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const helper=path.resolve(import.meta.dirname,'../tools/merge-primary-policy.mjs');

test('primary owner policy inputs use pinned regular files; aliases and hardlinks fail before overlay write',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'rc-primary-policy-input-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const active=path.join(root,'active.json');
  const local=path.join(root,'local.json');
  const output=path.join(root,'result.json');
  const content=JSON.stringify({marker:'preserved-active'});
  fs.writeFileSync(active,content,{mode:0o600});
  fs.writeFileSync(local,JSON.stringify({marker:'canonical'}),{mode:0o600});
  const run=(a,b)=>spawnSync(process.execPath,[helper,
    '--active',a,'--local',b,'--output',output],{
    encoding:'utf8',timeout:10000,windowsHide:true
  });
  const clean=run(active,local);
  assert.equal(clean.status,0,clean.stderr||clean.stdout);
  assert.equal(JSON.parse(fs.readFileSync(output,'utf8')).marker,'preserved-active');
  fs.unlinkSync(output);

  const hardlink=path.join(root,'canonical-hardlink.json');
  fs.linkSync(local,hardlink);
  const linked=run(active,hardlink);
  assert.notEqual(linked.status,0,'hardlink input must never authorize a policy overlay');
  assert.match(linked.stderr,/PRIMARY_POLICY_LOCAL_UNTRUSTED/);
  assert.equal(fs.existsSync(output),false,'denial must occur before output creation');
  assert.equal(fs.readFileSync(active,'utf8'),content);
  fs.unlinkSync(hardlink);

  const alias=path.join(root,'active-alias.json');
  try{fs.symlinkSync(active,alias,'file');}
  catch(error){
    if(['EPERM','EACCES','ENOTSUP','ENOSYS'].includes(error?.code))
      return t.diagnostic('OS does not permit synthetic file symlink; hardlink case covered');
    throw error;
  }
  const symlinked=run(alias,local);
  assert.notEqual(symlinked.status,0,'symlink input must never authorize a policy overlay');
  assert.match(symlinked.stderr,/PRIMARY_POLICY_ACTIVE_UNTRUSTED/);
  assert.equal(fs.existsSync(output),false);
  assert.equal(fs.readFileSync(active,'utf8'),content);
});

test('primary policy rejects symlinked parent and shared-writable owner input directories',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'rc-primary-policy-ancestors-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const owner=path.join(root,'private'),alias=path.join(root,'alias');
  const active=path.join(owner,'active.json'),local=path.join(owner,'local.json');
  const output=path.join(root,'result.json');
  fs.mkdirSync(owner,{mode:0o700});
  fs.writeFileSync(active,'{"marker":"active"}',{mode:0o600});
  fs.writeFileSync(local,'{"marker":"local"}',{mode:0o600});
  const run=(chosen)=>spawnSync(process.execPath,[helper,
    '--active',active,'--local',chosen,'--output',output],{
    encoding:'utf8',timeout:10000,windowsHide:true
  });
  const clean=run(local);
  assert.equal(clean.status,0,clean.stderr||clean.stdout);
  fs.rmSync(output);
  if(process.platform!=='win32'){
    fs.chmodSync(owner,0o777);
    try{
      const shared=run(local);
      assert.notEqual(shared.status,0,'shared-writable parent must not admit policy');
      assert.match(shared.stderr,/PRIMARY_POLICY_ACTIVE_UNTRUSTED/);
      assert.equal(fs.existsSync(output),false);
    }finally{fs.chmodSync(owner,0o700);}
  }
  try{fs.symlinkSync(owner,alias,process.platform==='win32'?'junction':'dir');}
  catch(error){
    if(['EPERM','EACCES','ENOTSUP','ENOSYS'].includes(error?.code))
      return t.diagnostic('OS does not permit a disposable directory alias');
    throw error;
  }
  const rejected=run(path.join(alias,'local.json'));
  assert.notEqual(rejected.status,0,'aliased parent must fail before policy output');
  assert.match(rejected.stderr,/PRIMARY_POLICY_LOCAL_UNTRUSTED/);
  assert.equal(fs.existsSync(output),false);

  // A raw symlink/.. path is not equivalent to its lexical path.resolve():
  // after following the symlink, the OS may read a different private file.
  const foreign=path.join(root,'other'),child=path.join(foreign,'child');
  fs.mkdirSync(child,{recursive:true,mode:0o700});
  fs.writeFileSync(path.join(foreign,'local.json'),'{"marker":"foreign"}',{mode:0o600});
  const pivot=path.join(owner,'pivot');
  fs.symlinkSync(child,pivot,process.platform==='win32'?'junction':'dir');
  const rawTraversal=pivot+path.sep+'..'+path.sep+'local.json';
  assert.equal(path.resolve(rawTraversal),local,
    'test requires the lexically approved path to differ from actual alias resolution');
  const traversal=run(rawTraversal);
  assert.notEqual(traversal.status,0,'raw symlink/.. traversal must fail before output');
  assert.match(traversal.stderr,/PRIMARY_POLICY_LOCAL_UNTRUSTED/);
  assert.equal(fs.existsSync(output),false);
  assert.equal(fs.readFileSync(active,'utf8'),'{"marker":"active"}');
});

