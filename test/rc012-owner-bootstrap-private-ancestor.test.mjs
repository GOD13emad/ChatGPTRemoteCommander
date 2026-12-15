import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {privateDirectory,isTrustedBootstrapSystemAncestor}
  from '../src/rc012-owner-enrolled-no-grant-bootstrap-linux.mjs';

test('Linux owner no-grant bootstrap rejects shared-writable and symlink ancestors',{
  skip:process.platform!=='linux'||typeof process.getuid!=='function'
    ||process.getuid()===0
},t=>{
  const uid=process.getuid();
  const root=fs.mkdtempSync('/tmp/rc012-bootstrap-private-ancestor-');
  t.after(()=>{
    fs.rmSync(root,{recursive:true,force:true});
    assert.equal(fs.existsSync(root),false,'no retained synthetic native tree');
  });
  const parent=path.join(root,'profiles'),leaf=path.join(parent,'normal');
  fs.mkdirSync(parent,{mode:0o700});
  fs.mkdirSync(leaf,{mode:0o700});
  const verify=target=>privateDirectory(target,uid);
  const denied=target=>assert.throws(()=>verify(target),{
    code:'RC012_OWNER_BOOTSTRAP_DIRECTORY_NOT_PRIVATE'
  });
  assert.doesNotThrow(()=>verify(leaf),'valid private tree remains usable');
  fs.chmodSync(parent,0o777);
  denied(leaf);
  fs.chmodSync(parent,0o770);
  denied(leaf);
  fs.chmodSync(parent,0o700);
  fs.chmodSync(leaf,0o777);
  denied(leaf);
  fs.chmodSync(leaf,0o700);
  fs.renameSync(parent,path.join(root,'profiles-original'));
  fs.symlinkSync('profiles-original',parent,'dir');
  denied(leaf);
});

test('unmapped root owner only matches fixed system ancestors',()=>{
  const check=(cursor,statUid,rootUid=65534)=>
    isTrustedBootstrapSystemAncestor({
      cursor,statUid,mappedRootUid:rootUid,ownerUid:1000
    });
  for(const fixed of ['/','/home','/run','/run/user','/tmp','/var','/var/tmp'])
    assert.equal(check(fixed,65534),true,fixed);
  for(const foreign of ['/home/other','/home/owner/.config','/run/user/1000',
    '/run/user/1001','/tmp/attacker','/var/tmp/attacker','/opt/foreign'])
    assert.equal(check(foreign,65534),false,foreign);
  assert.equal(check('/home',1001),false);
  assert.equal(check('/home',65534,1000),false);
  assert.equal(check('/home/foreign',0,0),true,
    'mapped host-root behavior is unchanged');
});