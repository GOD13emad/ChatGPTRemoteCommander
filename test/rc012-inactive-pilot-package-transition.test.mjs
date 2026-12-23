import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createWindowsProductionPilotTransaction}
  from '../tools/universal-install/native-production-pilot-package-transition-windows.mjs';
import {matchesOwnerTunnelPinDeclaration} from '../tools/universal-install/native-production-pilot-launcher-migration-windows.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const OLD={version:'0.12.0-dev.143',head:'a'.repeat(40),exeSha:'c'.repeat(64)};
const NEW={version:'0.12.0-dev.154',head:'b'.repeat(40),exeSha:'d'.repeat(64)};
const original=Buffer.from('EXACT_PRIVATE_OLD_LAUNCHER_FIXTURE\n'.repeat(50));
const newer=Buffer.from('EXACT_PRIVATE_NEW_LAUNCHER_FIXTURE\n'.repeat(50));

function scenario(){
 let task='Ready',installed=OLD,launcher=Buffer.from(original);
 let rollbackBackup=null;
 const calls=[];
 const operations={
  async readInstalled(){calls.push('readInstalled');return installed;},
  async readTask(){calls.push('readTask');return {
   state:task,taskBound:true,privateOwnerVerified:true
  };},
  async readLauncherSha256(){calls.push('readLauncher');return sha(launcher);},
  async stopTask(){throw Error('INACTIVE_PILOT_MUST_NOT_STOP_TASK');},
  async startTask(){throw Error('INACTIVE_PILOT_MUST_NOT_START_TASK');},
  async verifyProtectedIngress(){throw Error('INACTIVE_PILOT_MUST_NOT_FAKE_MTLS');},
  async replaceLauncher({expectedSha256,updatedBytes,updatedSha256}){
   calls.push('replaceLauncher');
   assert.equal(expectedSha256,sha(original));
   assert.equal(updatedSha256,sha(newer));
   assert.deepEqual(updatedBytes,newer);
   rollbackBackup=Buffer.from(launcher);
   launcher=Buffer.from(updatedBytes);
   return {updatedSha256};
  },
  async restoreLauncher({expectedSha256,originalBytes}){
   calls.push('restoreLauncher');
   assert.equal(expectedSha256,sha(newer));
   assert.deepEqual(originalBytes,original);
   assert.deepEqual(rollbackBackup,original);
   launcher=Buffer.from(originalBytes);
   return {updatedSha256:sha(originalBytes)};
  },
  async finalizeLauncherBackup({currentSha256,previousSha256,candidateSha256}){
   calls.push('finalizeBackup');
   assert.equal(previousSha256,sha(original));
   assert.equal(currentSha256,sha(launcher));
   if(currentSha256!==previousSha256){
    assert.equal(candidateSha256,sha(newer));
    assert.deepEqual(rollbackBackup,original);
   }
   rollbackBackup=null;
   return {backupFinalized:true};
  }
 };
 const pilot={
  scope:'OWNER_PINNED_UNMANAGED_PRODUCTION_PILOT',
  installedVersion:OLD.version,sourceHead:OLD.head,
  installedExecutableSha256:OLD.exeSha,
  originalLauncherSha256:sha(original),
  taskVerified:true,launcherReadOnlyVerified:true,
  journaledNativeMigrationImplemented:true,wasRunning:false
 };
 const tx=createWindowsProductionPilotTransaction({
  pilot,originalBytes:original,operations,
  planLauncher:params=>{
   assert.equal(params.fromVersion,OLD.version);
   assert.equal(params.toVersion,NEW.version);
   assert.equal(params.fromHead,OLD.head);
   assert.equal(params.toHead,NEW.head);
   return {updatedBytes:newer,updatedSha256:sha(newer)};
  }
 });
 return {tx,calls,setTask:x=>task=x,setInstalled:x=>installed=x,
  current:()=>Buffer.from(launcher),backup:()=>rollbackBackup,
  task:()=>task};
}

test('stopped Windows owner Pilot preserves inactivity across an approved journaled package upgrade',async()=>{
 const f=scenario();
 const suspended=await f.tx.suspend();
 assert.equal(suspended.taskStopped,true);
 assert.equal(f.task(),'Ready');
 f.setInstalled(NEW);
 const result=await f.tx.complete(NEW);
 assert.equal(result.productionPilotRebound,false);
 assert.equal(result.productionPilotPreservedInactive,true);
 assert.equal(result.workerGrantIssued,false);
 assert.equal(result.mainChatCutover,false);
 assert.deepEqual(f.current(),newer);
 assert.deepEqual(f.backup(),original);
 const finalized=await f.tx.finalizeVerified();
 assert.equal(finalized.productionPilotFinalized,true);
 assert.equal(finalized.productionPilotPreservedInactive,true);
 assert.equal(f.task(),'Ready');
 assert.equal(f.backup(),null);
 assert.ok(!f.calls.includes('startTask'));
 assert.ok(!f.calls.includes('stopTask'));
 assert.ok(!f.calls.includes('verifyProtectedIngress'));
});

