import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
 OWNER_TASK_HOST_FILE,OWNER_TASK_HOST_SOURCE,OWNER_TASK_HOST_SHA256,
 OWNER_TASK_HOST_SOURCE_SHA256,windowsOwnerTaskHostAction,verifyOwnerTaskHostBytes
} from '../tools/universal-install/native-owner-task-host-windows.mjs';
import {
 windowsOwnerCanaryTaskDefinition,createNativeWindowsOwnerService,WINDOWS_TASK_SNAPSHOT_SCHEMA
} from '../tools/universal-install/native-production-windows.mjs';

const root=path.resolve(import.meta.dirname,'..');
const binary=fs.readFileSync(path.join(root,OWNER_TASK_HOST_FILE));
const source=fs.readFileSync(path.join(root,OWNER_TASK_HOST_SOURCE));
const manifest=()=>({schema:2,head:'a'.repeat(40),count:400,
 files:{[OWNER_TASK_HOST_FILE]:OWNER_TASK_HOST_SHA256,
        [OWNER_TASK_HOST_SOURCE]:OWNER_TASK_HOST_SOURCE_SHA256}});
const options={platform:'win32',home:'C:\\Users\\Owner',
 powershell:'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'};
const legacy=windowsOwnerCanaryTaskDefinition(options);
const fresh=windowsOwnerCanaryTaskDefinition({...options,launchMode:'windowless'});
const snap=d=>({schema:WINDOWS_TASK_SNAPSHOT_SCHEMA,exists:true,
 taskName:d.taskName,taskPath:'\\',state:'Ready',principalSidMatches:true,
 logonType:'Interactive',runLevel:'Limited',actionCount:1,
 execute:d.execute,arguments:d.arguments,workingDirectory:d.workingDirectory,
 triggerCount:1,logonTriggerOwnerMatches:true,enabled:true,
 allowDemandStart:true,multipleInstances:'IgnoreNew'});
const observe=(d,mode)=>createNativeWindowsOwnerService({...options,
 queryTask:()=>snap(d),fixtureLaunchMode:mode});

test('both fixed modes derive from one exact app-owned host path',()=>{
 const a=windowsOwnerTaskHostAction({core:fresh.workingDirectory,mode:'canary'});
 const b=windowsOwnerTaskHostAction({core:fresh.workingDirectory,mode:'pilot'});
 assert.equal(a.execute,fresh.execute);
 assert.equal(a.arguments,'--canary');
 assert.equal(b.execute,a.execute);
 assert.equal(b.arguments,'--pilot');
 assert.equal(windowsOwnerTaskHostAction({core:fresh.workingDirectory,mode:'canary',profile:'Emad'}).arguments,'--canary Emad');
 for(const opts of [{mode:'shell'},{mode:'pilot',profile:'MMZ'},
  {mode:'canary',profile:'../Emad'},{core:'C:\\Users\\Owner\\..\\core',mode:'canary'}]){
   assert.throws(()=>windowsOwnerTaskHostAction({core:fresh.workingDirectory,...opts}));
 }
});
test('binary and source must match exact qualified hashes and manifest',()=>{
 assert.equal(verifyOwnerTaskHostBytes({manifest:manifest(),binary,source}).guiSubsystem,true);
 const changed=Buffer.from(binary);changed[changed.length-1]^=1;
 const m=manifest();delete m.files[OWNER_TASK_HOST_SOURCE];
 for(const input of [{binary:changed},{source:Buffer.from('different')},
  {manifest:m},{manifest:{...manifest(),schema:1}},
  {manifest:{...manifest(),head:'z'.repeat(40)}}])
   assert.throws(()=>verifyOwnerTaskHostBytes({manifest:manifest(),binary,source,...input}),
     {code:'RC012_OWNER_TASK_HOST_UNTRUSTED'});
});
test('fresh Task plan uses native GUI host; legacy action cannot qualify as new generation',()=>{
 assert.equal(observe(fresh,'windowless').read().scope,'REGISTERED_READ_ONLY_CANARY');
 assert.equal(observe(legacy,'legacy').read().scope,'REGISTERED_READ_ONLY_CANARY');
 for(const [d,mode] of [[legacy,'windowless'],[fresh,'legacy'],
   [{...fresh,arguments:'--pilot'},'windowless'],
   [{...fresh,execute:'C:\\Other\\native-owner-task-host-windows.exe'},'windowless']])
   assert.throws(()=>observe(d,mode).read(),{code:'RC012_WINDOWS_OWNER_TASK_IDENTITY_NOT_QUALIFIED'});
 assert.deepEqual(observe(legacy,'legacy').planCanaryRegistration(),fresh);
 assert.equal(fresh.taskRegistrationAuthorized,false);
});
test('packaging and disabled native registration bind the tested host',()=>{
 const contract=JSON.parse(fs.readFileSync(path.join(root,'installer/universal-install-contract.json'),'utf8'));
 for(const f of [OWNER_TASK_HOST_FILE,OWNER_TASK_HOST_SOURCE,'tools/universal-install/native-owner-task-host-windows.mjs']){
  assert.ok(contract.requiredSourceFiles.includes(f));
  assert.ok(contract.requiredEmbeddedCoreFiles.includes(f));
 }
 const ps=fs.readFileSync(path.join(root,'tools/universal-install/native-owner-service-register-windows.ps1'),'utf8');
 assert.ok(ps.includes(OWNER_TASK_HOST_SHA256));
 assert.ok(ps.includes(OWNER_TASK_HOST_SOURCE_SHA256));
 assert.match(ps,/New-ScheduledTaskAction -Execute \$taskHost -Argument \$actionArgs/);
 assert.match(ps,/New-ScheduledTaskSettingsSet -Disable -DisallowDemandStart/);
 assert.doesNotMatch(ps,/\bStart-ScheduledTask\b/);
 assert.doesNotMatch(ps,/New-ScheduledTaskAction -Execute \$ps\b/);
});

