import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';

const cli=fileURLToPath(new URL('../tools/reconfigure-profile-instance.mjs',import.meta.url));
const nativeHome=os.userInfo().homedir;
const nativeLocal=path.win32.join(nativeHome,'AppData','Local');
const id='rc012-qa-'+randomUUID();
const run=(args,env={})=>spawnSync(process.execPath,[cli,...args],{
  encoding:'utf8',timeout:12000,maxBuffer:8192,windowsHide:true,
  env:{...process.env,...env}
});
const win=process.platform==='win32';

test('native CLI refuses injected LOCALAPPDATA before any configuration file is inspected',{
  skip:!win?'native Windows profile reconfiguration':false
},()=>{
  const forged=path.join(os.tmpdir(),'rc012-reconfigure-forged-'+randomUUID());
  const result=run(['--profile',id],{LOCALAPPDATA:forged});
  assert.equal(result.status,1);
  assert.match(result.stderr,/PROFILE_RECONFIGURE_OWNER_LOCALAPPDATA_UNTRUSTED/);
  assert.equal(result.stdout,'');
  assert.equal(fs.existsSync(forged),false);
});

test('native CLI refuses profile traversal before deriving state or backup root',{
  skip:!win?'native Windows profile reconfiguration':false
},()=>{
  const result=run(['--profile','../outside']);
  assert.equal(result.status,1);
  assert.match(result.stderr,/PROFILE_RECONFIGURE_PROFILE_INVALID/);
  assert.equal(result.stdout,'');
});

test('native CLI rejects explicit state root outside exact profile directory',{
  skip:!win?'native Windows profile reconfiguration':false
},()=>{
  const result=run(['--profile',id,'--state-dir',path.join(os.tmpdir(),'external-state')]);
  assert.equal(result.status,1);
  assert.match(result.stderr,/PROFILE_RECONFIGURE_STATE_PATH_UNTRUSTED/);
  assert.equal(result.stdout,'');
});

test('native CLI rejects base config outside native installed app',{
  skip:!win?'native Windows profile reconfiguration':false
},()=>{
  const result=run(['--profile',id,'--base-config',path.join(os.tmpdir(),'external-config.json')]);
  assert.equal(result.status,1);
  assert.match(result.stderr,/PROFILE_RECONFIGURE_BASE_CONFIG_UNTRUSTED/);
  assert.equal(result.stdout,'');
});

test('native CLI admits exact native owner roots but refuses a missing profile without effects',{
  skip:!win?'native Windows profile reconfiguration':false
},()=>{
  const state=path.win32.join(nativeLocal,'ChatGPTRemoteCommander','instances',id);
  const base=path.win32.join(nativeLocal,'ChatGPTRemoteCommander','app','config.json');
  const result=run(['--profile',id,'--state-dir',state,'--base-config',base]);
  assert.equal(result.status,1);
  assert.match(result.stderr,/PROFILE_RECONFIGURE_INSTANCE_MISSING/);
  assert.equal(result.stdout,'');
  assert.equal(fs.existsSync(state),false);
});
