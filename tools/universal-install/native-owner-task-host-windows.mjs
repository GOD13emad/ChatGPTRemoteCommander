// RC012 fixed GUI Task host identity. This module only verifies and plans;
// no Task registration, process launch, privilege, owner or Worker grant.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readPinnedConfigInputSync} from '../../src/pinned-file-read-sync.mjs';
import {proposedOwnerProfile} from './native-owner-canary-profile-windows.mjs';

export const OWNER_TASK_HOST_FILE='tools/native-owner-task-host-windows.exe';
export const OWNER_TASK_HOST_SOURCE='tools/native-owner-task-host-windows.cpp';
export const OWNER_TASK_HOST_SHA256='b7dcfdf1cf787232035480469354371cc064aa8c224eee92aea0d6444b602526';
export const OWNER_TASK_HOST_SOURCE_SHA256='60d3ec106bec7e358ca362be38439b12f74c800d928ff57cae79f9d92a9dc0b0';
const fail=()=>{throw Object.assign(Error('RC012_OWNER_TASK_HOST_UNTRUSTED'),{code:'RC012_OWNER_TASK_HOST_UNTRUSTED'});};
const digest=b=>createHash('sha256').update(b).digest('hex');
const validCore=core=>typeof core==='string'&&/^[A-Za-z]:\\/.test(core)
  &&path.win32.normalize(core)===core&&!/["'\u0000-\u001f]/.test(core)
  &&path.win32.basename(core)==='core';

export function windowsOwnerTaskHostAction({core,mode,profile='chatgpt-remote-commander'}={}){
  if(!validCore(core)||!['canary','pilot'].includes(mode))fail();
  if(mode==='pilot'&&profile!=='chatgpt-remote-commander')fail();
  const id=proposedOwnerProfile(profile);
  return Object.freeze({execute:path.win32.join(core,...OWNER_TASK_HOST_FILE.split('/')),
    arguments:mode==='pilot'?'--pilot':'--canary'+
      (id==='chatgpt-remote-commander'?'':' '+id),workingDirectory:core});
}

export function verifyOwnerTaskHostBytes({manifest,binary,source}={}){
  if(manifest?.schema!==2||!/^[a-f0-9]{40}$/.test(manifest.head??'')
    ||!Number.isSafeInteger(manifest.count)||manifest.count<100
    ||manifest.files?.[OWNER_TASK_HOST_FILE]!==OWNER_TASK_HOST_SHA256
    ||manifest.files?.[OWNER_TASK_HOST_SOURCE]!==OWNER_TASK_HOST_SOURCE_SHA256
    ||!Buffer.isBuffer(binary)||binary.length!==150016
    ||!Buffer.isBuffer(source)||digest(binary)!==OWNER_TASK_HOST_SHA256
    ||digest(source)!==OWNER_TASK_HOST_SOURCE_SHA256
    ||binary.readUInt16LE(0)!==0x5a4d)fail();
  const pe=binary.readUInt32LE(0x3c);
  if(pe<64||pe+94>binary.length||binary.readUInt32LE(pe)!==0x4550
    ||binary.readUInt16LE(pe+4)!==0x8664
    ||binary.readUInt16LE(pe+24)!==0x20b
    ||binary.readUInt16LE(pe+24+68)!==2)fail();
  return Object.freeze({sourceHead:manifest.head,sha256:OWNER_TASK_HOST_SHA256,
    guiSubsystem:true,machine:'x64',verified:true});
}

/** Observe the exact installed generation, not a feature flag or file name.
 * A missing pin AND missing host/source can identify a legacy package only
 * when the caller explicitly permits a historical baseline. A broken or
 * partially installed new host is NEVER interpreted as the old generation. */
export function inspectInstalledOwnerTaskHost(core,{allowLegacy=false}={}){
  if(process.platform!=='win32'||!validCore(core))fail();
  const read=file=>readPinnedConfigInputSync(file,'RC012_OWNER_TASK_HOST_UNTRUSTED');
  const locate=relative=>path.win32.join(core,...relative.split('/'));
  try{
    const manifest=JSON.parse(read(locate('source-manifest.json')).toString('utf8'));
    if(manifest?.schema!==2||!/^[a-f0-9]{40}$/.test(manifest.head??'')
      ||!Number.isSafeInteger(manifest.count)||manifest.count<100
      ||!manifest.files||typeof manifest.files!=='object')fail();
    const has=(file)=>{
      try{fs.lstatSync(locate(file));return true;}
      catch(error){if(error.code==='ENOENT')return false;throw error;}
    };
    const pinned=[OWNER_TASK_HOST_FILE,OWNER_TASK_HOST_SOURCE].map(x=>Object.hasOwn(manifest.files,x));
    if(pinned.every(x=>!x)&&!has(OWNER_TASK_HOST_FILE)&&!has(OWNER_TASK_HOST_SOURCE)){
      if(!allowLegacy)fail();
      return Object.freeze({mode:'legacy',sourceHead:manifest.head,verified:false});
    }
    const proof=verifyOwnerTaskHostBytes({manifest,
      binary:read(locate(OWNER_TASK_HOST_FILE)),source:read(locate(OWNER_TASK_HOST_SOURCE))});
    return Object.freeze({mode:'windowless',...proof});
  }catch{fail();}
}

// Reversible Action-only plan for Canary and Pilot. No start, stop, grant,
// or package authorization. Caller owns the existing native transaction lock.
export function windowsOwnerTaskActionBinding({home,mode,profile='chatgpt-remote-commander'}={}){
  if(typeof home!=='string'||!/^[A-Za-z]:\\/.test(home)
    ||path.win32.normalize(home)!==home||/["'\u0000-\u001f]/.test(home))fail();
  const core=path.win32.join(home,'AppData','Local','Programs',
    'remote-commander-unified','resources','core');
  const windowless=windowsOwnerTaskHostAction({core,mode,profile});
  const isPilot=mode==='pilot';
  const launcher=isPilot
    ?path.win32.join(home,'AppData','Roaming','ChatGPTRemoteCommander',
      'private-pair','default','production-launch','owner-production-launch.ps1')
    :path.win32.join(core,'tools','universal-install','native-owner-service-launcher-windows.ps1');
  const suffix=isPilot?'':' -Mode Canary'+
    (profile==='chatgpt-remote-commander'?'':' -TunnelProfile '+profile);
  const legacy=Object.freeze({
    execute:isPilot?'C:\\Program Files\\PowerShell\\7\\pwsh.exe'
      :'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    arguments:'-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -File "'+launcher+'"'+suffix,
    workingDirectory:core
  });
  const taskName=isPilot?'ChatGPTRemoteCommander-Unified-Production-Pilot-v012'
    :'ChatGPTRemoteCommander-Unified-NativeOwner-v012'+
      (profile==='chatgpt-remote-commander'?'':'-'+profile);
  return Object.freeze({taskName,mode,profile,core,legacy,windowless});
}
const ACTION_RECEIPT_SCHEMA='rc012-owner-task-action-preimage-v1';
const migrationFail=()=>{throw Object.assign(Error('RC012_OWNER_TASK_ACTION_TRANSITION_UNVERIFIED'),
  {code:'RC012_OWNER_TASK_ACTION_TRANSITION_UNVERIFIED'});};
const isDigest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
function checkedActionReceipt(value,binding){
  const keys=['schema','taskName','generation','state','xmlSha256','nonActionSha256',
    'securitySha256','lastRunTime'];
  if(!value||Object.getPrototypeOf(value)!==Object.prototype
    ||Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k))
    ||value.schema!==ACTION_RECEIPT_SCHEMA||value.taskName!==binding.taskName
    ||!['legacy','windowless'].includes(value.generation)
    ||!['Ready','Disabled','Running'].includes(value.state)
    ||(binding.mode==='pilot'&&!['Ready','Running'].includes(value.state))
    ||!['xmlSha256','nonActionSha256','securitySha256'].every(k=>isDigest(value[k]))
    ||typeof value.lastRunTime!=='string'||value.lastRunTime.length>64
    ||!value.lastRunTime.length||/[\u0000-\u001f]/.test(value.lastRunTime))migrationFail();
  return Object.freeze({...value});
}

const TASK_ACTION_PS=String.raw`$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
function Deny {throw 'RC012_OWNER_TASK_ACTION_TRANSITION_UNVERIFIED'}
function Sha([string]$text){
 $h=[Security.Cryptography.SHA256]::Create()
 try{return ([BitConverter]::ToString($h.ComputeHash([Text.Encoding]::UTF8.GetBytes($text)))).Replace('-','').ToLowerInvariant()}
 finally{$h.Dispose()}
}
function Same-Owner([string]$user){
 try{
  if($user -ceq $owner.User.Value){return $true}
  if([string]::IsNullOrWhiteSpace($user)){return $false}
  return ([Security.Principal.NTAccount]::new($user)).Translate([Security.Principal.SecurityIdentifier]).Value -ceq $owner.User.Value
 }catch{return $false}
}
function Same-Action($a,$want){
 return $a.Type -eq 0 -and [string]$a.Path -ieq [string]$want.execute -and
   [string]$a.Arguments -ceq [string]$want.arguments -and
   [string]$a.WorkingDirectory -ieq [string]$want.workingDirectory
}
$owner=[Security.Principal.WindowsIdentity]::GetCurrent()
if($owner.IsSystem -or $owner.IsAnonymous -or !$owner.User){Deny}
$core=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Programs\remote-commander-unified\resources\core'
if($core -ine $p.binding.core){Deny}
if($p.binding.mode -ceq 'pilot'){
 $wantName='ChatGPTRemoteCommander-Unified-Production-Pilot-v012'
 $private=Join-Path ([Environment]::GetFolderPath('ApplicationData')) 'ChatGPTRemoteCommander\private-pair\default\production-launch\owner-production-launch.ps1'
 if($p.binding.legacy.arguments -cne ('-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -File "'+$private+'"')){Deny}
}else{
 if($p.binding.mode -cne 'canary'){Deny}
 $wantName='ChatGPTRemoteCommander-Unified-NativeOwner-v012'
 if($p.binding.profile -cne 'chatgpt-remote-commander'){$wantName+='-'+$p.binding.profile}
}
if($p.binding.taskName -cne $wantName){Deny}
$service=New-Object -ComObject 'Schedule.Service'
$service.Connect()
$folder=$service.GetFolder('\')
function Read-Task {
 $task=$folder.GetTask($wantName)
 $d=$task.Definition
 if($task.Path -cne ('\'+$wantName) -or $d.Principal.LogonType -ne 3 -or
    $d.Principal.RunLevel -ne 0 -or !(Same-Owner ([string]$d.Principal.UserId)) -or
    $d.Settings.MultipleInstances -ne 2 -or $d.Settings.ExecutionTimeLimit -cne 'PT0S' -or
    $d.Actions.Count -ne 1){Deny}
 # TASK_STATE_RUNNING=4 is an observed state, never a task Action-update precondition.
 $state=if($task.State -eq 3 -and $task.Enabled){'Ready'}
   elseif($task.State -eq 4 -and $task.Enabled){'Running'}
   elseif($task.State -eq 1 -and !$task.Enabled -and !$d.Settings.AllowDemandStart -and $p.binding.mode -ceq 'canary'){'Disabled'}
   else{Deny}
 $xml=[xml]$task.Xml
 $triggers=@($xml.Task.SelectNodes('*[local-name()="Triggers"]/*'))
 if($p.binding.mode -ceq 'canary' -and $triggers.Count -ne 1){Deny}
 if($triggers.Count -gt 1){Deny}
 foreach($trigger in $triggers){
  if($trigger.LocalName -cne 'LogonTrigger'){Deny}
  $who=$trigger.SelectSingleNode('*[local-name()="UserId"]')
  if(!$who -or !(Same-Owner ([string]$who.InnerText))){Deny}
 }
 $a=$d.Actions.Item(1)
 $generation=if(Same-Action $a $p.binding.legacy){'legacy'}
   elseif(Same-Action $a $p.binding.windowless){'windowless'}
   else{Deny}
 $shape=(@($xml.Task.ChildNodes|Where-Object {$_.LocalName -ne 'Actions'}|ForEach-Object {$_.OuterXml}) -join '|')
 $security=[string]$task.GetSecurityDescriptor(7)
 if(!$security){Deny}
 $receipt=[ordered]@{
  schema='rc012-owner-task-action-preimage-v1'
  taskName=$wantName
  generation=$generation
  state=$state
  xmlSha256=(Sha ([string]$task.Xml))
  nonActionSha256=(Sha $shape)
  securitySha256=(Sha $security)
  lastRunTime=([datetime]$task.LastRunTime).ToString('o')
 }
 return [pscustomobject]@{task=$task;definition=$d;receipt=$receipt}
}
$before=Read-Task
if($p.operation -ceq 'inspect'){
 $before.receipt|ConvertTo-Json -Compress
 exit 0
}
if($p.operation -cne 'change' -or $before.receipt.state -ceq 'Running' -or
    $p.target -notin @('legacy','windowless') -or
  $p.target -ceq $before.receipt.generation){Deny}
foreach($key in @('schema','taskName','generation','state','xmlSha256','nonActionSha256','securitySha256','lastRunTime')){
 if([string]$before.receipt[$key] -cne [string]$p.expected.$key){Deny}
}
$desired=$p.binding.($p.target)
# Re-read immediately before the effect. The native installer lock serializes
# cooperating writers; Task Scheduler offers no atomic digest-CAS for foreign
# same-owner writers. An uncertain outcome must be reconciled, never retried.
$check=Read-Task
if($check.receipt.xmlSha256 -cne $before.receipt.xmlSha256 -or
   $check.receipt.securitySha256 -cne $before.receipt.securitySha256 -or
   $check.receipt.state -cne $before.receipt.state -or
   $check.receipt.lastRunTime -cne $before.receipt.lastRunTime){Deny}
$def=$check.definition
$action=$def.Actions.Item(1)
$action.Path=[string]$desired.execute
$action.Arguments=[string]$desired.arguments
# WorkingDirectory is identical across generations, deliberately not changed.
# TASK_UPDATE | TASK_DONT_ADD_PRINCIPAL_ACE | TASK_IGNORE_REGISTRATION_TRIGGERS.
[void]$folder.RegisterTaskDefinition($wantName,$def,0x34,$def.Principal.UserId,$null,3,$null)
$after=Read-Task
if($after.receipt.generation -cne $p.target -or
   $after.receipt.state -cne $before.receipt.state -or
   $after.receipt.nonActionSha256 -cne $before.receipt.nonActionSha256 -or
   $after.receipt.securitySha256 -cne $before.receipt.securitySha256 -or
   $after.receipt.lastRunTime -cne $before.receipt.lastRunTime){Deny}
$after.receipt|ConvertTo-Json -Compress`;
// No implicit live authorization: caller verifies exact package, quiescence,
// native consent, and durable preimage under the existing install journal.
export function createWindowsOwnerTaskActionMigration({home,mode,profile,runPowerShell}={}){
  const binding=windowsOwnerTaskActionBinding({home,mode,profile});
  if(typeof runPowerShell!=='function')migrationFail();
  function invoke(payload){
    const data=Buffer.from(JSON.stringify({binding,...payload}),'utf8').toString('base64');
    const script="$p=ConvertFrom-Json -InputObject ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('"+
      data+"')))\n"+TASK_ACTION_PS;
    let result;
    try{result=JSON.parse(runPowerShell(script,25000));}
    catch{migrationFail();}
    return checkedActionReceipt(result,binding);
  }
  return Object.freeze({
    binding,
    inspect:()=>invoke({operation:'inspect'}),
    change({expected,target}={}){
      const pre=checkedActionReceipt(expected,binding);
      if(pre.state==='Running')migrationFail();
      if(!['legacy','windowless'].includes(target)||target===pre.generation)migrationFail();
      const receipt=invoke({operation:'change',expected:pre,target});
      if(receipt.generation!==target||receipt.state!==pre.state
        ||receipt.nonActionSha256!==pre.nonActionSha256
        ||receipt.securitySha256!==pre.securitySha256
        ||receipt.lastRunTime!==pre.lastRunTime)migrationFail();
      return receipt;
    }
  });
}


// Shared generation-specific owner-process ancestry proof. The immediate
// PowerShell child keeps the exact historical script argv. A windowless
// generation must additionally have the exact package-owned GUI host as
// its parent. PID reuse, another account/session or extra argv fail closed.
export function windowsOwnerTaskParentProofLines({home,mode,profile,generation}={}){
  if(!['legacy','windowless'].includes(generation))fail();
  const b=windowsOwnerTaskActionBinding({home,mode,profile});
  const parentError=mode==='pilot'?'RC012_PILOT_PROCESS_PARENT_DRIFT':'TASK_PARENT_MISMATCH';
  const q=s=>"'"+s.replaceAll("'","''")+"'";
  return [
    "$rcParentExe="+q(b.legacy.execute),
    "$rcParentArgs="+q(b.legacy.arguments),
    "$rcHostExe="+q(b.windowless.execute),
    "$rcHostArgs="+q(b.windowless.arguments),
    "$rcGeneration="+q(generation),
    "function RcExactArgv($process,[string]$exe,[string]$expectedArguments){",
    " if($null -eq $process -or [string]$process.ExecutablePath -ine $exe){return $false}",
    " $cmd=([string]$process.CommandLine).Trim()",
    " $quoted='\"'+$exe+'\" '",
    " if($cmd.StartsWith($quoted,[StringComparison]::OrdinalIgnoreCase)){return $cmd.Substring($quoted.Length) -ceq $expectedArguments}",
    " $bare=$exe+' '",
    " return ($exe -notmatch '\\s' -and $cmd.StartsWith($bare,[StringComparison]::OrdinalIgnoreCase) -and $cmd.Substring($bare.Length) -ceq $expectedArguments)",
    "}",
    "if($null -eq $parent -or !(RcExactArgv $parent $rcParentExe $rcParentArgs) -or $parent.CreationDate -gt $proc.CreationDate -or $parent.SessionId -ne $proc.SessionId){throw '"+parentError+"'}",
    "$rcParentOwner=Invoke-CimMethod -InputObject $parent -MethodName GetOwnerSid -ErrorAction Stop",
    "if($rcParentOwner.ReturnValue -ne 0 -or $rcParentOwner.Sid -cne $expectedOwnerSid){throw '"+parentError+"'}",
    "if($rcGeneration -ceq 'windowless'){",
    " $rcHost=Get-CimInstance Win32_Process -Filter ('ProcessId='+[int]$parent.ParentProcessId) -ErrorAction Stop",
    " if($null -eq $rcHost -or !(RcExactArgv $rcHost $rcHostExe $rcHostArgs) -or $rcHost.CreationDate -gt $parent.CreationDate -or $rcHost.SessionId -ne $parent.SessionId){throw '"+parentError+"'}",
    " $rcHostOwner=Invoke-CimMethod -InputObject $rcHost -MethodName GetOwnerSid -ErrorAction Stop",
    " if($rcHostOwner.ReturnValue -ne 0 -or $rcHostOwner.Sid -cne $expectedOwnerSid){throw '"+parentError+"'}",
    "}"
  ];
}


// The existing package transaction owns this state; no second lock, Task
// start/stop, or package/owner authorization is introduced here. Every
// potential Action effect has a durable preimage in the caller's journal.
export function createOwnerTaskActionTransaction({migration,record}={}){
  if(!migration||typeof migration.inspect!=='function'
    ||typeof migration.change!=='function'||typeof record!=='function'
    ||!migration.binding)migrationFail();
  const binding=migration.binding;
  let original=null,last=null,pending=null;
  const recoveryDeny=()=>{throw Object.assign(Error('RC012_OWNER_TASKS_RECOVERY_UNVERIFIED'),
    {code:'RC012_OWNER_TASKS_RECOVERY_UNVERIFIED'});};
  const versionOK=v=>typeof v==='string'&&/^\d+\.\d+\.\d+(?:-dev\.[1-9]\d*)?$/.test(v);
  const sameShape=(a,b)=>a.state===b.state
    &&a.nonActionSha256===b.nonActionSha256&&a.securitySha256===b.securitySha256;
  const sameDefinition=(a,b)=>sameShape(a,b)&&a.generation===b.generation
    &&a.xmlSha256===b.xmlSha256;
  const sameAttempt=(a,b)=>sameDefinition(a,b)&&a.lastRunTime===b.lastRunTime;
  const sameImmutableDefinition=(a,b)=>a.generation===b.generation
    &&a.xmlSha256===b.xmlSha256
    &&a.nonActionSha256===b.nonActionSha256
    &&a.securitySha256===b.securitySha256;
  const read=()=>checkedActionReceipt(migration.inspect(),binding);
  async function durable(stage,receipt,version,target){
    try{await record({stage,receipt,version,...(target===undefined?{}:{target})});}
    catch{recoveryDeny();}
  }
  function checkRestored(receipt){
    if(receipt.generation===original.generation&&!sameDefinition(receipt,original))
      recoveryDeny();
  }
  return Object.freeze({
    async capture({generation,version}={}){
      if(original||!['legacy','windowless'].includes(generation)||!versionOK(version))
        migrationFail();
      const before=read();
      if(before.generation!==generation)migrationFail();
      await durable('OWNER_TASK_ACTION_PREIMAGE',before,version);
      original=last=before;
      return before;
    },
    async align({generation,version,deferRunning=false}={}){
      if(!original||!['legacy','windowless'].includes(generation)||!versionOK(version)
        ||typeof deferRunning!=='boolean')migrationFail();
      let observed;
      try{observed=read();}
      catch(error){
        // The existing owner/PID/ingress transition independently proves and
        // stops running Tasks. This is NOT a successful Action observation.
        // An unresolved Action outcome may never be deferred as "running".
        if(deferRunning&&!pending)return {deferred:true};
        if(pending)recoveryDeny();
        throw error;
      }
      // Windows Task Scheduler legitimately transitions RUNNING -> READY
      // after the owner Task is stopped. This is a read-only alignment:
      // only the unchanged Action/XML/ACL may be recognized; no Action
      // mutation, owner approval, PID trust or unknown outcome is skipped.
      if(deferRunning&&!pending&&original.state==='Running'
        &&last.state==='Running'&&observed.state==='Ready'
        &&observed.generation===generation
        &&sameImmutableDefinition(observed,original)
        &&sameImmutableDefinition(observed,last)){
        last=observed;return {receipt:observed,changed:false};
      }
      if(!sameShape(observed,original))recoveryDeny();
      checkRestored(observed);
      if(pending){
        // Reconcile exactly ONCE before another mutation. A stopped Task
        // cannot have run in the middle of a valid Action-only change.
        if(!sameAttempt(observed,pending.before)
          &&(observed.generation!==pending.target
            ||!sameShape(observed,pending.before)
            ||observed.lastRunTime!==pending.before.lastRunTime))recoveryDeny();
        await durable('OWNER_TASK_ACTION_RECONCILED',observed,version);
        last=observed;pending=null;
      }else if(!sameDefinition(observed,last))recoveryDeny();
      if(observed.generation===generation){last=observed;return {receipt:observed,changed:false};}
      await durable('OWNER_TASK_ACTION_CHANGE_INTENT',observed,version,generation);
      pending={before:observed,target:generation};
      // An exception is an uncertain outcome. Preserve pending for the
      // existing exact previous-package rollback; never blindly repeat.
      const after=checkedActionReceipt(migration.change({expected:observed,target:generation}),binding);
      if(after.generation!==generation||!sameShape(after,observed)
        ||after.lastRunTime!==observed.lastRunTime)recoveryDeny();
      checkRestored(after);
      await durable('OWNER_TASK_ACTION_CHANGE_VERIFIED',after,version);
      last=after;pending=null;
      return {receipt:after,changed:true};
    }
  });
}
