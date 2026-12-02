import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {ensureWindowsMonitorDirectories} from '../../src/browser-companion-windows-private.mjs';

const allowedPrefixes=new Set(['rc-electron-runtime-','rc-unified-','rc-async-worker-config-']);

// Test-only owner-private scratch; never adopt or repair an existing directory.
export async function makeOwnerPrivateTestTemp(prefix){
  if(!allowedPrefixes.has(prefix))
    throw Object.assign(Error('OWNER_PRIVATE_TEST_TEMP_CLASS_INVALID'),
      {code:'OWNER_PRIVATE_TEST_TEMP_CLASS_INVALID'});
  const parent=fs.realpathSync.native(process.platform==='win32'&&prefix==='rc-async-worker-config-'
    ?os.userInfo().homedir:os.tmpdir());
  if(process.platform!=='win32')return fs.mkdtempSync(path.join(parent,prefix));
  const target=path.join(parent,prefix+randomUUID());
  await ensureWindowsMonitorDirectories([target],{create:true});
  return target;
}
