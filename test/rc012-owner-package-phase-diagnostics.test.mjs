import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {classifyOwnerPackageFailurePhase}
  from '../tools/universal-install/native-os-adapters.mjs';

test('Windows owner package diagnostics map only fixed source-defined stages, never private error text',()=>{
 const pairs=[
  ['OWNER_PREFLIGHT','RC012_OWNER_PACKAGE_PREFLIGHT_DENIED'],
  ['OWNER_PILOT_PREPARE','RC012_OWNER_PACKAGE_PILOT_PREPARE_DENIED'],
  ['OWNER_CANARY_PREPARE','RC012_OWNER_PACKAGE_CANARY_PREPARE_DENIED'],
  ['OWNER_PILOT_SUSPEND','RC012_OWNER_PACKAGE_PILOT_SUSPEND_DENIED'],
  ['OWNER_CANARY_SUSPEND','RC012_OWNER_PACKAGE_CANARY_SUSPEND_DENIED'],
  ['OWNER_TASK_TARGET','RC012_OWNER_PACKAGE_TASK_TARGET_DENIED'],
  ['OWNER_TASK_PILOT_CAPTURE','RC012_OWNER_PACKAGE_TASK_PILOT_CAPTURE_DENIED'],
  ['OWNER_TASK_CANARY_CAPTURE','RC012_OWNER_PACKAGE_TASK_CANARY_CAPTURE_DENIED'],
  ['NSIS','RC012_OWNER_PACKAGE_NSIS_EFFECT_DENIED'],
  ['OWNER_TASK_ALIGN','RC012_OWNER_PACKAGE_TASK_ACTION_ALIGN_DENIED'],
  ['CANARY_TRANSITION','RC012_OWNER_PACKAGE_CANARY_TRANSITION_DENIED'],
  ['PILOT_TRANSITION','RC012_OWNER_PACKAGE_PILOT_TRANSITION_DENIED']
 ];
 for(const [stage,code] of pairs)
   assert.equal(classifyOwnerPackageFailurePhase(stage),code);
 for(const untrusted of [undefined,null,'','PILOT_TRANSITION/SECRET','PILOT_TRANSITION\nTOKEN',
  '__proto__','constructor','../../owner.key',{},['NSIS'],42]){
   const code=classifyOwnerPackageFailurePhase(untrusted);
   assert.equal(code,'UNIVERSAL_NATIVE_POST_EFFECT_VERIFICATION_FAILED');
 }
});
