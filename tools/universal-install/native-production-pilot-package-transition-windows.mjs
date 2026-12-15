// Read-only admission for the independent, owner-enrolled operations Pilot.
// Unlike the packaged Canary, this Task has a private launcher pinned to
// old EXE, source head and version. Do not adopt, stop, remove or re-register it.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {windowsNativePowerShell} from './signed-native-provenance.mjs';
import {planWindowsProductionPilotLauncherMigration}
 from './native-production-pilot-launcher-migration-windows.mjs';
import {inspectInstalledOwnerTaskHost,windowsOwnerTaskActionBinding}
 from './native-owner-task-host-windows.mjs';

const TASK='ChatGPTRemoteCommander-Unified-Production-Pilot-v012';
const HEAD=/^[a-f0-9]{40}$/;
const SHA=/^[a-f0-9]{64}$/;
const VERSION=/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-dev\.[1-9]\d*)?$/;
const fail=c=>{throw Object.assign(Error(c),{code:c});};
const digest=b=>createHash('sha256').update(b).digest('hex');
const ownerHome=()=>os.userInfo().homedir;
function nativeOwnerPaths(home){
 if(process.platform!=='win32'||!path.win32.isAbsolute(home))
   fail('RC012_PRODUCTION_PILOT_WINDOWS_OWNER_REQUIRED');
 const core=path.win32.join(home,'AppData','Local','Programs',
  'remote-commander-unified','resources','core');
 return Object.freeze({
  core,
  launcher:path.win32.join(home,'AppData','Roaming',
   'ChatGPTRemoteCommander','private-pair','default',
   'production-launch','owner-production-launch.ps1'),
  exe:path.win32.join(home,'AppData','Local','Programs',
   'remote-commander-unified','Remote Commander.exe'),
  package:path.win32.join(core,'package.json'),
  manifest:path.win32.join(core,'source-manifest.json')
 });
}
const INSPECT_TASK=[
 "$ErrorActionPreference='Stop'",
 "$ProgressPreference='SilentlyContinue'",
 "$name='ChatGPTRemoteCommander-Unified-Production-Pilot-v012'",
 "$hits=@(Get-ScheduledTask -ErrorAction Stop|Where-Object {$_.TaskPath -ceq '\\' -and $_.TaskName -ceq $name})",
 "if($hits.Count -gt 1){throw 'RC012_PILOT_TASK_DUPLICATED'}",
 "if($hits.Count -eq 0){[Console]::Out.Write('{\"exists\":false}');exit 0}",
 "$t=$hits[0]",
 "$action=@($t.Actions)",
 "$triggers=@($t.Triggers)",
 "$me=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value",
 "try{$owner=([Security.Principal.NTAccount]::new([string]$t.Principal.UserId)).Translate([Security.Principal.SecurityIdentifier]).Value}catch{throw 'RC012_PILOT_TASK_OWNER_UNVERIFIED'}",
 "$v=[ordered]@{exists=$true;taskName=[string]$t.TaskName;taskPath=[string]$t.TaskPath;state=[string]$t.State;ownerMatch=($owner -ceq $me);actionCount=$action.Count;exe=if($action.Count -eq 1){[string]$action[0].Execute}else{''};args=if($action.Count -eq 1){[string]$action[0].Arguments}else{''};cwd=if($action.Count -eq 1){[string]$action[0].WorkingDirectory}else{''};runLevel=[string]$t.Principal.RunLevel;logonType=[string]$t.Principal.LogonType;multipleInstances=[string]$t.Settings.MultipleInstances;executionTimeLimit=[string]$t.Settings.ExecutionTimeLimit;triggerCount=$triggers.Count}",
 "$v|ConvertTo-Json -Compress"
].join('\n');