import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {
 windowsOwnerTaskActionBinding,createWindowsOwnerTaskActionMigration
} from '../tools/universal-install/native-owner-task-host-windows.mjs';

test('migration plans preserve exact task identity and reject stale/foreign receipts',()=>{
 const home=options.home;
 const canary=windowsOwnerTaskActionBinding({home,mode:'canary'});
 const pilot=windowsOwnerTaskActionBinding({home,mode:'pilot'});
 assert.equal(canary.legacy.execute,legacy.execute);
 assert.equal(canary.legacy.arguments,legacy.arguments);
 assert.equal(canary.windowless.execute,fresh.execute);
 assert.equal(pilot.windowless.arguments,'--pilot');
 assert.equal(pilot.legacy.execute,'C:\\Program Files\\PowerShell\\7\\pwsh.exe');
 const pre={schema:'rc012-owner-task-action-preimage-v1',taskName:canary.taskName,
   generation:'legacy',state:'Ready',xmlSha256:'a'.repeat(64),
   nonActionSha256:'b'.repeat(64),securitySha256:'c'.repeat(64),lastRunTime:'2026-01-01T00:00:00'};
 let calls=0;
 const m=createWindowsOwnerTaskActionMigration({home,mode:'canary',runPowerShell:script=>{
   calls++;
   assert.match(script,/RegisterTaskDefinition\(\$wantName,\$def,0x34/);
   assert.doesNotMatch(script,/\b(?:Start|Stop|Unregister)-ScheduledTask\b/);
   return JSON.stringify({...pre,generation:'windowless',xmlSha256:'d'.repeat(64)});
 }});
 assert.throws(()=>m.change({expected:{...pre,taskName:pilot.taskName},target:'windowless'}));
 assert.throws(()=>m.change({expected:{...pre,state:'Running'},target:'windowless'}));
 assert.throws(()=>m.change({expected:pre,target:'legacy'}));
 assert.equal(calls,0);
 assert.equal(m.change({expected:pre,target:'windowless'}).generation,'windowless');
 assert.equal(calls,1);
});

test('native Action migration and exact rollback on an inert disposable owner task',{
 skip:process.platform!=='win32',timeout:90000
},()=>{
 const home=os.userInfo().homedir;
 const binding=windowsOwnerTaskActionBinding({home,mode:'canary'});
 const fixture='RC-Windowless-Migration-QA-'+randomUUID().replaceAll('-','');
 const shell='C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
 const run=(script,timeout=20000)=>{
   const p=spawnSync(shell,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',
     Buffer.from(script,'utf16le').toString('base64')],{
       windowsHide:true,encoding:'utf8',timeout,maxBuffer:16384
     });
   if(p.error||p.status!==0)throw Error('QA native process failed: '+(p.stderr||p.error?.message||p.status));
   return p.stdout.trim();
 };
 const data=Buffer.from(JSON.stringify({fixture,binding}),'utf8').toString('base64');
 const prefix="$p=ConvertFrom-Json -InputObject ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('"+data+"')))\n";
 let registered=false;
 try{
   assert.equal(run(prefix+[
     "$ErrorActionPreference='Stop'",
     "if(Get-ScheduledTask -TaskName $p.fixture -TaskPath '\\' -ErrorAction SilentlyContinue){throw 'QA_COLLISION'}",
     "$owner=[Security.Principal.WindowsIdentity]::GetCurrent()",
     "$a=New-ScheduledTaskAction -Execute $p.binding.legacy.execute -Argument $p.binding.legacy.arguments -WorkingDirectory $p.binding.core",
     "$principal=New-ScheduledTaskPrincipal -UserId $owner.Name -LogonType Interactive -RunLevel Limited",
     "$trigger=New-ScheduledTaskTrigger -AtLogOn -User $owner.Name",
     "$settings=New-ScheduledTaskSettingsSet -Disable -DisallowDemandStart -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero)",
     "Register-ScheduledTask -TaskName $p.fixture -TaskPath '\\' -Action $a -Principal $principal -Trigger $trigger -Settings $settings -Description 'Disposable RC migration QA'|Out-Null",
     "[Console]::Out.Write('QA_REGISTERED')"
   ].join('\n')),'QA_REGISTERED');
   registered=true;
   // Test-only routing substitution: the production API still accepts ONLY
   // fixed RC task identities. The same native body operates on a fresh,
   // disabled fixture; neither production task is touched or started.
   const migration=createWindowsOwnerTaskActionMigration({home,mode:'canary',
     runPowerShell:(script,timeout)=>{
       const match=script.match(/FromBase64String\('([A-Za-z0-9+/=]+)'\)/);
       assert.ok(match);
       const p=JSON.parse(Buffer.from(match[1],'base64').toString('utf8'));
       assert.equal(p.binding.taskName,binding.taskName);
       p.binding.taskName=fixture;
       if(p.expected)p.expected.taskName=fixture;
       const marker="$wantName='ChatGPTRemoteCommander-Unified-NativeOwner-v012'";
       assert.equal(script.split(marker).length,2);
       const routed=script.replace(match[1],Buffer.from(JSON.stringify(p)).toString('base64'))
         .replace(marker,"$wantName='"+fixture+"'");
       const actual=JSON.parse(run(routed,timeout));
       assert.equal(actual.taskName,fixture);
       return JSON.stringify({...actual,taskName:binding.taskName});
     }});
   const before=migration.inspect();
   assert.equal(before.state,'Disabled');
   assert.equal(before.generation,'legacy');
   assert.throws(()=>migration.change({expected:{...before,xmlSha256:'0'.repeat(64)},target:'windowless'}));
   assert.deepEqual(migration.inspect(),before);
   const after=migration.change({expected:before,target:'windowless'});
   assert.equal(after.generation,'windowless');
   assert.equal(after.nonActionSha256,before.nonActionSha256);
   assert.equal(after.securitySha256,before.securitySha256);
   assert.equal(after.lastRunTime,before.lastRunTime);
   assert.deepEqual(migration.change({expected:after,target:'legacy'}),before);
 }finally{
   if(registered)assert.equal(run(prefix+[
     "$ErrorActionPreference='Stop'",
     "$t=Get-ScheduledTask -TaskName $p.fixture -TaskPath '\\'",
     "if($t.State -ne 'Disabled'){throw 'QA_FIXTURE_STATE_CHANGED'}",
     "Unregister-ScheduledTask -TaskName $p.fixture -TaskPath '\\' -Confirm:$false",
     "if(Get-ScheduledTask -TaskName $p.fixture -TaskPath '\\' -ErrorAction SilentlyContinue){throw 'QA_CLEANUP_FAILED'}",
     "[Console]::Out.Write('QA_CLEANUP_PASS')"
   ].join('\n')),'QA_CLEANUP_PASS');
 }
});


