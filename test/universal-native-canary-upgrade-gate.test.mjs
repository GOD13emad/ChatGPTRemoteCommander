import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import {assertWindowsCanaryUpgradeSafe} from '../tools/universal-install/native-canary-upgrade-gate-windows.mjs';

const roaming=String.raw`C:\Users\Owner\AppData\Roaming`;
const makeStat=(config='absent',parent='directory')=>p=>{
  const base=path.win32.basename(p).toLowerCase();
  if(base.startsWith('.native-owner-source-pin.'))return undefined;
  const isConfig=base==='config.json';
  if(isConfig&&config==='absent')return undefined;
  const kind=isConfig?config:parent;
  return {isDirectory:()=>kind==='directory',isFile:()=>kind==='file',
    isSymbolicLink:()=>kind==='symlink'};
};
const scope=s=>()=>({scope:s});
const check=(opts={})=>assertWindowsCanaryUpgradeSafe({
  platform:'windows',installationKind:'upgrade',
  resolveRoaming:async()=>roaming,stat:makeStat(),taskStatus:scope('NOT_INSTALLED'),
  inspectUnmanagedPilot:async()=>false,
  ...opts
});
test('read-only Canary preflight may inspect a stopped stale pin but never mutate it',()=>{
  const source=fs.readFileSync(new URL('../tools/universal-install/native-canary-upgrade-gate-windows.mjs',import.meta.url),'utf8');
  const start=source.indexOf('async function prepareReadOnlyCanaryUpgrade(');
  const end=source.indexOf('/** Read-only Canary admission',start);
  assert.ok(start>=0&&end>start);
  const preflight=source.slice(start,end);
  assert.match(preflight,/allowInactiveStalePin:true/);
  assert.match(preflight,/runPowerShell:\(\)=>deny\('RC012_WINDOWS_CANARY_PREFLIGHT_EFFECT_FORBIDDEN'\)/);
  assert.doesNotMatch(preflight,/Stop-ScheduledTask|Start-ScheduledTask/);
});
test('native Windows upgrade probe is read-only and allows only absent private Canary and task',async()=>{
  const r=await check();
  assert.equal(r.scope,'NO_EXISTING_CANARY');
  assert.equal(r.effectsApplied,false);
  assert.equal(r.canaryUpgradeSupported,true);
});
test('retained Canary recovery files deny upgrade before Task or owner consent',async()=>{
  for(const suffix of ['pending','rollback','superseded']){
    let tasks=0,prepared=0;
    const baseStat=makeStat('file');
    await assert.rejects(check({
      stat:p=>path.win32.basename(p)==='.native-owner-source-pin.'+suffix
        ?{isFile:()=>true,isSymbolicLink:()=>false}
        :baseStat(p),
      taskStatus:()=>{tasks++;return {scope:'REGISTERED_READ_ONLY_CANARY'};},
      prepareCanaryTransition:async()=>{prepared++;return {};}
    }),{code:'RC012_WINDOWS_CANARY_UNRESOLVED_RECOVERY_PRESENT'});
    assert.equal(tasks,0);
    assert.equal(prepared,0);
  }
});
test('existing Canary requires a read-only exact-source journaled transaction before admission',async()=>{
  const head='a'.repeat(40),digest='b'.repeat(64);
  let probes=0;
  for(const [scope,wasRunning] of [
    ['REGISTERED_READ_ONLY_CANARY',true],
    ['REGISTERED_DISABLED_INERT',false]
  ]){
    const result=await check({
      stat:makeStat('file'),installedVersion:'0.12.0-dev.122',
      taskStatus:()=>({scope,schedulerRunning:wasRunning}),
      prepareCanaryTransition:async({installedVersion})=>{
        probes++;
        assert.equal(installedVersion,'0.12.0-dev.122');
        return {originalVersion:installedVersion,originalHead:head,
          sourceConfigSha256:digest,wasRunning};
      }
    });
    assert.equal(result.scope,'EXISTING_CANARY_OWNER_PINNED_JOURNALED_TRANSITION');
    assert.equal(result.existingHead,head);
    assert.equal(result.canaryUpgradeSupported,true);
    assert.equal(result.effectsApplied,false);
  }
  assert.equal(probes,2);
});
test('orphan/malformed Canary and untrusted transaction proof never reach owner consent',async()=>{
  for(const kind of ['file','symlink','directory']){
    await assert.rejects(check({stat:makeStat(kind)}),
      {code:kind==='file'?'RC012_WINDOWS_CANARY_UPGRADE_MIGRATION_REQUIRED':
        'RC012_WINDOWS_CANARY_PROFILE_UNTRUSTED'});
  }
  for(const scope of ['REGISTERED_READ_ONLY_CANARY','REGISTERED_DISABLED_INERT']){
    await assert.rejects(check({taskStatus:()=>({scope,schedulerRunning:false})}),
      {code:'RC012_WINDOWS_CANARY_UPGRADE_MIGRATION_REQUIRED'});
  }
  const base={stat:makeStat('file'),installedVersion:'0.12.0-dev.122',
    taskStatus:()=>({scope:'REGISTERED_READ_ONLY_CANARY',schedulerRunning:true})};
  let prepared=0;
  await assert.rejects(check({...base,installedVersion:null,
    prepareCanaryTransition:async()=>{prepared++;return {};}
  }),{code:'RC012_WINDOWS_CANARY_UPGRADE_MIGRATION_REQUIRED'});
  await assert.rejects(check({...base,taskStatus:scope('REGISTERED_READ_ONLY_CANARY'),
    prepareCanaryTransition:async()=>{prepared++;return {};}
  }),{code:'RC012_WINDOWS_CANARY_UPGRADE_MIGRATION_REQUIRED'});
  assert.equal(prepared,0);
  const valid={originalVersion:'0.12.0-dev.122',originalHead:'a'.repeat(40),
    sourceConfigSha256:'b'.repeat(64),wasRunning:true};
  for(const forged of [
    null,{...valid,originalVersion:'0.12.0-dev.121'},
    {...valid,originalHead:'invalid'},
    {...valid,sourceConfigSha256:'changed'},
    {...valid,wasRunning:false}
  ]){
    await assert.rejects(check({...base,
      prepareCanaryTransition:async()=>forged}),
    {code:'RC012_WINDOWS_CANARY_UPGRADE_MIGRATION_REQUIRED'});
  }
  await assert.rejects(check({...base,
    prepareCanaryTransition:async()=>{throw Error('OWNER_PROCESS_CHANGED');}
  }),/OWNER_PROCESS_CHANGED/);
});
test('missing config with enrolled task, malformed task status, and owner path anomalies fail closed',async()=>{
  await assert.rejects(check({taskStatus:scope('NOT_A_SCOPE')}),
    {code:'RC012_WINDOWS_CANARY_TASK_UNTRUSTED'});
  await assert.rejects(check({taskStatus:async()=>{throw Error('task inaccessible');}}));
  await assert.rejects(check({stat:makeStat('absent','symlink')}),
    {code:'RC012_WINDOWS_CANARY_PROFILE_UNTRUSTED'});
  await assert.rejects(check({resolveRoaming:async()=>String.raw`C:\Users\Owner\..\Other`}),
    {code:'RC012_WINDOWS_CANARY_OWNER_ROOT_UNTRUSTED'});
});
test('non-Windows or fresh operations do not touch the Windows task/profile',async()=>{
  for(const [platform,installationKind] of [['linux','upgrade'],['windows','fresh']]){
    const r=await check({platform,installationKind,
      resolveRoaming:()=>{throw Error('unexpected disk probe');},
      taskStatus:()=>{throw Error('unexpected task probe');}});
    assert.equal(r.scope,'NOT_APPLICABLE');
  }
});
test('native CLI performs read-only Canary admission before package journal and owner consent',()=>{
  const source=fs.readFileSync(new URL('../tools/universal-install/native-cli.mjs',import.meta.url),'utf8');
  const gate=source.indexOf('await assertWindowsCanaryUpgradeSafe({');
  const journal=source.indexOf("const journal=mode==='plan'?undefined:createNativeFileJournal()");
  const effect=source.indexOf('await executeNativeTransaction({');
  const provenance=source.lastIndexOf("fail('UNIVERSAL_NATIVE_PROVENANCE_MISMATCH')");
  assert.ok(provenance>0&&gate>provenance&&journal>gate&&effect>journal);
  assert.match(source.slice(gate,journal),/installationKind:input\.installationKind/);
});