function checkedFile(file,max){
 let st;
 try{st=fs.lstatSync(file);}catch{fail('RC012_PRODUCTION_PILOT_FILE_MISSING');}
 if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1
   ||st.size<128||st.size>max)
   fail('RC012_PRODUCTION_PILOT_FILE_UNTRUSTED');
 const bytes=fs.readFileSync(file);
 const after=fs.lstatSync(file);
 if(bytes.length!==st.size||st.ino!==after.ino
   ||st.mtimeMs!==after.mtimeMs||st.ctimeMs!==after.ctimeMs)
   fail('RC012_PRODUCTION_PILOT_FILE_CHANGED');
 return bytes;
}
const norm=s=>path.win32.normalize(s).toLowerCase();

function inspectNativePilotTask(run=spawnSync){
 const r=run(windowsNativePowerShell(),
  ['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',
   Buffer.from(INSPECT_TASK,'utf16le').toString('base64')],
  {encoding:'utf8',windowsHide:true,timeout:16000,maxBuffer:8192});
 if(r?.error||r?.signal||r?.status!==0||r.stderr
   ||typeof r.stdout!=='string'||r.stdout.length>8192)
   fail('RC012_PRODUCTION_PILOT_TASK_OBSERVATION_FAILED');
 let obj;
 try{obj=JSON.parse(r.stdout);}
 catch{fail('RC012_PRODUCTION_PILOT_TASK_OBSERVATION_INVALID');}
 if(obj?.exists===false&&Object.keys(obj).length===1)
   return null;
 if(!obj||obj.exists!==true
   ||Object.keys(obj).length!==14
   ||obj.taskName!==TASK||obj.taskPath!=='\\'
   ||obj.ownerMatch!==true||obj.actionCount!==1
   ||obj.triggerCount!==1
   ||!['Running','Ready'].includes(obj.state)
   ||!['Limited','LeastPrivilege'].includes(obj.runLevel)
   ||!['Interactive','InteractiveToken'].includes(obj.logonType)
   ||obj.multipleInstances!=='IgnoreNew'
   ||obj.executionTimeLimit!=='PT0S')
   fail('RC012_PRODUCTION_PILOT_TASK_UNQUALIFIED');
 return obj;
}

/** Never changes a Task, process, private owner script or installed Core.
 * This is a candidate proof, not signed publisher provenance or a grant.
 * InspectOnly executes the existing no-effect owner launcher path only. */
