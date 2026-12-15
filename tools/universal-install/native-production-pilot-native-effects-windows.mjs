// Fixed Windows owner-only operations Pilot adapter for an already-approved
// native NSIS transaction. No Task enrollment, privilege elevation, grants or
// ChatGPT route writes. Caller supplies the transaction's native PS executor.
// These effects are NOT independently authorized by loading this module.
import fs from 'node:fs';
import {readPinnedFileSync} from '../../src/pinned-file-read-sync.mjs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {inspectConnectionIngress} from './native-connection-ingress.mjs';
import {inspectWindowsProductionPilotUpgradeCandidate,
 createWindowsProductionPilotTransaction}
 from './native-production-pilot-package-transition-windows.mjs';
import {inspectInstalledOwnerTaskHost,windowsOwnerTaskActionBinding,windowsOwnerTaskParentProofLines}
 from './native-owner-task-host-windows.mjs';

const fail=c=>{throw Object.assign(Error(c),{code:c});};
const SHA=/^[a-f0-9]{64}$/;
const HEAD=/^[a-f0-9]{40}$/;
const VERSION=/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-dev\.[1-9]\d*)?$/;
const digest=b=>createHash('sha256').update(b).digest('hex');
const quote=s=>"'"+s.replaceAll("'","''")+"'";
const SCRIPT_NAME='owner-production-launch.ps1';
function ownerFiles(){
 if(process.platform!=='win32')
   fail('RC012_PILOT_NATIVE_OWNER_WINDOWS_REQUIRED');
 const home=os.userInfo().homedir;
 if(!path.win32.isAbsolute(home))
   fail('RC012_PILOT_NATIVE_OWNER_HOME_UNQUALIFIED');
 const app=path.win32.join(home,'AppData','Local',
  'Programs','remote-commander-unified');
 const core=path.win32.join(app,'resources','core');
 const privateRoot=path.win32.join(home,'AppData','Roaming',
  'ChatGPTRemoteCommander','private-pair','default','production-launch');
 return Object.freeze({
  exe:path.win32.join(app,'Remote Commander.exe'),
  core,manifest:path.win32.join(core,'source-manifest.json'),
  package:path.win32.join(core,'package.json'),
  script:path.win32.join(privateRoot,SCRIPT_NAME),
  stage:path.win32.join(privateRoot,'.rc012-pilot-source.pending'),
  backup:path.win32.join(privateRoot,'.rc012-pilot-source.rollback'),
  superseded:path.win32.join(privateRoot,'.rc012-pilot-source.superseded')
 });
}
export function safeFile(file,{min=1,max=256*1024*1024}={}){
 const st=fs.lstatSync(file,{bigint:true});
 if(!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||min<1||max<min
   ||!st.isFile()||st.isSymbolicLink()||st.nlink!==1n
   ||st.size<BigInt(min)||st.size>BigInt(max))
   fail('RC012_PILOT_NATIVE_FILE_UNTRUSTED');
 return readPinnedFileSync(file,max,st,'RC012_PILOT_NATIVE_FILE_CHANGED');
}
function jsonFile(file,max=131072){
 try{return JSON.parse(safeFile(file,{min:32,max}).toString('utf8'));}
 catch(error){
  if(error?.code?.startsWith('RC012_PILOT_NATIVE_'))throw error;
  fail('RC012_PILOT_NATIVE_MANIFEST_UNTRUSTED');
 }
}
function installed(files){
 const manifest=jsonFile(files.manifest),pkg=jsonFile(files.package,65536);
 if(manifest?.schema!==2||!HEAD.test(manifest?.head??'')
   ||!VERSION.test(pkg?.version??'')||!manifest?.files)
   fail('RC012_PILOT_NATIVE_INSTALL_SOURCE_UNVERIFIED');
 return Object.freeze({version:pkg.version,head:manifest.head,
  exeSha:digest(safeFile(files.exe))});
}
function nativeTaskScript(files,action){
 const expectedCore=files.core;
 const generation=inspectInstalledOwnerTaskHost(expectedCore,{allowLegacy:true}).mode;
 const binding=windowsOwnerTaskActionBinding({home:os.userInfo().homedir,mode:'pilot'});
 const expectedAction=binding[generation];
 const lines=[
  "$ErrorActionPreference='Stop'",
  "$ProgressPreference='SilentlyContinue'",
  "$name='ChatGPTRemoteCommander-Unified-Production-Pilot-v012'",
  "$ts=@(Get-ScheduledTask -ErrorAction Stop|Where-Object {$_.TaskPath -ceq '\\' -and $_.TaskName -ceq $name})",
  "if($ts.Count -ne 1){throw 'RC012_PILOT_TASK_IDENTITY_CHANGED'}",
  "$t=$ts[0]",
  "$owner=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value",
  "try{$sid=([Security.Principal.NTAccount]::new([string]$t.Principal.UserId)).Translate([Security.Principal.SecurityIdentifier]).Value}catch{throw 'RC012_PILOT_TASK_OWNER_CHANGED'}",
  "$a=@($t.Actions)",
  "if($sid -cne $owner -or $a.Count -ne 1 -or [string]$t.Principal.RunLevel -ne 'Limited' -or [string]$t.Principal.LogonType -ne 'Interactive' -or [string]$t.Settings.MultipleInstances -ne 'IgnoreNew' -or [string]$t.Settings.ExecutionTimeLimit -ne 'PT0S'){throw 'RC012_PILOT_TASK_OWNER_CHANGED'}",
  "$wantArgs="+quote(expectedAction.arguments),
  "$wantActionExe="+quote(expectedAction.execute),
  "$wantCore="+quote(expectedCore),
  "if($a[0].Arguments -cne $wantArgs -or $a[0].WorkingDirectory -ine $wantCore -or $a[0].Execute -ine $wantActionExe){throw 'RC012_PILOT_TASK_ACTION_DRIFT'}",
  "$ports=@(53198,53199)",
  "$links=@(Get-NetTCPConnection -State Listen -ErrorAction Stop|Where-Object {$ports -contains [int]$_.LocalPort})"
 ];
 if(action==='read')return lines;
 if(action==='start'){
  lines.push(
   "if([string]$t.State -cne 'Ready' -or $links.Count -ne 0){throw 'RC012_PILOT_START_STATE_DRIFT'}",
   "Start-ScheduledTask -TaskPath '\\' -TaskName $name -ErrorAction Stop",
   "$deadline=[DateTime]::UtcNow.AddSeconds(35)",
   "do{$n=Get-ScheduledTask -TaskPath '\\' -TaskName $name -ErrorAction Stop;if([string]$n.State -eq 'Running'){break};Start-Sleep -Milliseconds 300}while([DateTime]::UtcNow -lt $deadline)",
   "if([string]$n.State -cne 'Running'){throw 'RC012_PILOT_START_NOT_RUNNING'}",
   "[Console]::Out.Write('RC012_PILOT_STARTED')"
  );
 }else if(action!=='read')fail('RC012_PILOT_TASK_ACTION_INVALID');
 return lines;
}
function processLines(files){
 const expectedExe=files.exe;
 const expectedCore=path.win32.join(files.core,'src','server-v0.3.mjs');
 return [
  "if($links.Count -eq 0){if([string]$t.State -eq 'Ready'){[Console]::Out.Write('{\"state\":\"absent\"}');exit 0};if([string]$t.State -eq 'Running'){[Console]::Out.Write('{\"state\":\"starting\"}');exit 0};throw 'RC012_PILOT_TASK_STATE_DRIFT'}",
  "if([string]$t.State -cne 'Running'){throw 'RC012_PILOT_TASK_PROCESS_STATE_DRIFT'}",
  "if($links.Count -lt 1 -or $links.Count -gt 2 -or @($links|Where-Object {$_.LocalAddress -cne '127.0.0.1'}).Count -ne 0 -or @($links|Select-Object -ExpandProperty OwningProcess -Unique).Count -ne 1){throw 'RC012_PILOT_PROCESS_LISTENER_MISMATCH'}",
  "$pidNumber=[int]$links[0].OwningProcess",
  "$proc=Get-CimInstance Win32_Process -Filter ('ProcessId='+$pidNumber) -ErrorAction Stop",
  "if($null -eq $proc -or $proc.Name -cne 'Remote Commander.exe'){throw 'RC012_PILOT_PROCESS_IDENTITY_DRIFT'}",
  "$user=Invoke-CimMethod -InputObject $proc -MethodName GetOwnerSid -ErrorAction Stop",
  "if($user.ReturnValue -ne 0 -or $user.Sid -cne $owner){throw 'RC012_PILOT_PROCESS_OWNER_DRIFT'}",
  "$expectedExe="+quote(expectedExe),
  "$expectedEntry="+quote(expectedCore),
  "$expectedCommand='\"'+$expectedExe+'\" \"'+$expectedEntry+'\"'",
  // Start-Process may serialize a trusted no-space entry without quotes.
  // No arbitrary argv, altered exe, whitespace-containing bare paths or
  // extra switches are accepted by the exact two-choice comparison.
  "$expectedBareEntryCommand=if($expectedEntry -notmatch '\\s'){'\"'+$expectedExe+'\" '+$expectedEntry}else{$null}",
  "if($proc.ExecutablePath -ine $expectedExe -or ($proc.CommandLine.Trim() -ine $expectedCommand -and ($null -eq $expectedBareEntryCommand -or $proc.CommandLine.Trim() -ine $expectedBareEntryCommand))){throw 'RC012_PILOT_PROCESS_COMMAND_DRIFT'}",
  "$parent=Get-CimInstance Win32_Process -Filter ('ProcessId='+[int]$proc.ParentProcessId) -ErrorAction Stop",
  "$expectedOwnerSid=$owner",
  ...windowsOwnerTaskParentProofLines({home:os.userInfo().homedir,mode:'pilot',
   generation:inspectInstalledOwnerTaskHost(files.core,{allowLegacy:true}).mode}),
  "if($links.Count -eq 1){[Console]::Out.Write('{\"state\":\"starting\"}');exit 0}",
  "$v=[ordered]@{state='running';pid=$pidNumber;startedAtMs=[long]([DateTimeOffset]$proc.CreationDate).ToUnixTimeMilliseconds();parentPid=[int]$proc.ParentProcessId}",
  "$v|ConvertTo-Json -Compress"
 ];
}
function parsePS(runPS,lines,timeout=14000){
 if(typeof runPS!=='function')fail('RC012_PILOT_NATIVE_PS_RUNNER_REQUIRED');
 const output=runPS(lines.join('\n'),timeout);
 if(typeof output!=='string'||output.length>8192)
   fail('RC012_PILOT_NATIVE_PS_RESPONSE_INVALID');
 return output;
}
function inspectTask(files,runPS){
 const command=nativeTaskScript(files,'read').concat(processLines(files));
 const raw=parsePS(runPS,command,18000);
 let value;
 try{value=JSON.parse(raw);}catch{fail('RC012_PILOT_PROCESS_OBSERVATION_INVALID');}
 if(value?.state==='absent'){
  return {taskBound:true,privateOwnerVerified:true,state:'Ready'};
 }
 if(value?.state==='starting'){
  return {taskBound:true,privateOwnerVerified:true,state:'Starting'};
 }
 if(value?.state!=='running'
   ||!Number.isSafeInteger(value.pid)||value.pid<1
   ||!Number.isSafeInteger(value.startedAtMs)||value.startedAtMs<1
   ||!Number.isSafeInteger(value.parentPid)||value.parentPid<1)
   fail('RC012_PILOT_PROCESS_OBSERVATION_INVALID');
 return {taskBound:true,privateOwnerVerified:true,state:'Running',
  pid:value.pid,startedAtMs:value.startedAtMs,parentPid:value.parentPid};
}
function buildStopTaskScript(files,observation){
 if(!observation||observation.state!=='Running'
   ||!Number.isSafeInteger(observation.pid)
   ||!Number.isSafeInteger(observation.startedAtMs))
   fail('RC012_PILOT_STOP_PROCESS_PIN_REQUIRED');
 const lines=nativeTaskScript(files,'read').concat(processLines(files).slice(1,-1));
 // The inspection above validates exe/owner/parent and still holds a precise
 // PID+birth time; a foreign process can never be treated as a leftover.
 lines.push(
  "if([long]([DateTimeOffset]$proc.CreationDate).ToUnixTimeMilliseconds() -ne "+
    observation.startedAtMs+" -or $pidNumber -ne "+observation.pid+"){throw 'RC012_PILOT_STOP_PROCESS_CHANGED'}",
  "if([string]$t.State -cne 'Running'){throw 'RC012_PILOT_STOP_TASK_CHANGED'}",
  "Stop-ScheduledTask -TaskPath '\\' -TaskName $name -ErrorAction Stop",
  "$deadline=[DateTime]::UtcNow.AddSeconds(30)",
  "do{$n=Get-ScheduledTask -TaskPath '\\' -TaskName $name -ErrorAction Stop;if([string]$n.State -eq 'Ready'){break};Start-Sleep -Milliseconds 250}while([DateTime]::UtcNow -lt $deadline)",
  "if([string]$n.State -ne 'Ready'){throw 'RC012_PILOT_TASK_STOP_UNVERIFIED'}",
  // After the exact owned Task is Ready, let its pinned process exit
  // naturally. Reject every foreign PID/address BEFORE forced shutdown.
  "$settle=[DateTime]::UtcNow.AddSeconds(4)",
  "do{",
  " $remain=@(Get-NetTCPConnection -State Listen -ErrorAction Stop|Where-Object {$ports -contains [int]$_.LocalPort})",
  " if($remain.Count -eq 0){break}",
  " if($remain.Count -gt 2 -or @($remain|Where-Object {$_.OwningProcess -ne "+observation.pid+" -or $_.LocalAddress -ne '127.0.0.1'}).Count -ne 0){throw 'RC012_PILOT_ORPHAN_IDENTITY_DRIFT'}",
  " Start-Sleep -Milliseconds 200",
  "}while([DateTime]::UtcNow -lt $settle)",
  "if($remain.Count -gt 0){",
  " if($remain.Count -lt 1 -or $remain.Count -gt 2 -or @($remain|Where-Object {$_.OwningProcess -ne "+observation.pid+" -or $_.LocalAddress -ne '127.0.0.1'}).Count -ne 0){throw 'RC012_PILOT_ORPHAN_IDENTITY_DRIFT'}",
  " $verify=Get-CimInstance Win32_Process -Filter ('ProcessId='+"+observation.pid+") -ErrorAction Stop",
  " if($null -eq $verify){",
  "  $post=@(Get-NetTCPConnection -State Listen -ErrorAction Stop|Where-Object {$ports -contains [int]$_.LocalPort})",
  "  if($post.Count -ne 0){throw 'RC012_PILOT_ORPHAN_PROCESS_UNKNOWN'}",
  " }else{",
  " $who=Invoke-CimMethod -InputObject $verify -MethodName GetOwnerSid -ErrorAction Stop",
  " if($null -eq $verify -or $who.ReturnValue -ne 0 -or $who.Sid -cne $owner -or $verify.ExecutablePath -ine $expectedExe -or ($verify.CommandLine.Trim() -ine $expectedCommand -and ($null -eq $expectedBareEntryCommand -or $verify.CommandLine.Trim() -ine $expectedBareEntryCommand)) -or [long]([DateTimeOffset]$verify.CreationDate).ToUnixTimeMilliseconds() -ne "+observation.startedAtMs+"){throw 'RC012_PILOT_ORPHAN_IDENTITY_DRIFT'}",
  " try{Stop-Process -Id "+observation.pid+" -Force -ErrorAction Stop}",
  " catch{",
  "  $post=@(Get-NetTCPConnection -State Listen -ErrorAction Stop|Where-Object {$ports -contains [int]$_.LocalPort})",
  "  if($post.Count -ne 0){throw 'RC012_PILOT_ORPHAN_KILL_UNVERIFIED'}",
  " }",
  " }",
  "}",
  "$cutoff=[DateTime]::UtcNow.AddSeconds(12)",
  "do{$remain=@(Get-NetTCPConnection -State Listen -ErrorAction Stop|Where-Object {$ports -contains [int]$_.LocalPort});if($remain.Count -eq 0){break};Start-Sleep -Milliseconds 200}while([DateTime]::UtcNow -lt $cutoff)",
  "if($remain.Count -ne 0){throw 'RC012_PILOT_ORPHAN_PROCESS_REMAINS'}",
  "[Console]::Out.Write('RC012_PILOT_STOPPED_CLEAN')"
 );
 return lines;
}
function stopOwnedTask(files,runPS,observation){
 const lines=buildStopTaskScript(files,observation);
 const output=parsePS(runPS,lines,45000);
 if(output!=='RC012_PILOT_STOPPED_CLEAN')
   fail('RC012_PILOT_STOP_NOT_VERIFIED');
 return {taskStopped:true,portsClosed:true,pinnedProcessReconciled:true};
}
const PS_HASH=[
 "function Sha([string]$file){$f=[IO.File]::Open($file,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read);try{$sha=[Security.Cryptography.SHA256]::Create();try{return ([BitConverter]::ToString($sha.ComputeHash($f))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}}finally{$f.Dispose()}}"
];
function privateScriptCAS(files,runPS,expectedSha,contents){
 if(!SHA.test(expectedSha)||!Buffer.isBuffer(contents)||contents.length<1200
   ||contents.length>65536||fs.existsSync(files.stage)
   ||fs.existsSync(files.backup)||fs.existsSync(files.superseded))
   fail('RC012_PILOT_LAUNCHER_CAS_PRECONDITION');
 if(digest(safeFile(files.script,{min:1200,max:65536}))!==expectedSha)
   fail('RC012_PILOT_LAUNCHER_CONCURRENT_CHANGE');
 const fd=fs.openSync(files.stage,'wx',0o600);
 try{fs.writeSync(fd,contents);fs.fsyncSync(fd);}
 finally{fs.closeSync(fd);}
 const updatedSha=digest(contents);
 const lines=[
  "$ErrorActionPreference='Stop'",
  ...PS_HASH,
  "$src="+quote(files.stage),
  "$dst="+quote(files.script),
  "$backup="+quote(files.backup),
  "if((Sha $dst) -cne '"+expectedSha+"'){throw 'RC012_PILOT_SOURCE_CHANGED'}",
  "if((Sha $src) -cne '"+updatedSha+"'){throw 'RC012_PILOT_STAGE_CHANGED'}",
  "if(Test-Path -LiteralPath $backup){throw 'RC012_PILOT_BACKUP_COLLISION'}",
  "[IO.File]::Replace($src,$dst,$backup)",
  "if((Sha $dst) -cne '"+updatedSha+"' -or (Sha $backup) -cne '"+expectedSha+"'){throw 'RC012_PILOT_FILE_REPLACE_UNVERIFIED'}",
  "[Console]::Out.Write('RC012_PILOT_SCRIPT_REPLACED')"
 ];
 if(parsePS(runPS,lines,25000)!=='RC012_PILOT_SCRIPT_REPLACED')
   fail('RC012_PILOT_SCRIPT_REPLACE_UNVERIFIED');
 if(digest(safeFile(files.script,{min:1200,max:65536}))!==updatedSha)
   fail('RC012_PILOT_SCRIPT_READBACK_MISMATCH');
 return {updatedSha256:updatedSha};
}
function privateScriptRestore(files,runPS,expectedSha,originalBytes){
 const originalSha=digest(originalBytes);
 if(!SHA.test(expectedSha)||!fs.existsSync(files.backup)
   ||fs.existsSync(files.superseded))
   fail('RC012_PILOT_RECOVERY_NOT_AVAILABLE');
 if(digest(safeFile(files.script,{min:1200,max:65536}))!==expectedSha
   ||digest(safeFile(files.backup,{min:1200,max:65536}))!==originalSha)
   fail('RC012_PILOT_RECOVERY_FILE_DRIFT');
 const lines=[
  "$ErrorActionPreference='Stop'",...PS_HASH,
  "$src="+quote(files.backup),"$dst="+quote(files.script),
  "$superseded="+quote(files.superseded),
  "if((Sha $src) -cne '"+originalSha+"' -or (Sha $dst) -cne '"+expectedSha+"'){throw 'RC012_PILOT_RECOVERY_CAS_DRIFT'}",
  "[IO.File]::Replace($src,$dst,$superseded)",
  "if((Sha $dst) -cne '"+originalSha+"'){throw 'RC012_PILOT_RECOVERY_FAILED'}",
  "[Console]::Out.Write('RC012_PILOT_SCRIPT_RESTORED')"
 ];
 if(parsePS(runPS,lines,25000)!=='RC012_PILOT_SCRIPT_RESTORED'
   ||digest(safeFile(files.script,{min:1200,max:65536}))!==originalSha)
   fail('RC012_PILOT_RECOVERY_UNVERIFIED');
 return {updatedSha256:originalSha};
}
function finalizePrivateOwnerPilotLauncherBackup(files,{
 currentSha256,previousSha256,candidateSha256
}={}){
 if(!SHA.test(currentSha256??'')||!SHA.test(previousSha256??'')
   ||fs.existsSync(files.stage)
   ||digest(safeFile(files.script,{min:1200,max:65536}))!==currentSha256)
   fail('RC012_PILOT_FINALIZATION_SOURCE_DRIFT');
 const backup=fs.existsSync(files.backup);
 const superseded=fs.existsSync(files.superseded);
 if(backup&&superseded)
   fail('RC012_PILOT_FINALIZATION_COLLISION');
 if(currentSha256!==previousSha256){
   if(!SHA.test(candidateSha256??'')||currentSha256!==candidateSha256
     ||!backup||superseded
     ||digest(safeFile(files.backup,{min:1200,max:65536}))
       !==previousSha256)
     fail('RC012_PILOT_FINALIZATION_BACKUP_DRIFT');
   fs.unlinkSync(files.backup);
 }else{
   if(backup)fail('RC012_PILOT_FINALIZATION_BACKUP_DRIFT');
   if(superseded){
     if(!SHA.test(candidateSha256??'')
       ||digest(safeFile(files.superseded,{min:1200,max:65536}))
         !==candidateSha256)
       fail('RC012_PILOT_FINALIZATION_BACKUP_DRIFT');
     fs.unlinkSync(files.superseded);
   }
 }
 if(fs.existsSync(files.stage)||fs.existsSync(files.backup)
   ||fs.existsSync(files.superseded)
   ||digest(safeFile(files.script,{min:1200,max:65536}))
     !==currentSha256)
   fail('RC012_PILOT_FINALIZATION_READBACK_FAILED');
 return {backupFinalized:true};
}
export async function prepareNativeWindowsProductionPilotTransition({
 installedVersion,runPowerShell
}={}){
 if(typeof runPowerShell!=='function')
   fail('RC012_PILOT_NATIVE_EXECUTOR_REQUIRED');
 const pilot=inspectWindowsProductionPilotUpgradeCandidate({
  expectedInstalledVersion:installedVersion
 });
 if(pilot.scope==='ABSENT')return null;
 if(typeof pilot.wasRunning!=='boolean')
   fail('RC012_PILOT_NATIVE_TASK_STATE_UNVERIFIED');
 const files=ownerFiles();
 if(pilot.wasRunning===false){
   const inactive=inspectTask(files,runPowerShell);
   if(inactive.state!=='Ready'||inactive.taskBound!==true
     ||inactive.privateOwnerVerified!==true)
     fail('RC012_PILOT_NATIVE_INACTIVE_TASK_UNVERIFIED');
 }
 if([files.stage,files.backup,files.superseded]
   .some(file=>fs.existsSync(file)))
   fail('RC012_PILOT_NATIVE_UNRESOLVED_RECOVERY_PRESENT');
 const originalBytes=safeFile(files.script,{min:1200,max:65536});
 return createWindowsProductionPilotTransaction({pilot,originalBytes,
  operations:{
   readInstalled:async()=>installed(files),
   readTask:async()=>inspectTask(files,runPowerShell),
   readLauncherSha256:async()=>digest(safeFile(files.script,{min:1200,max:65536})),
   stopTask:async proof=>stopOwnedTask(files,runPowerShell,proof),
   startTask:async()=>{
    if(parsePS(runPowerShell,nativeTaskScript(files,'start'),45000)
      !=='RC012_PILOT_STARTED')
      fail('RC012_PILOT_NATIVE_START_UNVERIFIED');
    return {taskStarted:true};
   },
   replaceLauncher:async ({expectedSha256,updatedBytes,updatedSha256})=>{
    const receipt=privateScriptCAS(files,runPowerShell,
      expectedSha256,updatedBytes);
    if(receipt.updatedSha256!==updatedSha256)
      fail('RC012_PILOT_NATIVE_SCRIPT_CAS_MISMATCH');
    return receipt;
   },
   restoreLauncher:async ({expectedSha256,originalBytes:original})=>
     privateScriptRestore(files,runPowerShell,expectedSha256,original),
   finalizeLauncherBackup:async params=>
     finalizePrivateOwnerPilotLauncherBackup(files,params),
   verifyProtectedIngress:async target=>{
    const deadline=performance.now()+90000;
    let proof;
    for(;;){
     try{
      proof=inspectTask(files,runPowerShell);
      if(proof?.state==='Running')break;
      if(proof?.state!=='Starting')
        fail('RC012_PILOT_NATIVE_STARTUP_STATE_DRIFT');
     }catch(error){
      // Partial trusted startup is returned as Starting only after exact
      // owner/PID/parent/argv validation. Foreign processes still deny.
      throw error;
     }
     if(performance.now()>=deadline)
       fail('RC012_PILOT_NATIVE_PROCESS_START_TIMEOUT');
     await new Promise(resolve=>setTimeout(resolve,400));
    }
    const exact=installed(files);
    if(exact.version!==target.version||exact.head!==target.head
      ||exact.exeSha!==target.exeSha)
      fail('RC012_PILOT_NATIVE_INSTALLED_DRIFT');
    const ingress=await inspectConnectionIngress({
      profile:'chatgpt-remote-commander',protectedPort:53198
    });
    return {privateMtlsVerified:ingress.readOnlyPrivateStatusVerified===true
       &&ingress.authenticatedOwnerPair===true
       &&ingress.localPinnedTlsServerVerified===true,
      ownerPidVerified:Number.isSafeInteger(proof.pid),
      installedHead:exact.head,installedVersion:exact.version,
      mainChatCutover:false,workerGrantIssued:false};
   }
  }
 });
}