import {createOwnerTaskActionTransaction,windowsOwnerTaskParentProofLines}
 from '../tools/universal-install/native-owner-task-host-windows.mjs';
function actionFixture(){
 const binding=windowsOwnerTaskActionBinding({home:options.home,mode:'canary'});
 const original={schema:'rc012-owner-task-action-preimage-v1',taskName:binding.taskName,
   generation:'legacy',state:'Ready',xmlSha256:'a'.repeat(64),
   nonActionSha256:'b'.repeat(64),securitySha256:'c'.repeat(64),lastRunTime:'2026-01-01T00:00:00'};
 let current={...original},fault=null,readFault=false,journalFault=false;
 const events=[],effects=[];
 const migration={binding,inspect:()=>{
   if(readFault)throw Error('NOT_STOPPED');
   return {...current};
 },change:({expected,target})=>{
   assert.deepEqual(expected,current);
   assert.equal(events.at(-1).stage,'OWNER_TASK_ACTION_CHANGE_INTENT');
   effects.push(target);
   if(fault==='before'){fault=null;throw Error('UNKNOWN_EFFECT_BEFORE');}
   current={...current,generation:target,xmlSha256:target==='legacy'?original.xmlSha256:'d'.repeat(64)};
   if(fault==='after'){fault=null;throw Error('UNKNOWN_EFFECT_AFTER');}
   return {...current};
 }};
 const tx=createOwnerTaskActionTransaction({migration,record:async event=>{
   if(journalFault)throw Error('JOURNAL_IO_ERROR');
   events.push(event);
 }});
 return {tx,original,events,effects,get current(){return {...current};},
   setCurrent:x=>{current={...current,...x};},fault:x=>{fault=x;},
   readFault:x=>{readFault=x;},journalFault:x=>{journalFault=x;}};
}
const oldTarget={generation:'legacy',version:'0.12.0-dev.126'};
const newTarget={generation:'windowless',version:'0.12.0-dev.134'};
test('same journal owns exact Action migration and previous-package rollback',async()=>{
 const f=actionFixture();
 await f.tx.capture(oldTarget);
 assert.equal((await f.tx.align(newTarget)).changed,true);
 assert.equal((await f.tx.align(newTarget)).changed,false);
 f.setCurrent({lastRunTime:'2026-02-01T00:00:00'});
 assert.equal((await f.tx.align(oldTarget)).changed,true);
 assert.equal(f.current.xmlSha256,f.original.xmlSha256);
 assert.deepEqual(f.effects,['windowless','legacy']);
 assert.deepEqual(f.events.map(x=>x.stage),['OWNER_TASK_ACTION_PREIMAGE',
   'OWNER_TASK_ACTION_CHANGE_INTENT','OWNER_TASK_ACTION_CHANGE_VERIFIED',
   'OWNER_TASK_ACTION_CHANGE_INTENT','OWNER_TASK_ACTION_CHANGE_VERIFIED']);
});
test('unknown Action result is reconciled before reversing or retrying',async()=>{
 for(const fault of ['before','after']){
   const f=actionFixture();await f.tx.capture(oldTarget);f.fault(fault);
   await assert.rejects(f.tx.align(newTarget),/UNKNOWN_EFFECT/);
   const r=await f.tx.align(oldTarget);
   assert.equal(r.receipt.xmlSha256,f.original.xmlSha256);
   assert.deepEqual(f.effects,fault==='after'?['windowless','legacy']:['windowless']);
   assert.ok(f.events.some(x=>x.stage==='OWNER_TASK_ACTION_RECONCILED'));
 }
});
test('ACL drift, stale XML, missing journal and unknown stopped Task all fail closed',async()=>{
 for(const drift of [{securitySha256:'e'.repeat(64)},{nonActionSha256:'e'.repeat(64)},
   {xmlSha256:'e'.repeat(64)}]){
   const f=actionFixture();await f.tx.capture(oldTarget);f.setCurrent(drift);
   await assert.rejects(f.tx.align(newTarget),{code:'RC012_OWNER_TASKS_RECOVERY_UNVERIFIED'});
   assert.equal(f.effects.length,0);
 }
 const f=actionFixture();await f.tx.capture(oldTarget);
 f.journalFault(true);
 await assert.rejects(f.tx.align(newTarget),{code:'RC012_OWNER_TASKS_RECOVERY_UNVERIFIED'});
 assert.equal(f.effects.length,0);
 const g=actionFixture();await g.tx.capture(oldTarget);g.readFault(true);
 await assert.rejects(g.tx.align(newTarget),/NOT_STOPPED/);
 assert.deepEqual(await g.tx.align({...newTarget,deferRunning:true}),{deferred:true});
 g.readFault(false);g.fault('after');await assert.rejects(g.tx.align(newTarget));
 g.readFault(true);
 await assert.rejects(g.tx.align({...oldTarget,deferRunning:true}),{code:'RC012_OWNER_TASKS_RECOVERY_UNVERIFIED'});
});
test('windowless parent proof requires exact host ancestry and does not accept a direct legacy shell',()=>{
 for(const mode of ['canary','pilot']){
  const body=windowsOwnerTaskParentProofLines({home:options.home,mode,generation:'windowless'}).join('\n');
  assert.match(body,/\$rcGeneration='windowless'/);
  assert.match(body,/\$parent\.ParentProcessId/);
  assert.match(body,/\$rcHostOwner\.Sid -cne \$expectedOwnerSid/);
  assert.match(body,/\$rcHost\.CreationDate -gt \$parent\.CreationDate/);
  assert.match(body,/\$rcHost\.SessionId -ne \$parent\.SessionId/);
  assert.match(body,/RcExactArgv \$rcHost \$rcHostExe \$rcHostArgs/);
 }
});

