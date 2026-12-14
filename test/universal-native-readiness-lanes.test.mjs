import test from 'node:test';
import assert from 'node:assert/strict';
import {
  partitionNativeDeploymentReadiness,
  inspectNativeActivationReadiness
} from '../tools/universal-install/native-activation-readiness.mjs';

const fullyObserved={
  platform:'linux',packageIntegrityVerified:true,
  nativeCandidateServiceObserved:true,
  witnessState:'VERIFIED'
};

test('a healthy installed Core is independently observable without J01/Worker',()=>{
  const r=partitionNativeDeploymentReadiness(fullyObserved);
  assert.equal(r.nativeCanary.ready,true);
  assert.deepEqual(r.nativeCanary.blockers,[]);
  assert.equal(r.packageUpgrade.ready,false);
  assert.equal(r.clientConnection.ready,false);
  assert.equal(r.privilegedTools.ready,false);
  assert.ok(r.clientConnection.blockers.includes('authenticatedCurrentChatIngressRequired'));
  assert.ok(r.privilegedTools.blockers.includes('signedWorkerGrantRequired'));
  for(const name of ['packageUpgrade','nativeCanary','clientConnection'])
    assert.ok(!r[name].blockers.includes('signedWorkerGrantRequired'),
      name+' must not depend on J01/Worker');
});

test('one shared package-upgrade lane does not require J01 on either OS',()=>{
  for(const observed of [
    {...fullyObserved},
    {platform:'linux',packageIntegrityVerified:false,nativeCandidateServiceObserved:false,
      witnessState:'NOT_YET_QUALIFIED'},
    {platform:'linux',packageIntegrityVerified:true,nativeCandidateServiceObserved:false,
      witnessState:'UNVERIFIED'}
  ]){
    const r=partitionNativeDeploymentReadiness(observed);
    assert.deepEqual(r.packageUpgrade.blockers,[
      'independentPublisherAndRollbackAdmissionRequired','nativeOwnerConsentRequired'
    ]);
    assert.ok(!r.clientConnection.blockers.includes('signedWorkerGrantRequired'));
  }
});

test('Windows upgrade implementation gap is explicit and cannot block independent canary observation',()=>{
  const r=partitionNativeDeploymentReadiness({...fullyObserved,platform:'windows'});
  assert.deepEqual(r.packageUpgrade.blockers,[
    'nativeWindowsUpgradeImplementationRequired',
    'independentPublisherAndRollbackAdmissionRequired','nativeOwnerConsentRequired'
  ]);
  assert.equal(r.nativeCanary.ready,true);
  assert.ok(!r.clientConnection.blockers.includes('nativeWindowsUpgradeImplementationRequired'));
  assert.ok(!r.privilegedTools.blockers.includes('nativeWindowsUpgradeImplementationRequired'));
});

test('missing package, service and witness cannot be disguised as ready',()=>{
  const r=partitionNativeDeploymentReadiness({
    platform:'linux',packageIntegrityVerified:false,nativeCandidateServiceObserved:false,
    witnessState:'UNVERIFIED'
  });
  assert.equal(r.nativeCanary.ready,false);
  assert.deepEqual(r.nativeCanary.blockers,[
    'qualifiedNativePackageRequired','ownerCandidateServiceRequired',
    'trustedNativeWitnessRequired'
  ]);
  assert.equal(r.clientConnection.ready,false);
});

test('reject malformed or unqualified lane inputs',()=>{
  for(const bad of [{},{...fullyObserved,platform:'other'},{...fullyObserved,witnessState:'FAKE_PASS'},
    {...fullyObserved,packageIntegrityVerified:'true'},
    {...fullyObserved,nativeCandidateServiceObserved:1}]){
    assert.throws(()=>partitionNativeDeploymentReadiness(bad),
      {code:'RC012_READINESS_LANES_INPUT_INVALID'});
  }
});

test('lane descriptions are immutable, with a non-privileged exact installed Core',()=>{
  const r=partitionNativeDeploymentReadiness(fullyObserved);
  assert.ok(Object.isFrozen(r));
  for(const v of Object.values(r)){
    assert.ok(Object.isFrozen(v));
    assert.ok(Object.isFrozen(v.blockers));
  }
});

