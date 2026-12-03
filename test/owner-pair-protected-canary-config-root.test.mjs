import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import {createPrivateCanaryTemp} from '../tools/owner-pair-private-source-canary.mjs';
test('CodeQL #1000 owner config uses canonical private OS home, not shared temp', async()=>{
  const nativeHome=path.resolve(os.userInfo().homedir);
  const target=await createPrivateCanaryTemp('owner-config');
  try{
    assert.equal(path.dirname(target),nativeHome);
    const st=await fs.lstat(target);
    assert.ok(st.isDirectory()&&!st.isSymbolicLink());
    if(process.platform!=='win32'){
      assert.equal(st.uid,process.getuid());
      assert.equal(st.mode&0o077,0);
    }
    assert.ok(path.basename(target).startsWith('rc012-owner-canary-config-'));
  }finally{await fs.rm(target,{recursive:true,force:true});}
  await assert.rejects(fs.lstat(target),{code:'ENOENT'});
});
test('CodeQL #1000 Core/transport QA stage still lives under OS temp', async()=>{
  const target=await createPrivateCanaryTemp('core');
  try{
    assert.equal(path.dirname(target),path.resolve(os.tmpdir()));
  }finally{await fs.rm(target,{recursive:true,force:true});}
  await assert.rejects(fs.lstat(target),{code:'ENOENT'});
});
