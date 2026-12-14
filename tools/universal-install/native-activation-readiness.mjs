// Shared, source-owned, READ-ONLY installed product activation diagnostic.
// It calls the existing native installer, one owner service, and the pinned
// Tunnel Witness. No new service, Worker grant, publication or privileged effect.
import {createNativeOsAdapter,nativePackageUpgradeImplementationAvailable} from './native-os-adapters.mjs';
import {createNativeLinuxProductionService} from './native-production-systemd.mjs';
import {observeLinuxActivationWitness} from './native-activation-witness.mjs';
import {createNativeWindowsOwnerService} from './native-production-windows.mjs';
import {readInstalledWindowsCanary,inspectWindowsNativeOwnerCanary,WINDOWS_CANARY_ATTESTATION_SCHEMA}
  from './native-owner-runtime-windows.mjs';

export const NATIVE_READINESS_SCHEMA='rc012-native-activation-readiness-v1';
const VERSION=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-dev\.[1-9]\d*)?$/;
const TUNNEL=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const SHA=/^[a-f0-9]{64}$/;
function reason(error,fallback){
  const c=error?.code;
  return typeof c==='string' &&
    /^(?:RC012|UNIVERSAL|RC_NATIVE|NATIVE_CONNECTION|CONNECTION)_([A-Z0-9]+_){1,14}[A-Z0-9]{1,60}$/.test(c)
    ?c:fallback;
}
function validPackage(p,platform){
  return p && typeof p==='object' &&
    [0,1].includes(p.registeredInstallCount) &&
    typeof p.integrityVerified==='boolean' &&
    (p.residualConfigurationRetained===undefined ||
      (platform==='linux' && p.registeredInstallCount===0 &&
        p.residualConfigurationRetained===true)) &&
    SHA.test(p.runtime?.fingerprint??'') &&
    (p.registeredInstallCount===0?p.version===null:
      typeof p.version==='string'&&p.version.length<=64&&VERSION.test(p.version));
}
// These are separate deployment lanes, not interchangeable global blockers.
// No upstream consumer may use the privileged lane to reject a package-only
// install or a non-privileged (client connection) ingress migration. The actual owner
// release, current-chat and J01 proofs must still be observed by their own
// native authorities; this read-only diagnostic cannot issue any of them.
const lane=blockers=>Object.freeze({ready:blockers.length===0,
  blockers:Object.freeze(blockers)});
export function partitionNativeDeploymentReadiness({
  platform,packageIntegrityVerified,nativeCandidateServiceObserved,witnessState
}={}){
  if(!['windows','linux'].includes(platform)||typeof packageIntegrityVerified!=='boolean'
    ||typeof nativeCandidateServiceObserved!=='boolean'
    ||!['VERIFIED','NOT_YET_QUALIFIED','UNVERIFIED'].includes(witnessState))
    throw Object.assign(Error('RC012_READINESS_LANES_INPUT_INVALID'),
      {code:'RC012_READINESS_LANES_INPUT_INVALID'});
  const canary=[];
  if(!packageIntegrityVerified)canary.push('qualifiedNativePackageRequired');
  if(!nativeCandidateServiceObserved)canary.push('ownerCandidateServiceRequired');
  if(witnessState!=='VERIFIED')canary.push('trustedNativeWitnessRequired');
  // No accepted new signed release or exact owner approval is inferred here.
  const implementationBlockers=nativePackageUpgradeImplementationAvailable(platform)
    ?[]:['nativeWindowsUpgradeImplementationRequired'];
  const packageUpgrade=lane([...implementationBlockers,
    'independentPublisherAndRollbackAdmissionRequired','nativeOwnerConsentRequired']);
  const nativeCanary=lane(canary);
  const clientConnection=lane([...canary,
    'independentPublisherAndRollbackAdmissionRequired',
    'nativeOwnerConsentRequired',
    'authenticatedCurrentChatIngressRequired',
    'mainChatConnectorCutoverRequired']);
  const privilegedTools=lane([...clientConnection.blockers,'signedWorkerGrantRequired']);
  return Object.freeze({packageUpgrade,nativeCanary,clientConnection,privilegedTools});
}

/**
 * One cross-OS status; OS-specific adapters are the only observation sources.
 * Optional factories are for isolated, deterministic tests. Production CLI/UI
 * always call this with defaults; no MCP request can supply an observation.
 */