test('real read-only Linux inspector places J01 only in privileged lane',async()=>{
  let witnessCalled=0;
  const r=await inspectNativeActivationReadiness({
    platform:'linux',
    packageFactory:()=>({snapshot:async()=>({
      product:'ChatGPTRemoteCommander',format:'native',
      registeredInstallCount:1,integrityVerified:true,
      version:'0.12.0-dev.102',runtime:{fingerprint:'b'.repeat(64)}
    })}),
    linuxServiceFactory:()=>({read:()=>({
      scope:'OWNER_PINNED_READ_ONLY_CANARY',
      mainPid:12345,legacyPid:54321,tunnelProfile:'default'
    })}),
    witnessProbe:async({profile})=>{
      witnessCalled++;
      assert.equal(profile,'default');
      return {schema:'rc012-native-activation-witness-status-v1',
        platform:'linux',profile:'default',authenticated:true,
        controlPlanePollOk:true,healthzStatus:200,readyzStatus:200};
    }
  });
  assert.equal(witnessCalled,1);
  assert.equal(r.nativeHealthObserved,true);
  assert.equal(r.readiness.nativeCanary.ready,true);
  assert.equal(r.readiness.clientConnection.ready,false);
  assert.equal(r.readiness.privilegedTools.ready,false);
  assert.ok(r.blockers.includes('signedWorkerGrantRequired')); // legacy aggregate
  assert.ok(!r.readiness.packageUpgrade.blockers.includes('signedWorkerGrantRequired'));
  assert.ok(!r.readiness.clientConnection.blockers.includes('signedWorkerGrantRequired'));
  assert.equal(r.mainChatCutoverVerified,false);
  assert.equal(r.changesApplied,false);
});

test('Windows native task registration is not a canary, J01 or route grant',async()=>{
  const r=await inspectNativeActivationReadiness({
    platform:'windows',
    packageFactory:()=>({snapshot:async()=>({
      registeredInstallCount:1,integrityVerified:true,
      version:'0.12.0-dev.101',runtime:{fingerprint:'a'.repeat(64)}
    })}),
    windowsServiceFactory:()=>({read:()=>({
      scope:'REGISTERED_DISABLED_INERT',taskRegistered:true,
      ownerBound:true,schedulerRunning:false,runtimeVerified:false,
      changesApplied:false
    })})
  });
  assert.equal(r.readiness.nativeCanary.ready,false);
  assert.ok(r.readiness.packageUpgrade.blockers.includes('nativeWindowsUpgradeImplementationRequired'));
  assert.ok(r.blockers.includes('nativeWindowsUpgradeImplementationRequired'));
  assert.deepEqual(r.readiness.nativeCanary.blockers,[
    'ownerCandidateServiceRequired','trustedNativeWitnessRequired'
  ]);
  assert.ok(!r.readiness.packageUpgrade.blockers.includes('signedWorkerGrantRequired'));
  assert.equal(r.mainChatCutoverVerified,false);
});

const verifiedWindowsCanary=(delta={})=>({
  schema:'rc-native-owner-canary-attestation-v1',
  platform:'windows',scope:'OWNER_PINNED_READ_ONLY_CANARY',
  installedVersion:'0.12.0-dev.109',profile:'chatgpt-remote-commander',
  nativeOwnerProcessVerified:true,legacyCoreProtected:true,
  trustedOwnerTunnelVerified:true,pinnedPrivateIngressVerified:true,
  currentClientConnectionVerified:false,workerGrantIssued:false,
  ownerConsentGranted:false,mainRouteChanged:false,...delta
});
function windowsObservedFixture(proof){
 return inspectNativeActivationReadiness({
  platform:'windows',
  packageFactory:()=>({snapshot:async()=>({
   product:'ChatGPTRemoteCommander',format:'native',registeredInstallCount:1,
   integrityVerified:true,version:'0.12.0-dev.109',
   runtime:{fingerprint:'b'.repeat(64)}})}),
  windowsServiceFactory:()=>({read:()=>({
   scope:'REGISTERED_READ_ONLY_CANARY',taskRegistered:true,
   ownerBound:true,schedulerRunning:true,runtimeVerified:false,
   changesApplied:false
  })}),
  windowsCanaryProbe:async()=>proof
 });
}
test('Windows verified installed owner Canary requires matching real transport evidence',async()=>{
 const r=await windowsObservedFixture(verifiedWindowsCanary());
 assert.equal(r.nativeCandidateServiceObserved,true);
 assert.equal(r.legacyCoreProtected,true);
 assert.equal(r.witnessState,'VERIFIED');
 assert.equal(r.tunnelProfile,'chatgpt-remote-commander');
 assert.equal(r.readiness.nativeCanary.ready,true);
 assert.equal(r.readiness.packageUpgrade.ready,false);
 assert.equal(r.readiness.clientConnection.ready,false);
 assert.equal(r.readiness.privilegedTools.ready,false);
 assert.equal(r.ownerConsentGranted,false);
 assert.equal(r.signedWorkerGrantVerified,false);
 assert.equal(r.mainChatCutoverVerified,false);
});
test('Windows source, identity, privilege and client claims cannot forge readiness',async()=>{
 for(const delta of [
  {installedVersion:'0.12.0-dev.110'},
  {nativeOwnerProcessVerified:false},
  {legacyCoreProtected:false},
  {trustedOwnerTunnelVerified:false},
  {pinnedPrivateIngressVerified:false},
  {currentClientConnectionVerified:true},
  {workerGrantIssued:true},
  {ownerConsentGranted:true},
  {mainRouteChanged:true},
  {profile:''},
  {schema:'untrusted'},
 ]) {
  const r=await windowsObservedFixture(verifiedWindowsCanary(delta));
  assert.equal(r.nativeCandidateServiceObserved,false,JSON.stringify(delta));
  assert.equal(r.readiness.nativeCanary.ready,false);
  assert.equal(r.readiness.clientConnection.ready,false);
  assert.equal(r.readiness.privilegedTools.ready,false);
 }
});


