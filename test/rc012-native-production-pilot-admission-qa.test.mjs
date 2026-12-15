// Temporary isolated source-recovery QA, not a production enrollment path.
// All native host and Task observations are explicitly injected as pure fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import {assertWindowsCanaryUpgradeSafe}
  from '../tools/universal-install/native-canary-upgrade-gate-windows.mjs';

const VERSION='0.12.0-dev.124';
const CANDIDATE=Object.freeze({
  scope:'OWNER_PINNED_UNMANAGED_PRODUCTION_PILOT',
  installedVersion:VERSION,
  sourceHead:'a'.repeat(40),
  originalLauncherSha256:'b'.repeat(64),
  installedExecutableSha256:'c'.repeat(64),
  taskVerified:true,
  launcherReadOnlyVerified:true,
  legacyConfigVerified:true,
  installedManifestVerified:true,
  wasRunning:true,
  journaledNativeMigrationImplemented:true,
  workerGrantIssued:false,
  mainChatCutover:false,
  changesApplied:false
});
const fixture=overrides=>({
  platform:'windows',installationKind:'upgrade',installedVersion:VERSION,
  resolveRoaming:async()=>String.raw`C:\Users\Owner\AppData\Roaming`,
  stat:()=>undefined,
  taskStatus:async()=>({scope:'NOT_INSTALLED'}),
  inspectUnmanagedPilot:async()=>true,
  inspectOwnerPilot:async({installedVersion})=>{
    assert.equal(installedVersion,VERSION);
    return CANDIDATE;
  },
  ...overrides
});

test('a verified existing Production Pilot and no Canary preserve owner-only migration admission',async()=>{
  const value=await assertWindowsCanaryUpgradeSafe(fixture());
  assert.equal(value.scope,'NO_EXISTING_CANARY');
  assert.equal(value.ownerPilotMigrationPrepared,true);
  assert.equal(value.effectsApplied,false);
});
test('an unverified Production Pilot is rejected before Canary/owner effect',async()=>{
  for(const broken of [
    {...CANDIDATE,wasRunning:false},
    {...CANDIDATE,taskVerified:false},
    {...CANDIDATE,workerGrantIssued:true},
    {...CANDIDATE,sourceHead:'not-a-commit'},
    {...CANDIDATE,installedVersion:'0.12.0-dev.123'}
  ]){
    await assert.rejects(
      assertWindowsCanaryUpgradeSafe(fixture({inspectOwnerPilot:async()=>broken})),
      {code:'RC012_WINDOWS_OWNER_PILOT_MIGRATION_REQUIRED'}
    );
  }
});
test('unexpected owner Pilot inspection state cannot downgrade to absent',async()=>{
  await assert.rejects(
    assertWindowsCanaryUpgradeSafe(fixture({inspectOwnerPilot:async()=>({scope:'ABSENT'})})),
    {code:'RC012_WINDOWS_OWNER_PILOT_MIGRATION_REQUIRED'}
  );
});
test('when no Pilot exists, no owner Pilot inspector may be invoked',async()=>{
  const value=await assertWindowsCanaryUpgradeSafe(fixture({
    inspectUnmanagedPilot:async()=>false,
    inspectOwnerPilot:async()=>{throw Error('unexpected host probe');}
  }));
  assert.equal(value.scope,'NO_EXISTING_CANARY');
  assert.equal(value.ownerPilotMigrationPrepared,false);
});

test('an independently verified, stopped owner Pilot admits package-only transition without starting it',async()=>{
 const inactive=Object.freeze({...CANDIDATE,
  wasRunning:false,inactiveNativePilotVerified:true
 });
 const result=await assertWindowsCanaryUpgradeSafe(fixture({
  inspectOwnerPilot:async()=>inactive
 }));
 assert.equal(result.scope,'NO_EXISTING_CANARY');
 assert.equal(result.ownerPilotMigrationPrepared,true);
 assert.equal(result.effectsApplied,false);
 assert.equal(result.ownerConsentGranted,false);
});
test('inactive Pilot without exact no-listener native witness is never admitted',async()=>{
 for(const broken of [
  {...CANDIDATE,wasRunning:false},
  {...CANDIDATE,wasRunning:false,inactiveNativePilotVerified:false},
  {...CANDIDATE,wasRunning:'Ready',inactiveNativePilotVerified:true},
  {...CANDIDATE,wasRunning:null,inactiveNativePilotVerified:true}
 ]){
  await assert.rejects(assertWindowsCanaryUpgradeSafe(fixture({
   inspectOwnerPilot:async()=>broken
  })),{code:'RC012_WINDOWS_OWNER_PILOT_MIGRATION_REQUIRED'});
 }
});