export async function inspectNativeActivationReadiness({
  platform=process.platform==='win32'?'windows':process.platform,
  packageFactory=createNativeOsAdapter,
  linuxServiceFactory=createNativeLinuxProductionService,
  windowsServiceFactory=createNativeWindowsOwnerService,
  windowsCanaryProbe=inspectWindowsNativeOwnerCanary,
  windowsBindingProbe=readInstalledWindowsCanary,
  witnessProbe=observeLinuxActivationWitness
}={}){
  if(!['windows','linux'].includes(platform))
    throw Object.assign(Error('RC012_READINESS_UNSUPPORTED_PLATFORM'),
      {code:'RC012_READINESS_UNSUPPORTED_PLATFORM'});
  let installedVersion=null,packageState='UNKNOWN',packageReason=null;
  let packageIntegrityVerified=false,ownerRuntimeObserved=false;
  let packageEvidenceScope='UNVERIFIED';
  try{
    const p=await packageFactory({platform}).snapshot();
    if(!validPackage(p,platform))throw Error('RC012_READINESS_PACKAGE_SNAPSHOT_UNTRUSTED');
    installedVersion=p.version;
    packageState=p.registeredInstallCount===1?'INSTALLED':
      p.residualConfigurationRetained===true?'REMOVED_CONFIG_RETAINED':'NOT_INSTALLED';
    // Retain the legacy local-adapter boolean for existing read-only lanes.
    // On Windows this is registry/executable version correspondence, not
    // a file-byte scan. On Linux dpkg verifies against its local database,
    // not an independently authenticated publisher/release inventory.
    packageIntegrityVerified=p.registeredInstallCount===1 && p.integrityVerified===true;
    if(p.integrityVerified===true){
      packageEvidenceScope=p.residualConfigurationRetained===true
        ?'LINUX_RETAINED_CONFIGURATION':p.registeredInstallCount===0
          ?'NATIVE_ABSENCE_OBSERVED':platform==='windows'
            ?'WINDOWS_REGISTRATION_VERSION_MATCH':'LINUX_DPKG_VERIFY';
    }
    ownerRuntimeObserved=SHA.test(p.runtime.fingerprint);
  }catch(e){packageReason=reason(e,'RC012_READINESS_PACKAGE_OBSERVATION_UNAVAILABLE');}
  let serviceState=platform==='windows'?'NOT_YET_QUALIFIED':'UNKNOWN';
  let serviceReason=platform==='windows'?'RC012_NATIVE_WINDOWS_PRODUCTION_SERVICE_NOT_QUALIFIED':null;
  let nativeCandidateServiceObserved=false,legacyCoreProtected=false;
  let tunnelProfile=null,witnessState=platform==='windows'?'NOT_YET_QUALIFIED':'UNVERIFIED';
  let witnessReason=platform==='windows'?'RC012_NATIVE_WINDOWS_WITNESS_STATUS_NOT_QUALIFIED':null;
  let windowsOwnerTaskRegistered=false;
  if(platform==='windows'){
    let candidateTaskRunning=false;
    try{
      const task=windowsServiceFactory().read();
      if(task?.scope==='NOT_INSTALLED'&&task.taskRegistered===false){
        serviceState='NOT_INSTALLED';
        serviceReason='RC012_WINDOWS_OWNER_TASK_NOT_REGISTERED';
      }else if(task?.scope==='REGISTERED_DISABLED_INERT'
        &&task.taskRegistered===true&&task.ownerBound===true
        &&task.schedulerRunning===false
        &&task.runtimeVerified===false&&task.changesApplied===false){
        serviceState='REGISTERED_DISABLED_INERT';
        serviceReason='RC012_WINDOWS_OWNER_TASK_DISABLED_PENDING_TRUSTED_ACTIVATION';
        windowsOwnerTaskRegistered=true;
      }else if(task?.scope==='REGISTERED_READ_ONLY_CANARY'
        &&task.taskRegistered===true&&task.ownerBound===true
        &&task.runtimeVerified===false&&task.changesApplied===false){
        serviceState='REGISTERED_READ_ONLY_CANARY';
        serviceReason='RC012_WINDOWS_OWNER_TASK_RUNTIME_NOT_VERIFIED';
        windowsOwnerTaskRegistered=true;
        candidateTaskRunning=task.schedulerRunning===true;
      }else throw Error('RC012_READINESS_WINDOWS_TASK_STATE_UNTRUSTED');
    }catch(error){
      serviceState='UNKNOWN';
      serviceReason=reason(error,'RC012_WINDOWS_OWNER_TASK_OBSERVATION_UNAVAILABLE');
    }
    // A stopped, registered Canary can still be diagnosed without starting it.
    // This pinned binding read has no effects and cannot prove live transport.
    if(windowsOwnerTaskRegistered&&serviceState==='REGISTERED_READ_ONLY_CANARY'
      &&!candidateTaskRunning&&packageIntegrityVerified){
      try{await windowsBindingProbe();}
      catch(error){
        serviceReason=reason(error,'RC012_WINDOWS_CANARY_BINDING_OBSERVATION_UNAVAILABLE');
      }
    }
    // Task registration is NOT sufficient. A single pinned real-process
    // observer composes package source, owner SID, parent launcher, HTTP,
    // pinned mTLS, native Tunnel witness and legacy-route retention.
    if(candidateTaskRunning&&packageIntegrityVerified){
      try{
        const proof=await windowsCanaryProbe();
        if(proof?.schema!==WINDOWS_CANARY_ATTESTATION_SCHEMA
          ||proof.platform!=='windows'
          ||proof.scope!=='OWNER_PINNED_READ_ONLY_CANARY'
          ||proof.installedVersion!==installedVersion
          ||typeof proof.profile!=='string'||!TUNNEL.test(proof.profile)
          ||proof.nativeOwnerProcessVerified!==true
          ||proof.legacyCoreProtected!==true
          ||proof.trustedOwnerTunnelVerified!==true
          ||proof.pinnedPrivateIngressVerified!==true
          ||proof.currentClientConnectionVerified!==false
          ||proof.workerGrantIssued!==false
          ||proof.ownerConsentGranted!==false
          ||proof.mainRouteChanged!==false)
          throw Error('RC_NATIVE_CANARY_ATTESTATION_UNTRUSTED');
        nativeCandidateServiceObserved=true;
        legacyCoreProtected=true;
        tunnelProfile=proof.profile;
        witnessState='VERIFIED';witnessReason=null;
        serviceState='OWNER_PINNED_READ_ONLY_CANARY';serviceReason=null;
      }catch(error){
        witnessState='UNVERIFIED';
        witnessReason=reason(error,'RC012_WINDOWS_NATIVE_CANARY_NOT_QUALIFIED');
        serviceReason=reason(error,'RC012_WINDOWS_NATIVE_CANARY_NOT_QUALIFIED');
      }
    }
  }
  if(platform==='linux'){
    try{
      const s=linuxServiceFactory().read();
      if(!s||!['OWNER_PINNED_READ_ONLY_CANARY',
        'OWNER_PINNED_OPERATIONS_V1'].includes(s.scope) ||
        !Number.isSafeInteger(s.mainPid)||s.mainPid<1 ||
        !Number.isSafeInteger(s.legacyPid)||s.legacyPid<1 ||
        typeof s.tunnelProfile!=='string'||
        !TUNNEL.test(s.tunnelProfile)||['.','..'].includes(s.tunnelProfile))
        throw Error('RC012_READINESS_SERVICE_OBSERVATION_UNTRUSTED');
      serviceState=s.scope;
      tunnelProfile=s.tunnelProfile;
      nativeCandidateServiceObserved=true;
      legacyCoreProtected=true; // read() enforces original legacy service ACTIVE
    }catch(e){serviceReason=reason(e,'RC012_READINESS_SERVICE_OBSERVATION_UNAVAILABLE');}
    // Never choose the first YAML or assume that a Core instance ID is a
    // Tunnel account ID. The trusted installed owner unit pins the selector.
    if(tunnelProfile){
      try{
        const w=await witnessProbe({profile:tunnelProfile});
        if(w?.schema!=='rc012-native-activation-witness-status-v1'
          ||w.platform!=='linux'||w.profile!==tunnelProfile
          ||w.authenticated!==true||w.controlPlanePollOk!==true
          ||w.healthzStatus!==200||w.readyzStatus!==200)
          throw Error('RC012_READINESS_WITNESS_UNTRUSTED');
        witnessState='VERIFIED';
      }catch(e){witnessReason=reason(e,'RC012_READINESS_WITNESS_NOT_VERIFIED');}
    }else witnessReason='RC012_READINESS_TUNNEL_SELECTOR_UNAVAILABLE';
  }
  const readiness=partitionNativeDeploymentReadiness({
    platform,packageIntegrityVerified,nativeCandidateServiceObserved,witnessState
  });
  // Backward compatible aggregate, retained only for old readers.
  // Callers deciding package/route admission MUST use the matching lane.
  const blockers=[...readiness.nativeCanary.blockers,
    ...readiness.packageUpgrade.blockers,'signedWorkerGrantRequired',
    'mainChatConnectorCutoverRequired'];
  return Object.freeze({
    schema:NATIVE_READINESS_SCHEMA,platform,
    installedVersion,packageState,packageIntegrityVerified,packageEvidenceScope,
    fullInstalledPackageIdentityVerified:false,publisherSignatureVerified:false,
    ownerRuntimeObserved,packageReason,
    serviceState,serviceReason,nativeCandidateServiceObserved,windowsOwnerTaskRegistered,
    legacyCoreProtected,tunnelProfile,witnessState,witnessReason,
    nativeHealthObserved:packageIntegrityVerified&&nativeCandidateServiceObserved
      &&witnessState==='VERIFIED',
    productionActivationAuthorized:false,
    ownerConsentGranted:false,signedWorkerGrantVerified:false,
    mainChatCutoverVerified:false,changesApplied:false,
    readiness,blockers:Object.freeze(blockers)
  });
}