// Stopped task diagnostic must not invoke runtime or turn a source match into readiness.
test('stopped Windows Canary reports stale pin without starting runtime or granting effects',async()=>{
  for(const code of ['RC_NATIVE_CANARY_SOURCE_PIN_MISMATCH','RC_NATIVE_CANARY_CONFIG_NOT_QUALIFIED',null]){
    let bindingReads=0,runtimeReads=0;
    const r=await inspectNativeActivationReadiness({
      platform:'windows',
      packageFactory:()=>({snapshot:async()=>({
        registeredInstallCount:1,integrityVerified:true,
        version:'0.12.0-dev.143',runtime:{fingerprint:'a'.repeat(64)}
      })}),
      windowsServiceFactory:()=>({read:()=>({
        scope:'REGISTERED_READ_ONLY_CANARY',taskRegistered:true,ownerBound:true,
        schedulerRunning:false,runtimeVerified:false,changesApplied:false
      })}),
      windowsBindingProbe:async()=>{bindingReads++;if(code)throw Object.assign(Error(code),{code});},
      windowsCanaryProbe:async()=>{runtimeReads++;throw Error('UNEXPECTED_RUNTIME_PROBE');}
    });
    assert.equal(bindingReads,1);
    assert.equal(runtimeReads,0);
    assert.equal(r.serviceReason,code??'RC012_WINDOWS_OWNER_TASK_RUNTIME_NOT_VERIFIED');
    assert.equal(r.nativeCandidateServiceObserved,false);
    assert.equal(r.readiness.nativeCanary.ready,false);
    assert.equal(r.ownerConsentGranted,false);
    assert.equal(r.changesApplied,false);
  }
});

test('readiness identifies Windows version-only evidence separately from complete package provenance',async()=>{
  const r=await windowsObservedFixture(verifiedWindowsCanary());
  assert.equal(r.packageEvidenceScope,'WINDOWS_REGISTRATION_VERSION_MATCH');
  assert.equal(r.fullInstalledPackageIdentityVerified,false);
  assert.equal(r.publisherSignatureVerified,false);
  assert.equal(r.productionActivationAuthorized,false);
  assert.equal(r.nativeCandidateServiceObserved,true);
});

test('Linux retained configuration is not clean package absence',async()=>{
  const snapshot={registeredInstallCount:0,version:null,integrityVerified:true,
    residualConfigurationRetained:true,runtime:{fingerprint:'b'.repeat(64)}};
  const inspect=async p=>inspectNativeActivationReadiness({
    platform:'linux',packageFactory:()=>({snapshot:async()=>p}),
    linuxServiceFactory:()=>({read:()=>{throw Error('NO_SERVICE');}})
  });
  const r=await inspect(snapshot);
  assert.equal(r.packageState,'REMOVED_CONFIG_RETAINED');
  assert.equal(r.packageEvidenceScope,'LINUX_RETAINED_CONFIGURATION');
  assert.equal(r.packageIntegrityVerified,false);
  assert.equal(r.fullInstalledPackageIdentityVerified,false);
  assert.equal(r.changesApplied,false);
  const {residualConfigurationRetained,...clean}=snapshot;
  const a=await inspect(clean);
  assert.equal(a.packageState,'NOT_INSTALLED');
  assert.equal(a.packageEvidenceScope,'NATIVE_ABSENCE_OBSERVED');
  const malformed=await inspect({...snapshot,registeredInstallCount:1,version:'0.12.0-dev.152'});
  assert.equal(malformed.packageState,'UNKNOWN');
  assert.equal(malformed.packageEvidenceScope,'UNVERIFIED');
});

test('Linux package database integrity is not publisher provenance',async()=>{
  const r=await inspectNativeActivationReadiness({
    platform:'linux',packageFactory:()=>({snapshot:async()=>({
      registeredInstallCount:1,version:'0.12.0-dev.152',integrityVerified:true,
      runtime:{fingerprint:'b'.repeat(64)}})}),
    linuxServiceFactory:()=>({read:()=>{throw Error('NO_SERVICE');}})
  });
  assert.equal(r.packageEvidenceScope,'LINUX_DPKG_VERIFY');
  assert.equal(r.fullInstalledPackageIdentityVerified,false);
  assert.equal(r.publisherSignatureVerified,false);
});
