import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {ensureWindowsMonitorDirectories} from '../../src/browser-companion-windows-private.mjs';

const allowedPrefixes=new Set(['rc-electron-runtime-','rc-unified-']);

// Test-only owner-private scratch; never adopt or repair an existing directory.
export async function makePrivatePreviewTemp(prefix){
  if(!allowedPrefixes.has(prefix))
    throw Object.assign(Error('UNIFIED_PREVIEW_TEMP_CLASS_INVALID'),
      {code:'UNIFIED_PREVIEW_TEMP_CLASS_INVALID'});
  const parent=fs.realpathSync.native(os.tmpdir());
  if(process.platform!=='win32')return fs.mkdtempSync(path.join(parent,prefix));
  const target=path.join(parent,prefix+randomUUID());
  await ensureWindowsMonitorDirectories([target],{create:true});
  return target;
}