test('owner Task Job runner preserves Windows PowerShell 5.1 persistent and bounded modes', {
 skip:process.platform!=='win32',timeout:90000
},()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rc-owner-job-contract-'));
 const shell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
 const helper=path.join(root,'tools','run-owned-process-tree-windows.ps1');
 const child=path.join(dir,'child.cjs');
 fs.writeFileSync(child,'setTimeout(()=>{process.stdout.write("RC_JOB_STDOUT");process.stderr.write("RC_JOB_STDERR");},2500);');
 const quote=s=>"'"+String(s).replaceAll("'","''")+"'";
 function invoke(mode){
   const stdout=path.join(dir,mode+'.out'),stderr=path.join(dir,mode+'.err'),report=path.join(dir,mode+'.json');
   let script="$ErrorActionPreference='Stop'; & "+quote(helper)+" -Program "+quote(process.execPath)+" -WorkingDirectory "+quote(dir)+" -ArgumentsJson "+quote(JSON.stringify([child]))+" -RunId "+quote('rc_owner_job_contract_'+mode)+" -TimeoutSeconds 1 -DrainGraceMs 0 -ReportPath "+quote(report);
   if(mode==='persistent')script+=" -PersistentOwnerTask -ChildStdoutFile "+quote(stdout)+" -ChildStderrFile "+quote(stderr);
   if(mode==='missing-pair')script+=" -PersistentOwnerTask -ChildStdoutFile "+quote(stdout);
   script+="; exit $LASTEXITCODE";
   const p=spawnSync(shell,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,encoding:'utf8',timeout:25000,maxBuffer:32768});
   assert.ifError(p.error);
   return {p,stdout,stderr,report};
 }
 try{
   const a=invoke('persistent');
   assert.equal(a.p.status,0,a.p.stderr||a.p.stdout);
   assert.equal(fs.readFileSync(a.stdout,'utf8'),'RC_JOB_STDOUT');
   assert.equal(fs.readFileSync(a.stderr,'utf8'),'RC_JOB_STDERR');
   const ar=JSON.parse(fs.readFileSync(a.report,'utf8').replace(/^\uFEFF/,''));
   assert.equal(ar.persistentOwnerTask,true);
   assert.equal(ar.cleanupVerified,true);
   assert.equal(ar.activeAfterCleanup,0);
   const b=invoke('bounded');
   assert.equal(b.p.status,124,b.p.stderr||b.p.stdout);
   const br=JSON.parse(fs.readFileSync(b.report,'utf8').replace(/^\uFEFF/,''));
   assert.equal(br.persistentOwnerTask,false);
   assert.equal(br.timedOut,true);
   assert.equal(br.cleanupVerified,true);
   assert.equal(br.activeAfterCleanup,0);
   const c=invoke('missing-pair');
   assert.notEqual(c.p.status,0);
   assert.match(c.p.stderr+c.p.stdout,/OWNED_PROCESS_TREE_LOG_PAIR_REQUIRED/);
   assert.equal(fs.existsSync(c.stdout),false);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
