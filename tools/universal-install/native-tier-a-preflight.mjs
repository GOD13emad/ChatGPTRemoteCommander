// Single cross-OS, owner-local, READ-ONLY Tier-A migration preflight.
// Reuses the existing exact private main Tunnel planner and the installed
// OS-owner native Tunnel Witness. This does not activate a new route, admit
// current-ChatGPT G01, issue J01, install a package, or grant consent.
import {inspectOwnerPrivateTunnelCutover}
  from '../inspect-owner-private-tunnel-cutover.mjs';
import {observeLinuxActivationWitness}
  from './native-activation-witness.mjs';
import {observeWindowsActivationWitness}
  from './native-activation-witness-windows.mjs';

export const NATIVE_TIER_A_PREFLIGHT_SCHEMA='rc012-native-tier-a-preflight-v1';
const SHA=/^[a-f0-9]{64}$/;
const PROFILE=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const fail=code=>{throw Object.assign(Error(code),{code});};
const exact=(value,keys)=>value&&Object.getPrototypeOf(value)===Object.prototype
  &&Object.keys(value).sort().join(',')===keys.slice().sort().join(',');

export async function inspectNativeTierAPreflight({
  profile,protectedPort,
  platform=process.platform==='win32'?'windows':process.platform,
  planProbe=inspectOwnerPrivateTunnelCutover,
  linuxWitnessProbe=observeLinuxActivationWitness,
  windowsWitnessProbe=observeWindowsActivationWitness
}={}){
  if(!['linux','windows'].includes(platform)
    ||typeof profile!=='string'||!PROFILE.test(profile)
    ||['.','..'].includes(profile)
    ||!Number.isSafeInteger(protectedPort)||protectedPort<1024||protectedPort>65535)
    fail('RC012_TIER_A_PREFLIGHT_INPUT_INVALID');
  // The actual CLI never accepts override probes; injectable functions
  // exist exclusively for independent offline OS parity/negative tests.
  const plan=planProbe({profileName:profile,protectedPort,staticMtls:true});
  const requiredPlan=['schema','mode','sourceSha256','candidateSha256',
    'sourcePort','protectedPort','originalTunnelControlPlanePreserved',
    'originalApiKeyReferencePreserved','ownerNativeConsentRequired',
    'rollbackRequired','activeTunnelChanged','oauthDiscoveryMode',
    'requiredTunnelVersion','staticMtlsOnly','profileName',
    'candidateBytes','originalTlsTarget','candidateTlsTarget',
    'candidateYamlIncluded','ownerCredentialsInOutput'];
  if(!exact(plan,requiredPlan)||plan.schema!==1
    ||plan.mode!=='OFFLINE_PLAN_NO_CUTOVER'
    ||plan.profileName!==profile||plan.protectedPort!==protectedPort
    ||!Number.isSafeInteger(plan.sourcePort)||plan.sourcePort<1024
    ||plan.sourcePort>65535||plan.sourcePort===protectedPort
    ||!SHA.test(plan.sourceSha256)||!SHA.test(plan.candidateSha256)
    ||plan.sourceSha256===plan.candidateSha256
    ||!Number.isSafeInteger(plan.candidateBytes)||plan.candidateBytes<1
    ||plan.candidateBytes>16384
    ||plan.originalTunnelControlPlanePreserved!==true
    ||plan.originalApiKeyReferencePreserved!==true
    ||plan.ownerNativeConsentRequired!==true||plan.rollbackRequired!==true
    ||plan.activeTunnelChanged!==false
    ||plan.oauthDiscoveryMode!=='disabled'
    ||plan.requiredTunnelVersion!=='0.0.21'
    ||plan.staticMtlsOnly!==true
    ||plan.originalTlsTarget!==false||plan.candidateTlsTarget!==true
    ||plan.candidateYamlIncluded!==false||plan.ownerCredentialsInOutput!==false)
    fail('RC012_TIER_A_PREFLIGHT_PROFILE_UNTRUSTED');
  const witness=await (platform==='linux'?linuxWitnessProbe:windowsWitnessProbe)({profile});
  const keys=['schema','platform','profile','authenticated',
    'controlPlanePollOk','healthzStatus','readyzStatus',
    'ownerConsentGranted','workerGrantIssued',
    'productionServiceEffectAuthorized','mainMcpCutover','changesApplied'];
  if(!exact(witness,keys)
    ||witness.schema!=='rc012-native-activation-witness-status-v1'
    ||witness.platform!==platform||witness.profile!==profile
    ||witness.authenticated!==true||witness.controlPlanePollOk!==true
    ||witness.healthzStatus!==200||witness.readyzStatus!==200
    ||witness.ownerConsentGranted!==false
    ||witness.workerGrantIssued!==false
    ||witness.productionServiceEffectAuthorized!==false
    ||witness.mainMcpCutover!==false||witness.changesApplied!==false)
    fail('RC012_TIER_A_PREFLIGHT_WITNESS_UNVERIFIED');

  // Retain full digests for a future owner-native transaction's consent/compare
  // and do NOT return the private YAML, cert paths, API token or Tunnel ID.
  return Object.freeze({
    schema:NATIVE_TIER_A_PREFLIGHT_SCHEMA,
    platform,profile,sourcePort:plan.sourcePort,protectedPort,
    originalChatBindingSha256:plan.sourceSha256,
    targetChatBindingSha256:plan.candidateSha256,
    originalProfileConfigUntouched:true,
    activeMainRouteBindingVerified:false,
    staticMtlsOnly:true,requiredTunnelClientVersion:plan.requiredTunnelVersion,
    ownerWitnessAuthenticated:true,ownerWitnessHealthzStatus:200,
    ownerWitnessReadyzStatus:200,
    exactSourceAndTargetReadOnlyPlan:true,
    currentChatConnectorVerified:false,
    protectedIngressG01Admitted:false,
    signedReleaseRollbackAdmitted:false,
    ownerConsentGranted:false,workerGrantIssued:false,
    nativePackageApplied:false,mainRouteCutoverApplied:false,
    noChangesApplied:true,
    tierAReady:false,
    blockers:Object.freeze([
      'independentPublisherAndRollbackAdmissionRequired',
      'nativeOwnerConsentRequired',
      'authenticatedCurrentChatIngressRequired',
      'mainChatConnectorCutoverRequired'
    ])
  });
}