test('stopped Pilot verified rollback restores exact original launcher without ever starting it',async()=>{
 const f=scenario();
 await f.tx.suspend();
 f.setInstalled(NEW);
 await f.tx.complete(NEW);
 const recovery=await f.tx.prepareRollbackRecovery();
 assert.equal(recovery.sourcePinRestored,true);
 assert.deepEqual(f.current(),original);
 f.setInstalled(OLD);
 const rolled=await f.tx.complete(OLD);
 assert.equal(rolled.productionPilotPreservedInactive,true);
 await f.tx.finalizeVerified();
 assert.equal(f.task(),'Ready');
 assert.deepEqual(f.current(),original);
 assert.ok(!f.calls.includes('startTask'));
 assert.ok(!f.calls.includes('verifyProtectedIngress'));
});

test('a stopped Pilot retains the preimage on a failed candidate and recovers only after previous package readback',async()=>{
 const f=scenario();
 await f.tx.suspend();
 f.setInstalled(NEW);
 await f.tx.complete(NEW);
 f.setInstalled(OLD);
 const recovered=await f.tx.recoverUnchanged();
 assert.equal(recovered.productionPilotRebound,false);
 assert.equal(recovered.productionPilotPreservedInactive,true);
 assert.deepEqual(f.current(),original);
 assert.equal(f.backup(),null);
 assert.ok(!f.calls.includes('startTask'));
 assert.ok(!f.calls.includes('verifyProtectedIngress'));
});

test('foreign activation of stopped Pilot denies before any Task or launcher effect',async()=>{
 const f=scenario();
 f.setTask('Running');
 await assert.rejects(f.tx.suspend(),{
  code:'RC012_PRODUCTION_PILOT_TASK_STATE_UNVERIFIED'
 });
 assert.deepEqual(f.current(),original);
 assert.ok(!f.calls.includes('replaceLauncher'));
});

test('stopped Pilot does not silently start a foreign process during package completion',async()=>{
 const f=scenario();
 await f.tx.suspend();
 f.setInstalled(NEW);
 f.setTask('Running');
 await assert.rejects(f.tx.complete(NEW),{
  code:'RC012_PRODUCTION_PILOT_TASK_STATE_UNVERIFIED'
 });
 assert.deepEqual(f.current(),original);
 assert.ok(!f.calls.includes('replaceLauncher'));
});

test('stopped Pilot rejects foreign activation at journal finalization and retains backup',async()=>{
 const f=scenario();
 await f.tx.suspend();
 f.setInstalled(NEW);
 await f.tx.complete(NEW);
 f.setTask('Running');
 await assert.rejects(f.tx.finalizeVerified(),{
  code:'RC012_PRODUCTION_PILOT_TASK_STATE_UNVERIFIED'
 });
 assert.deepEqual(f.backup(),original);
 assert.ok(!f.calls.includes('finalizeBackup'));
 assert.ok(!f.calls.includes('startTask'));
});


test('launcher migration preserves owner-pinned literal route extensions and rejects script expressions',()=>{
 const old=['53aa7697ad5e701ca9f070469060a1871e963dbdbd11adbe5240d7e1614f26f5','707a3ddcb898f40aeadd57f6585247a51673f6cd1b7d906183ab4cbaedc00188','363f988de92c2d2f32c8e656c306f9f5eb426453cf0658e0c3b538bb1ea53ba8'];
 const line=pins=>"$allowedPrimaryYamlSHA256=@('"+pins.join("','")+"')";
 assert.equal(matchesOwnerTunnelPinDeclaration(line(old)),true);
 assert.equal(matchesOwnerTunnelPinDeclaration(line([...old,'a'.repeat(64)])),true);
 assert.equal(matchesOwnerTunnelPinDeclaration(line([...old,old[0]])),false);
 assert.equal(matchesOwnerTunnelPinDeclaration(line(old.slice(1))),false);
 assert.equal(matchesOwnerTunnelPinDeclaration(line([...old,'a'.repeat(64)])+';Invoke-Expression $x'),false);
 assert.equal(matchesOwnerTunnelPinDeclaration(line([...old,'$(unsafe)'])),false);
});