export function inspectWindowsProductionPilotUpgradeCandidate({
 run=spawnSync,home=ownerHome(),expectedInstalledVersion
}={}){
 if(process.platform!=='win32')
   fail('RC012_PRODUCTION_PILOT_WINDOWS_OWNER_REQUIRED');
 if(typeof expectedInstalledVersion!=='string'||!VERSION.test(expectedInstalledVersion))
   fail('RC012_PRODUCTION_PILOT_EXPECTED_VERSION_REQUIRED');
 const observed=inspectNativePilotTask(run);
 if(observed===null)return Object.freeze({scope:'ABSENT',changesApplied:false});
 const files=nativeOwnerPaths(home);

 let pkg,manifest;
 try{
  pkg=JSON.parse(checkedFile(files.package,65536).toString('utf8'));
  manifest=JSON.parse(checkedFile(files.manifest,131072).toString('utf8'));
 }catch(error){
  if(error?.code?.startsWith('RC012_PRODUCTION_PILOT_'))throw error;
  fail('RC012_PRODUCTION_PILOT_INSTALLED_SOURCE_INVALID');
 }
 if(pkg?.version!==expectedInstalledVersion||manifest?.schema!==2
   ||!HEAD.test(manifest.head??'')||!manifest?.files
   ||typeof manifest.files!=='object')
   fail('RC012_PRODUCTION_PILOT_INSTALLED_SOURCE_DRIFT');
 const generation=inspectInstalledOwnerTaskHost(files.core,{allowLegacy:true});
 const binding=windowsOwnerTaskActionBinding({home,mode:'pilot'});
 const action=binding[generation.mode];
 if(generation.sourceHead!==manifest.head||norm(observed.exe)!==norm(action.execute)
   ||observed.args!==action.arguments||norm(observed.cwd)!==norm(action.workingDirectory))
   fail('RC012_PRODUCTION_PILOT_TASK_ACTION_CHANGED');
 const bytes=checkedFile(files.launcher,65536);
 const exeSha=digest(checkedFile(files.exe,256*1024*1024));
 const raw=bytes.toString('utf8');
 if(!raw.includes("$wantExe='"+exeSha+"'")
   ||!raw.includes("$wantHead='"+manifest.head+"'")
   ||!raw.includes("$pkg.version -cne '"+pkg.version+"'"))
   fail('RC012_PRODUCTION_PILOT_LAUNCHER_SOURCE_DRIFT');
 // Native launcher read-only preflight independently verifies config, legacy
 // Tunnel pin, active owner seat and the historical installed source hashes.
 const inspect=run('C:\\Program Files\\PowerShell\\7\\pwsh.exe',
  ['-NoLogo','-NoProfile','-NonInteractive','-File',files.launcher,
   '-InspectOnly'],
  {encoding:'utf8',windowsHide:true,timeout:16000,maxBuffer:8192});
 if(inspect?.error||inspect?.signal||inspect?.status!==0||inspect.stderr
   ||typeof inspect.stdout!=='string')
   fail('RC012_PRODUCTION_PILOT_OWNER_INSPECT_DENIED');
 let owner;
 try{owner=JSON.parse(inspect.stdout);}
 catch{fail('RC012_PRODUCTION_PILOT_OWNER_INSPECT_INVALID');}
 if(owner?.status!=='RC012_PRODUCTION_PILOT_OWNER_PRECHECK_PASS'
   ||owner.nativeVersion!==pkg.version
   ||owner.targetCorePort!==53199||owner.targetProtectedPort!==53198
   ||owner.nativePackageVerified!==true||owner.legacyConfigVerified!==true
   ||owner.taskOrRuntimeChanged!==false||owner.workerGrantIssued!==false
   ||owner.mainChatCutover!==false)
   fail('RC012_PRODUCTION_PILOT_OWNER_INSPECT_INVALID');
 return Object.freeze({
  scope:'OWNER_PINNED_UNMANAGED_PRODUCTION_PILOT',
  installedVersion:pkg.version,sourceHead:manifest.head,
  originalLauncherSha256:digest(bytes),installedExecutableSha256:exeSha,
  wasRunning:observed.state==='Running',
  taskVerified:true,launcherReadOnlyVerified:true,
  legacyConfigVerified:true,
  installedManifestVerified:true,
  journaledNativeMigrationImplemented:true,
  workerGrantIssued:false,mainChatCutover:false,changesApplied:false
 });
}

export function planOwnerProductionPilotUpgradeFromEvidence({
 pilot,originalBytes,toVersion,toHead,toExecutableSha256
}={}){
 if(pilot?.scope!=='OWNER_PINNED_UNMANAGED_PRODUCTION_PILOT'
   ||pilot.taskVerified!==true||pilot.launcherReadOnlyVerified!==true
   ||pilot.journaledNativeMigrationImplemented!==true
   ||digest(originalBytes)!==pilot.originalLauncherSha256)
   fail('RC012_PRODUCTION_PILOT_OWNER_EVIDENCE_INVALID');
 return planWindowsProductionPilotLauncherMigration({
  originalBytes,fromVersion:pilot.installedVersion,toVersion,
  fromHead:pilot.sourceHead,toHead,
  fromExecutableSha256:pilot.installedExecutableSha256,
  toExecutableSha256
 });
}


/** Explicit effect seam for the future approved native NSIS transaction.
 * All OS actions are supplied by the canonical owner-limited adapter; this
 * contract alone cannot stop a Task, write a launcher, grant or cut over.
 * The caller must persist the real package transaction journal, not retry
 * blindly after an unknown result. */
