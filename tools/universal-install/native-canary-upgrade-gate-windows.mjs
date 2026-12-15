// P0 read-only admission for Windows owner Canary package upgrades.
// Provenance and the exact signed rollback package must be independently
// verified by native-cli BEFORE this gate executes. Existing Canary migration
// is owned exclusively by native-os-adapters' journaled transaction; this
// preflight never stops a Task, changes the source pin, or starts NSIS.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {windowsNativePowerShell} from './signed-native-provenance.mjs';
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
// Scope marker only: callers must obtain native package admission, independent
// publisher/rollback evidence and owner consent from their own authorities.
const preflightObservation=fields=>Object.freeze({...fields,
  preflightOnly:true,packageUpgradeAuthorized:false,
  publisherVerifiedByProbe:false,rollbackVerifiedByProbe:false,
  ownerConsentGranted:false,effectsApplied:false
});
// An owner-created operations Pilot is not part of the canonical Canary
// transaction. The installed Pilot pins the old Core EXE/head and can remain
// alive across NSIS, defeating a one-install upgrade. Do not silently adopt,
// stop, or rewrite it. A distinct owner-approved migration is required first.
export function observeUnmanagedWindowsProductionPilot({
  platform=process.platform,run=spawnSync
}={}){
  if(platform!=='win32')
    deny('RC012_WINDOWS_PILOT_PROBE_PLATFORM_REQUIRED');
  const command=[
    "$ErrorActionPreference='Stop'",
    // Windows PowerShell 5.1 emits a harmless CLIXML progress record on
    // first ScheduledTasks import unless progress is disabled explicitly.
    // Preserve stderr fail-closed for actual diagnostics and module errors.
    "$ProgressPreference='SilentlyContinue'",
    // Enumerate with terminating errors: -ErrorAction SilentlyContinue can
    // falsely report ABSENT when Task Scheduler inspection is denied.
    "$matches=@(Get-ScheduledTask -ErrorAction Stop|Where-Object {$_.TaskPath -ceq '\\' -and $_.TaskName -ceq 'ChatGPTRemoteCommander-Unified-Production-Pilot-v012'})",
    "if($matches.Count -gt 1){throw 'RC012_PRODUCTION_PILOT_TASK_AMBIGUOUS'}",
    "if($matches.Count -eq 0){[Console]::Out.Write('ABSENT')}else{[Console]::Out.Write('PRESENT')}"
  ].join('\n');
  const result=run(windowsNativePowerShell(),[
    '-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',
    Buffer.from(command,'utf16le').toString('base64')
  ],{encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:1024});
  if(result?.error||result?.signal||result?.status!==0
    ||!['PRESENT','ABSENT'].includes(result?.stdout)
    ||result.stderr)
    deny('RC012_WINDOWS_UNMANAGED_PILOT_OBSERVATION_UNVERIFIED');
  return result.stdout==='PRESENT';
}
// A native Pilot Task can be Running with only its unprivileged listener.
// Never start a native package transaction unless BOTH bound owner-process
// listeners are independently verified before owner consent or NSIS.
function readOnlyPilotTaskProcess(script,timeoutMs){
  const r=spawnSync(windowsNativePowerShell(),[
    '-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',
    Buffer.from(script,'utf16le').toString('base64')
  ],{encoding:'utf8',windowsHide:true,timeout:Math.min(30000,
    Math.max(1000,timeoutMs??18000)),maxBuffer:8192});
  if(r?.error||r?.signal||r?.status!==0
    ||typeof r.stdout!=='string'||r.stdout.length>8192
    ||r.stderr?.trim())
    deny('RC012_WINDOWS_OWNER_PILOT_RUNTIME_NOT_READY');
  return r.stdout.trim();
}
export async function prepareReadOnlyProductionPilotUpgrade({
  installedVersion,inspectCandidate=null,inspectRuntime=null,
  runPowerShell=readOnlyPilotTaskProcess
}={}){
  const resolveCandidate=inspectCandidate??(await import(
    './native-production-pilot-package-transition-windows.mjs'))
    .inspectWindowsProductionPilotUpgradeCandidate;
  if(typeof resolveCandidate!=='function'||typeof runPowerShell!=='function')
    deny('RC012_WINDOWS_OWNER_PILOT_RUNTIME_PROBE_REQUIRED');
  const candidate=await resolveCandidate({
    expectedInstalledVersion:installedVersion
  });
  if(candidate?.scope==='ABSENT')return candidate;
  if(candidate?.scope!=='OWNER_PINNED_UNMANAGED_PRODUCTION_PILOT')
    deny('RC012_WINDOWS_OWNER_PILOT_RUNTIME_NOT_READY');
  const probe=inspectRuntime??(await import(
    './native-production-pilot-native-effects-windows.mjs'))
    .inspectNativeWindowsProductionPilotProcess;
  if(typeof probe!=='function')
    deny('RC012_WINDOWS_OWNER_PILOT_RUNTIME_PROBE_REQUIRED');
  let observed;
  try{
    observed=await probe({
      expectedInstalledVersion:installedVersion,runPowerShell,
      allowInactive:candidate.wasRunning===false
    });
  }catch{deny('RC012_WINDOWS_OWNER_PILOT_RUNTIME_NOT_READY');}
  const common=observed?.taskBound===true
    &&observed.sourceHead===candidate.sourceHead
    &&observed.version===candidate.installedVersion
    &&observed.changesApplied===false
    &&observed.workerGrantIssued===false
    &&observed.mainChatCutover===false;
  const running=candidate.wasRunning===true
    &&observed?.scope==='OWNER_PINNED_OPERATIONS_PILOT_READ_ONLY'
    &&observed.ownerProcessVerified===true
    &&Number.isSafeInteger(observed.pid)&&observed.pid>0
    &&Number.isSafeInteger(observed.startedAtMs)&&observed.startedAtMs>0
    &&Number.isSafeInteger(observed.parentPid)&&observed.parentPid>0;
  const inactive=candidate.wasRunning===false
    &&observed?.scope==='OWNER_PINNED_INACTIVE_OPERATIONS_PILOT_READ_ONLY'
    &&observed.ownerProcessVerified===false
    &&observed.inactiveTaskVerified===true
    &&observed.portsClosed===true
    &&observed.pid===undefined;
  if(!common||(!running&&!inactive))
    deny('RC012_WINDOWS_OWNER_PILOT_RUNTIME_NOT_READY');
  return inactive?Object.freeze({...candidate,
    inactiveNativePilotVerified:true}):candidate;
}
async function prepareReadOnlyCanaryUpgrade({installedVersion}){
  // The existing transaction owns owner/Task/PID/source-CAS recovery. It
  // performs no effect until suspend() is explicitly called later in the
  // approved native-os-adapters effect() transaction.
  const {prepareWindowsCanaryPackageTransition}=
    await import('./native-canary-package-transition-windows.mjs');
  return prepareWindowsCanaryPackageTransition({
    installedVersion,
    // Read-only eligibility observation for a stale but stopped owner Task.
    // No source pin write, owner approval or effective upgrade is possible here.
    allowInactiveStalePin:true,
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
  inspectUnmanagedPilot=observeUnmanagedWindowsProductionPilot,
  inspectOwnerPilot=prepareReadOnlyProductionPilotUpgrade,
  prepareCanaryTransition=prepareReadOnlyCanaryUpgrade
}={}){
  if(platform!=='windows'||installationKind!=='upgrade')
    return preflightObservation({scope:'NOT_APPLICABLE'});
  if(typeof resolveRoaming!=='function'||typeof stat!=='function'
    ||typeof taskStatus!=='function'
    ||typeof inspectUnmanagedPilot!=='function'
    ||typeof inspectOwnerPilot!=='function'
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
  // Any pending, rollback or superseded private owner-source artifact means
  // an earlier package transaction may have left an unresolved preimage.
  // Fail BEFORE Task transitions, owner consent, or NSIS effects. A newer
  // package or correct-looking source pin never proves that it is disposable.
  for(const name of ['.native-owner-source-pin.pending',
    '.native-owner-source-pin.rollback',
    '.native-owner-source-pin.superseded']){
    if(stat(path.win32.join(profile,name)))
      deny('RC012_WINDOWS_CANARY_UNRESOLVED_RECOVERY_PRESENT');
  }
  // No stale owner recovery evidence remains; now inspect the separately
  // registered Pilot and Canary Task identities before owner consent.
  // This check runs before owner consent, NSIS, Canary suspension, or journals.
  // A separate signed/owner-admitted migration must own the Pilot lifecycle.
  const occupied=await inspectUnmanagedPilot();
  if(typeof occupied!=='boolean')
    deny('RC012_WINDOWS_UNMANAGED_PILOT_OBSERVATION_UNVERIFIED');
  // The operations Pilot is independently owner-enrolled. Admit it only
  // when the exact owner/private-source witness is native-transaction ready.
  // Never turn simple Task presence into permission or a package-only PASS.
  let ownerPilot=null;
  if(occupied){
    ownerPilot=await inspectOwnerPilot({installedVersion});
    if(ownerPilot?.scope!=='OWNER_PINNED_UNMANAGED_PRODUCTION_PILOT'
      ||ownerPilot?.installedVersion!==installedVersion
      ||!HEAD.test(ownerPilot.sourceHead??'')
      ||!SHA.test(ownerPilot.originalLauncherSha256??'')
      ||!SHA.test(ownerPilot.installedExecutableSha256??'')
      ||ownerPilot?.taskVerified!==true
      ||ownerPilot?.launcherReadOnlyVerified!==true
      ||ownerPilot?.legacyConfigVerified!==true
      ||ownerPilot?.installedManifestVerified!==true
      ||!(ownerPilot?.wasRunning===true
        ||(ownerPilot?.wasRunning===false
          &&ownerPilot?.inactiveNativePilotVerified===true))
      ||ownerPilot?.journaledNativeMigrationImplemented!==true
      ||ownerPilot?.workerGrantIssued!==false
      ||ownerPilot?.mainChatCutover!==false
      ||ownerPilot?.changesApplied!==false)
      deny('RC012_WINDOWS_OWNER_PILOT_MIGRATION_REQUIRED');
  }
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
    return preflightObservation({scope:'NO_EXISTING_CANARY',
      ownerPilotMigrationPrepared:ownerPilot!==null,
      canaryUpgradeSupported:true});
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
  return preflightObservation({
    scope:'EXISTING_CANARY_OWNER_PINNED_JOURNALED_TRANSITION',
    existingHead:ticket.originalHead,
    ownerPilotMigrationPrepared:ownerPilot!==null,
    canaryUpgradeSupported:true
  });
}
