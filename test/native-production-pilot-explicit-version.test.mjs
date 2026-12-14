import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectWindowsProductionPilotUpgradeCandidate}
  from '../tools/universal-install/native-production-pilot-package-transition-windows.mjs';
import {inspectNativeWindowsProductionPilotProcess}
  from '../tools/universal-install/native-production-pilot-native-effects-windows.mjs';

// Each missing or invalid version must fail without inspecting the live Task.
for(const value of [undefined,null,'','dev.124','0.12.0-dev.0', '0.12.0-dev.124\nX']){
  test('Pilot source inspection requires an explicit valid version: '+String(value),()=>{
    let calls=0;
    assert.throws(()=>inspectWindowsProductionPilotUpgradeCandidate({
      run:()=>{calls++;return {status:0,stderr:'',stdout:'{"exists":false}'};},
      expectedInstalledVersion:value
    }),{code:process.platform==='win32'?'RC012_PRODUCTION_PILOT_EXPECTED_VERSION_REQUIRED':'RC012_PRODUCTION_PILOT_WINDOWS_OWNER_REQUIRED'});
    assert.equal(calls,0,'a missing version cannot observe the owner Task');
  });
}
test('A valid explicit Pilot version preserves read-only absent-state admission on Windows',()=>{
  let calls=0;
  const inspect=()=>inspectWindowsProductionPilotUpgradeCandidate({
    run:()=>{calls++;return {status:0,stderr:'',stdout:'{"exists":false}'};},
    expectedInstalledVersion:'0.12.0-dev.140'
  });
  if(process.platform!=='win32'){
    assert.throws(inspect,{code:'RC012_PRODUCTION_PILOT_WINDOWS_OWNER_REQUIRED'});
    assert.equal(calls,0);
    return;
  }
  const result=inspect();
  assert.equal(result.scope,'ABSENT');
  assert.equal(result.changesApplied,false);
  assert.equal(calls,1);
});
test('Production Pilot process inspection rejects missing version before any OS probe',()=>{
  let calls=0;
  assert.throws(()=>inspectNativeWindowsProductionPilotProcess({
    runPowerShell:()=>{calls++;throw Error('must never be called');}
  }),{code:'RC012_PILOT_NATIVE_EXPECTED_VERSION_REQUIRED'});
  assert.equal(calls,0);
});

// Invalid versions cannot reach the native process runner on any OS.
for(const expectedInstalledVersion of [null,'','0.12.0-dev.0','0.12.0-dev.01','0.12.0-dev.152\nX','0.12.0+unverified']){
 test('Process inspection rejects invalid version: '+String(expectedInstalledVersion),()=>{
  let calls=0;
  assert.throws(()=>inspectNativeWindowsProductionPilotProcess({expectedInstalledVersion,
    runPowerShell:()=>{calls++;throw Error('UNEXPECTED_PROBE');}}),
    {code:'RC012_PILOT_NATIVE_EXPECTED_VERSION_REQUIRED'});
  assert.equal(calls,0);
 });
}
