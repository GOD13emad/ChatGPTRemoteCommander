import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {verifiedLinuxOwnerRuntimeDirectory} from '../src/owner-runtime-directory.mjs';

test('Linux owner runtime rejects absent or caller-poisoned XDG_RUNTIME_DIR',async()=>{
  const uid=process.getuid?.()??0;
  const trusted='/run/user/'+uid;
  for(const env of [{},null,{XDG_RUNTIME_DIR:trusted+'-fake'},
    {XDG_RUNTIME_DIR:trusted+'/subdir'},
    {XDG_RUNTIME_DIR:'/tmp/run/user/'+uid},
    {XDG_RUNTIME_DIR:'/run/user/0'},
    {XDG_RUNTIME_DIR:'/run/user/not-a-uid'},
    {XDG_RUNTIME_DIR:trusted+'/'},
    {XDG_RUNTIME_DIR:trusted+'-other'}]){
    assert.equal(await verifiedLinuxOwnerRuntimeDirectory(env),false,
      'a supplied runtime path cannot claim an OS-owner session: '+JSON.stringify(env));
  }
});
test('Linux owner runtime is denied for non-owner, inaccessible or noncanonical native paths',async t=>{
  const uid=process.getuid?.();
  if(process.platform!=='linux'||!Number.isSafeInteger(uid)||uid<1)
    return t.skip('requires a non-root Linux owner UID');
  // No global fixture creation or ownership mutation. If the true OS runtime
  // directory exists, its actual uid/mode/realpath decide the outcome.
  const path='/run/user/'+uid;
  let expected=false;
  try{
    const st=await fs.lstat(path);
    expected=st.isDirectory()&&!st.isSymbolicLink()&&st.uid===uid&&
      (st.mode&0o077)===0&&(await fs.realpath(path))===path;
  }catch{}
  assert.equal(await verifiedLinuxOwnerRuntimeDirectory({XDG_RUNTIME_DIR:path}),expected);
});
test('Linux runtime identity is independent from HOME, PATH and session-name claims',async()=>{
  const uid=process.getuid?.()??0;
  const forged={HOME:'/tmp/not-owner',PATH:'/tmp/evil',SESSIONNAME:'Console',
    XDG_RUNTIME_DIR:'/run/user/'+uid+'/spoof'};
  assert.equal(await verifiedLinuxOwnerRuntimeDirectory(forged),false);
});