export function createWindowsProductionPilotTransaction({
 pilot,originalBytes,operations,
 planLauncher=planWindowsProductionPilotLauncherMigration
}={}){
 const names=['readInstalled','readTask','readLauncherSha256',
  'stopTask','startTask','replaceLauncher','restoreLauncher',
  'verifyProtectedIngress','finalizeLauncherBackup'];
 if(pilot?.scope!=='OWNER_PINNED_UNMANAGED_PRODUCTION_PILOT'
   ||pilot.taskVerified!==true||typeof pilot.wasRunning!=='boolean'
   ||!Buffer.isBuffer(originalBytes)
   ||digest(originalBytes)!==pilot.originalLauncherSha256
   ||typeof planLauncher!=='function'
   ||!operations||names.some(n=>typeof operations[n]!=='function'))
   fail('RC012_PRODUCTION_PILOT_TRANSACTION_EVIDENCE_UNTRUSTED');
 const old={version:pilot.installedVersion,head:pilot.sourceHead,
   exeSha:pilot.installedExecutableSha256};
 let phase='NEW',effectiveSha=pilot.originalLauncherSha256;
 let prepared=null,completedTarget=null;
 const ensureInstalled=async target=>{
   const result=await operations.readInstalled();
   if(result?.version!==target.version||result.head!==target.head
     ||result.exeSha!==target.exeSha)
     fail('RC012_PRODUCTION_PILOT_INSTALLED_EVIDENCE_DRIFT');
 };
 const task=async wanted=>{
   const result=await operations.readTask();
   if(result?.taskBound!==true||result.state!==wanted
     ||result.privateOwnerVerified!==true)
     fail('RC012_PRODUCTION_PILOT_TASK_STATE_UNVERIFIED');
 };
 const stop=async()=>{
   const t=await operations.readTask();
   if(t?.taskBound!==true||t.state!=='Running'
     ||t.privateOwnerVerified!==true)
     fail('RC012_PRODUCTION_PILOT_TASK_STATE_UNVERIFIED');
   const proof=await operations.stopTask(t);
   if(proof?.taskStopped!==true||proof.portsClosed!==true
     ||proof.pinnedProcessReconciled!==true)
     fail('RC012_PRODUCTION_PILOT_STOP_NOT_VERIFIED');
   await task('Ready');
 };
 const restore=async()=>{
   const now=await operations.readLauncherSha256();
   if(now===pilot.originalLauncherSha256){effectiveSha=now;return;}
   if(now!==effectiveSha&&now!==prepared?.updatedSha256)
     fail('RC012_PRODUCTION_PILOT_LAUNCHER_RECOVERY_DRIFT');
   effectiveSha=now;
   const receipt=await operations.restoreLauncher({
     expectedSha256:now,originalBytes
   });
   if(receipt?.updatedSha256!==pilot.originalLauncherSha256
     ||await operations.readLauncherSha256()!==pilot.originalLauncherSha256)
     fail('RC012_PRODUCTION_PILOT_LAUNCHER_RECOVERY_UNVERIFIED');
   effectiveSha=pilot.originalLauncherSha256;
 };
 const start=async target=>{
   await task('Ready');
   const receipt=await operations.startTask();
   if(receipt?.taskStarted!==true)
     fail('RC012_PRODUCTION_PILOT_START_NOT_VERIFIED');
   // Windows Task Scheduler reports Running before Electron opens 53198/53199.
   // Owner-pinned process evidence may take >50s on real hardware. Delegate
   // its bounded readiness wait to the native mTLS/process witness, then
   // recheck the Task state; a foreground immediate check falsely fails.
   const witness=await operations.verifyProtectedIngress(target);
   await task('Running');
   if(witness?.privateMtlsVerified!==true
     ||witness.ownerPidVerified!==true
     ||witness.installedHead!==target.head
     ||witness.installedVersion!==target.version
     ||witness.mainChatCutover!==false
     ||witness.workerGrantIssued!==false)
     fail('RC012_PRODUCTION_PILOT_REBOUND_WITNESS_DENIED');
 };
 return Object.freeze({
   originalVersion:old.version,originalHead:old.head,
   get phase(){return phase;},
   async suspend(){
     if(phase!=='NEW')
       fail('RC012_PRODUCTION_PILOT_EFFECT_OUT_OF_ORDER');
     await ensureInstalled(old);
     if(await operations.readLauncherSha256()!==pilot.originalLauncherSha256)
       fail('RC012_PRODUCTION_PILOT_LAUNCHER_CONCURRENT_CHANGE');
     // A verified inactive Pilot requires no Task start/stop. Never turn
     // a package-only migration into new privileged owner execution.
     phase='STOP_OUTCOME_UNKNOWN';
     if(pilot.wasRunning)await stop();
     else await task('Ready');
     phase='SUSPENDED';
     return Object.freeze({taskStopped:true,portsClosed:true,
       packageInstalled:false,workerGrantIssued:false});
   },
   async complete({version,head,exeSha}={}){
     if(!['SUSPENDED','ROLLBACK_PREPARED'].includes(phase))
       fail('RC012_PRODUCTION_PILOT_EFFECT_OUT_OF_ORDER');
     const target={version,head,exeSha};
     await ensureInstalled(target);
     await task('Ready');
     if(target.version!==old.version){
       if(phase!=='SUSPENDED')
         fail('RC012_PRODUCTION_PILOT_EFFECT_OUT_OF_ORDER');
       const plan=planLauncher({
         originalBytes,fromVersion:old.version,toVersion:version,
         fromHead:old.head,toHead:head,
         fromExecutableSha256:old.exeSha,toExecutableSha256:exeSha
       });
       prepared=plan;
       phase='LAUNCHER_OUTCOME_UNKNOWN';
       const reply=await operations.replaceLauncher({
         expectedSha256:pilot.originalLauncherSha256,
         updatedBytes:plan.updatedBytes,updatedSha256:plan.updatedSha256
       });
       if(reply?.updatedSha256!==plan.updatedSha256
         ||await operations.readLauncherSha256()!==plan.updatedSha256)
         fail('RC012_PRODUCTION_PILOT_LAUNCHER_WRITE_UNVERIFIED');
       effectiveSha=plan.updatedSha256;
     }else{
       if(head!==old.head||exeSha!==old.exeSha)
         fail('RC012_PRODUCTION_PILOT_ROLLBACK_TARGET_MISMATCH');
       if(await operations.readLauncherSha256()!==pilot.originalLauncherSha256)
         fail('RC012_PRODUCTION_PILOT_ROLLBACK_SCRIPT_MISMATCH');
     }
     phase='START_OUTCOME_UNKNOWN';
     if(pilot.wasRunning)await start(target);
     else await task('Ready');
     completedTarget={...target};
     phase='COMPLETE';
     return Object.freeze({
       productionPilotRebound:pilot.wasRunning,
       productionPilotPreservedInactive:!pilot.wasRunning,
       installedHead:head,version,launcherSha256:effectiveSha,
       previousLauncherSha256:pilot.originalLauncherSha256,
       rollbackSourcePreserved:true,
       taskReregistered:false,workerGrantIssued:false,
       mainChatCutover:false
     });
   },
   async finalizeVerified(){
     if(phase!=='COMPLETE'||!completedTarget)
       fail('RC012_PRODUCTION_PILOT_EFFECT_OUT_OF_ORDER');
     // Finalization is exclusively after the OUTER native journal VERIFIED.
     // Never sacrifice the exact previous-launcher recovery source merely
     // because one Task has already started successfully.
     phase='FINALIZATION_OUTCOME_UNKNOWN';
     await ensureInstalled(completedTarget);
     await task(pilot.wasRunning?'Running':'Ready');
     if(await operations.readLauncherSha256()!==effectiveSha)
       fail('RC012_PRODUCTION_PILOT_FINALIZATION_SOURCE_DRIFT');
     if(pilot.wasRunning){
       const proof=await operations.verifyProtectedIngress(completedTarget);
       if(proof?.privateMtlsVerified!==true
         ||proof.ownerPidVerified!==true
         ||proof.installedVersion!==completedTarget.version
         ||proof.installedHead!==completedTarget.head
         ||proof.mainChatCutover!==false||proof.workerGrantIssued!==false)
         fail('RC012_PRODUCTION_PILOT_FINALIZATION_INGRESS_DENIED');
     }
     const cleanup=await operations.finalizeLauncherBackup({
       currentSha256:effectiveSha,
       previousSha256:pilot.originalLauncherSha256,
       candidateSha256:prepared?.updatedSha256??null
     });
     if(cleanup?.backupFinalized!==true
       ||await operations.readLauncherSha256()!==effectiveSha)
       fail('RC012_PRODUCTION_PILOT_FINALIZATION_UNVERIFIED');
     phase='FINAL';
     return Object.freeze({productionPilotFinalized:true,
       productionPilotPreservedInactive:!pilot.wasRunning,
       installedHead:completedTarget.head,
       workerGrantIssued:false,mainChatCutover:false});
   },
   async prepareRollbackRecovery(){
     if(!['SUSPENDED','LAUNCHER_OUTCOME_UNKNOWN',
       'START_OUTCOME_UNKNOWN','COMPLETE'].includes(phase))
       fail('RC012_PRODUCTION_PILOT_EFFECT_OUT_OF_ORDER');
     phase='ROLLBACK_RECOVERY_UNKNOWN';
     const t=await operations.readTask();
     if(pilot.wasRunning&&t?.state==='Running')await stop();
     else await task('Ready');
     // A foreign start of a previously inactive owner Pilot is NEVER
     // silently stopped or adopted to make package rollback appear safe.
     await restore();
     phase='ROLLBACK_PREPARED';
     return Object.freeze({sourcePinRestored:true,taskStopped:true});
   },
   async recoverUnchanged(){
     if(!['STOP_OUTCOME_UNKNOWN','SUSPENDED','ROLLBACK_PREPARED',
       'LAUNCHER_OUTCOME_UNKNOWN','START_OUTCOME_UNKNOWN','COMPLETE'].includes(phase))
       fail('RC012_PRODUCTION_PILOT_EFFECT_OUT_OF_ORDER');
     phase='RECOVERY_OUTCOME_UNKNOWN';
     await ensureInstalled(old);
     let t=await operations.readTask();
     if(!pilot.wasRunning&&t?.state!=='Ready')
       fail('RC012_PRODUCTION_PILOT_INACTIVE_RUNTIME_DRIFT');
     if(t?.state==='Starting'){
       // After a lost stop acknowledgment, an OS owner Task may be Running
       // while only ONE of its exact two pinned loopback listeners is ready.
       // Wait for the same original signed-process+owner+private mTLS witness
       // BEFORE deciding whether a second bounded stop can safely proceed.
       const proof=await operations.verifyProtectedIngress(old);
       if(proof?.privateMtlsVerified!==true
         ||proof.ownerPidVerified!==true
         ||proof.installedVersion!==old.version
         ||proof.installedHead!==old.head
         ||proof.workerGrantIssued!==false
         ||proof.mainChatCutover!==false)
         fail('RC012_PRODUCTION_PILOT_RECOVERY_STARTING_UNVERIFIED');
       t=await operations.readTask();
     }
     if(pilot.wasRunning&&t?.state==='Running')await stop();
     else await task('Ready');
     await restore();
     if(pilot.wasRunning)await start(old);
     else await task('Ready');
     // A reverted candidate may leave only its .superseded private file.
     // Remove it solely after old-package, original launcher and pinned
     // private mTLS/Task rebound are independently proven; a failure here
     // is recovery uncertainty, never a generic NO_CHANGE success.
     const cleanup=await operations.finalizeLauncherBackup({
       currentSha256:pilot.originalLauncherSha256,
       previousSha256:pilot.originalLauncherSha256,
       candidateSha256:prepared?.updatedSha256??null
     });
     if(cleanup?.backupFinalized!==true
       ||await operations.readLauncherSha256()!==pilot.originalLauncherSha256)
       fail('RC012_PRODUCTION_PILOT_RECOVERY_CLEANUP_UNVERIFIED');
     phase='RECOVERED';
     return Object.freeze({restoredOriginalSource:true,
       productionPilotRebound:pilot.wasRunning,
       productionPilotPreservedInactive:!pilot.wasRunning,
       workerGrantIssued:false,mainChatCutover:false});
   }
 });
}
