// P0 read-only admission for Windows owner Canary package upgrades.
// Provenance and the exact signed rollback package must be independently
// verified by native-cli BEFORE this gate executes. Existing Canary migration
// is owned exclusively by native-os-adapters' journaled transaction; this
// preflight never stops a Task, changes the source pin, or starts NSIS.
import fs from 'node:fs';
import path from 'node:path';
import {resolveWindowsNativeOwnerRoamingDirectory}
  from '../../src/native-owner-session-provider-windows.mjs';
import {createNativeWindowsOwnerService}
  from './native-production-windows.mjs';

const deny=code=>{throw Object.assign(Error(code),{code});};
const allowedTaskScopes=new Set(['NOT_INSTALLED','REGISTERED_READ_ONLY_CANARY',
  'REGISTERED_DISABLED_INERT']);
const VERSION=/^\d+\.\d+\.\d+(?:-dev\.[1-9]\d*)?$/;
const HEAD=/^[a-f0-9]{40}$/;
const SHA=/^[a-f0-9]{64}$/;
const safeStat=file=>fs.lstatSync(file,{throwIfNoEntry:false});
async function prepareReadOnlyCanaryUpgrade({installedVersion}){
  // The existing transaction owns owner/Task/PID/source-CAS recovery. It
  // performs no effect until suspend() is explicitly called later in the
  // approved native-os-adapters effect() transaction.
  const {prepareWindowsCanaryPackageTransition}=
    await import('./native-canary-package-transition-windows.mjs');
  return prepareWindowsCanaryPackageTransition({
    installedVersion,
    runPowerShell:()=>deny('RC012_WINDOWS_CANARY_PREFLIGHT_EFFECT_FORBIDDEN')
  });
}

/** Read-only Canary admission. No owner consent or native mutation here.
 * On a registered Canary require the same validated, pinned preflight that
 * the journaled OS adapter must independently repeat before installing. */
export async function assertWindowsCanaryUpgradeSafe({
  platform=process.platform==='win32'?'windows':process.platform,
  installationKind,installedVersion=null,
  resolveRoaming=resolveWindowsNativeOwnerRoamingDirectory,
  stat=safeStat,
  taskStatus=()=>createNativeWindowsOwnerService().read(),
  prepareCanaryTransition=prepareReadOnlyCanaryUpgrade
}={}){
  if(platform!=='windows'||installationKind!=='upgrade')
    return Object.freeze({scope:'NOT_APPLICABLE',effectsApplied:false});
  if(typeof resolveRoaming!=='function'||typeof stat!=='function'
    ||typeof taskStatus!=='function'
    ||typeof prepareCanaryTransition!=='function')
    deny('RC012_WINDOWS_CANARY_OBSERVER_INVALID');
  const roaming=await resolveRoaming();
  if(typeof roaming!=='string'||!/^[A-Za-z]:[\\/]/.test(roaming)
    ||roaming.includes('\0')||roaming.includes('"')
    ||path.win32.normalize(roaming)!==roaming)
    deny('RC012_WINDOWS_CANARY_OWNER_ROOT_UNTRUSTED');
  const root=path.win32.join(roaming,'ChatGPTRemoteCommander');
  const profiles=path.win32.join(root,'unified-profiles');
  const profile=path.win32.join(profiles,'default');
  // Do not follow a substituted profile parent even for read-only admission.
  for(const directory of [roaming,root,profiles,profile]){
    const s=stat(directory);
    if(s&&(!s.isDirectory()||s.isSymbolicLink()))
      deny('RC012_WINDOWS_CANARY_PROFILE_UNTRUSTED');
  }
  const config=stat(path.win32.join(profile,'config.json'));
  if(config&&(!config.isFile()||config.isSymbolicLink()))
    deny('RC012_WINDOWS_CANARY_PROFILE_UNTRUSTED');
  const task=await taskStatus();
  if(!task||typeof task!=='object'||Array.isArray(task)
    ||Object.getPrototypeOf(task)!==Object.prototype
    ||!allowedTaskScopes.has(task.scope))
    deny('RC012_WINDOWS_CANARY_TASK_UNTRUSTED');
  // An orphan config or Task cannot be silently adopted. No NSIS executes.
  const taskExists=task.scope!=='NOT_INSTALLED';
  if(Boolean(config)!==taskExists)
    deny('RC012_WINDOWS_CANARY_UPGRADE_MIGRATION_REQUIRED');
  if(!taskExists)
    return Object.freeze({scope:'NO_EXISTING_CANARY',
      canaryUpgradeSupported:true,effectsApplied:false});
  if(!VERSION.test(installedVersion??'')
    ||typeof task.schedulerRunning!=='boolean')
    deny('RC012_WINDOWS_CANARY_UPGRADE_MIGRATION_REQUIRED');
  // Both checks are read-only; any source/task drift aborts before journal,
  // owner consent, NSIS launch or owner profile changes.
  const ticket=await prepareCanaryTransition({installedVersion});
  if(!ticket||typeof ticket!=='object'||Array.isArray(ticket)
    ||ticket.originalVersion!==installedVersion
    ||!HEAD.test(ticket.originalHead??'')
    ||!SHA.test(ticket.sourceConfigSha256??'')
    ||ticket.wasRunning!==task.schedulerRunning)
    deny('RC012_WINDOWS_CANARY_UPGRADE_MIGRATION_REQUIRED');
  return Object.freeze({
    scope:'EXISTING_CANARY_OWNER_PINNED_JOURNALED_TRANSITION',
    existingHead:ticket.originalHead,
    canaryUpgradeSupported:true,effectsApplied:false
  });
}