// Restore the isolated unmanaged-Pilot negative regression from dev141.
test('a present unmanaged Pilot fails closed before Canary test stubs',async()=>{
  let canaryTouched=false;
  await assert.rejects(check({
    inspectUnmanagedPilot:async()=>true,
    inspectOwnerPilot:async()=>({scope:'ABSENT'}),
    taskStatus:()=>{canaryTouched=true;return {scope:'NOT_INSTALLED'};}
  }),{code:'RC012_WINDOWS_OWNER_PILOT_MIGRATION_REQUIRED'});
  assert.equal(canaryTouched,false);
});

// The owner/task-only preflight is not native package or release admission.
test('read-only Canary observations never claim package upgrade qualification or consent',async()=>{
  const observations=[
    await check(),
    await check({platform:'linux'}),
    await check({installationKind:'fresh'}),
    await check({
      stat:makeStat('file'),installedVersion:'0.12.0-dev.122',
      taskStatus:()=>({scope:'REGISTERED_READ_ONLY_CANARY',schedulerRunning:true}),
      prepareCanaryTransition:async()=>({originalVersion:'0.12.0-dev.122',
        originalHead:'a'.repeat(40),sourceConfigSha256:'b'.repeat(64),wasRunning:true})
    })
  ];
  for(const result of observations){
    assert.equal(result.preflightOnly,true);
    assert.equal(result.packageUpgradeAuthorized,false);
    assert.equal(result.publisherVerifiedByProbe,false);
    assert.equal(result.rollbackVerifiedByProbe,false);
    assert.equal(result.ownerConsentGranted,false);
    assert.equal(result.effectsApplied,false);
    assert.ok(Object.isFrozen(result));
  }
});
