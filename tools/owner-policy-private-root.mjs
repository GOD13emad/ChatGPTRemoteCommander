// User-local Windows policy-output admission. Never widens an existing ACL.
// The trusted updater separately verifies that its OS-derived StateRoot has no
// untrusted write principals before invoking this owner-only provisioner.
import fs from 'node:fs';
import path from 'node:path';
import {ensureWindowsMonitorDirectories} from '../src/browser-companion-windows-private.mjs';

const deny=()=>{throw new Error('PRIMARY_POLICY_PRIVATE_ROOT_UNTRUSTED');};
try {
  if(process.platform!=='win32'||process.argv.length!==2)deny();
  const local=process.env.LOCALAPPDATA;
  if(typeof local!=='string'||!path.win32.isAbsolute(local)
    ||local!==path.win32.resolve(local))deny();
  const stateRoot=path.join(local,'ChatGPTRemoteCommander');
  const current=fs.lstatSync(stateRoot);
  if(!current.isDirectory()||current.isSymbolicLink())deny();
  const privateRoot=path.join(stateRoot,'owner-policy-private');
  // Create only the exact fixed child with a protected owner DACL.
  // Existing directories are checked, never repaired.
  await ensureWindowsMonitorDirectories([privateRoot],{create:true});
  console.log('PRIMARY_POLICY_PRIVATE_ROOT_READY');
}catch{
  console.error('PRIMARY_POLICY_PRIVATE_ROOT_UNTRUSTED');
  process.exitCode=1;
}