/** Dedicated live read-only process inspection. No Task transition or file
 * write; tests and admission may prove the exact owner/PID/parent tuple. */
export function inspectNativeWindowsProductionPilotProcess({
 runPowerShell,expectedInstalledVersion,allowInactive=false
}={}){
 if(typeof runPowerShell!=='function')
   fail('RC012_PILOT_NATIVE_PS_RUNNER_REQUIRED');
 if(typeof expectedInstalledVersion!=='string'||!VERSION.test(expectedInstalledVersion))
   fail('RC012_PILOT_NATIVE_EXPECTED_VERSION_REQUIRED');
 if(typeof allowInactive!=='boolean')
   fail('RC012_PILOT_NATIVE_INACTIVE_MODE_INVALID');
 const pilot=inspectWindowsProductionPilotUpgradeCandidate({
   expectedInstalledVersion
 });
 if(pilot.scope==='ABSENT')
   return Object.freeze({scope:'ABSENT',changesApplied:false});
 const files=ownerFiles();
 const active=inspectTask(files,runPowerShell);
 const onDisk=installed(files);
 if(onDisk.version!==pilot.installedVersion
   ||onDisk.head!==pilot.sourceHead
   ||onDisk.exeSha!==pilot.installedExecutableSha256)
   fail('RC012_PILOT_NATIVE_RUNTIME_SOURCE_DRIFT');
 // The Task read proof returns Ready only with ZERO owner Pilot listeners.
 // Preserve inactive state during package-only upgrade instead of forcing
 // a broken old owner Pilot to start before upgrading its source.
 if(allowInactive&&pilot.wasRunning===false&&active.state==='Ready'
   &&active.taskBound===true&&active.privateOwnerVerified===true)
   return Object.freeze({schema:'rc012-owner-production-process-evidence-v1',
     scope:'OWNER_PINNED_INACTIVE_OPERATIONS_PILOT_READ_ONLY',
     inactiveTaskVerified:true,portsClosed:true,ownerProcessVerified:false,
     taskBound:true,sourceHead:onDisk.head,version:onDisk.version,
     changesApplied:false,workerGrantIssued:false,mainChatCutover:false});
 if(active.state!=='Running'||pilot.wasRunning!==true)
   fail('RC012_PILOT_NATIVE_RUNTIME_SOURCE_DRIFT');
 return Object.freeze({
   schema:'rc012-owner-production-process-evidence-v1',
   scope:'OWNER_PINNED_OPERATIONS_PILOT_READ_ONLY',
   ownerProcessVerified:true,taskBound:active.taskBound,
   sourceHead:onDisk.head,version:onDisk.version,
   pid:active.pid,startedAtMs:active.startedAtMs,
   parentPid:active.parentPid,changesApplied:false,
   workerGrantIssued:false,mainChatCutover:false
 });
}


/** Installed source claim observed immediately after the native package
 * effect, never inferred from candidate file name or caller environment. */
export function readNativeWindowsInstalledProductionPilotTarget(){
 return installed(ownerFiles());
}


/** Read-only render of the precise native OS action bodies for native parser
 * qualification. Never executes a Task or uses the host's process ID. */
export function renderWindowsProductionPilotTaskQualificationScripts(){
 const files=ownerFiles();
 return Object.freeze({
  read:nativeTaskScript(files,'read').concat(processLines(files)).join('\n'),
  start:nativeTaskScript(files,'start').join('\n'),
  stop:buildStopTaskScript(files,{state:'Running',
    pid:23456,startedAtMs:1234567890123}).join('\n')
 });
}
