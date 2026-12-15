// Read-only status of the existing owner-enrolled Witness. No owner binding,
// enrollment, grant, service mutation, or cutover is authorized by this probe.
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {assertTrustedLinuxMappedRootExecutable} from '../../src/native-linux-host-owner-identity.mjs';
import {resolveLinuxNativeOwnerWitnessPaths} from '../../src/linux-native-owner-witness-paths.mjs';
import {readLinuxOwnerTunnelPin,resolvePinnedOwnerTunnelDirectory,
  selectOwnerEnrollmentProfile}
  from '../../src/linux-private-tunnel-owner-pin.mjs';
import {createLinuxNativeOwnerSessionProvider}
  from '../../src/native-owner-session-provider-linux.mjs';
import {createLinuxSignedBrokerTransport}
  from '../../src/linux-native-tunnel-broker-client.mjs';

const fail=code=>{throw Object.assign(new Error(code),{code});};

// Only fixed, known broker rejection categories may become CLI diagnostics.
// Never turn an authentication rejection into readiness or retry a denial.
export function activationWitnessFailureCode(error){
  const code=error?.code??error?.message;
  return ['RC012_NATIVE_WITNESS_DENIED','RC012_NATIVE_WITNESS_BUSY',
    'RC012_NATIVE_WITNESS_TIMEOUT'].includes(code)
    ?code:'RC012_ACTIVATION_WITNESS_PROOF_FAILED';
}


// A named installed Witness unit is a socket selector only, not identity.
// The signed broker still pins the exact owner, profile, certificate and PIN.
export function selectActivationWitnessSocket(raw){
  if(typeof raw!=='string'||raw.length>16384||raw.includes('\0'))
    fail('RC012_ACTIVATION_WITNESS_UNIT_UNTRUSTED');
  const lines=raw.trimEnd().split(/\r?\n/);
  const load=lines.filter(x=>x.startsWith('LoadState='));
  const environment=lines.filter(x=>x.startsWith('Environment='));
  if(lines.length!==2||load.length!==1||environment.length!==1)
    fail('RC012_ACTIVATION_WITNESS_UNIT_UNTRUSTED');
  if(load[0]==='LoadState=not-found'&&environment[0]==='Environment=')return undefined;
  if(load[0]!=='LoadState=loaded')fail('RC012_ACTIVATION_WITNESS_UNIT_UNTRUSTED');
  const entries=environment[0].slice('Environment='.length).split(/\s+/);
  const matches=entries.filter(x=>x.startsWith('RC012_OWNER_WITNESS_SOCKET_PATH='));
  if(matches.length===0&&!environment[0].includes('RC012_OWNER_WITNESS_SOCKET_PATH'))return undefined;
  if(matches.length!==1||environment[0].split('RC012_OWNER_WITNESS_SOCKET_PATH').length!==2
    ||!entries.includes('RC012_NATIVE_BROKER_SCOPE=READ_ONLY_OWNER_WITNESS'))
    fail('RC012_ACTIVATION_WITNESS_UNIT_UNTRUSTED');
  const selected=matches[0].slice('RC012_OWNER_WITNESS_SOCKET_PATH='.length);
  if(!/^\/run\/user\/[1-9][0-9]*\/rc012-[A-Za-z0-9][A-Za-z0-9_-]{0,62}-witness\/proof\.sock$/.test(selected))
    fail('RC012_ACTIVATION_WITNESS_UNIT_UNTRUSTED');
  return selected;
}
function discoverActivationWitnessSocket(profile){
  // Only the exact enrolled profile selects a unit; never read a caller path.
  if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/.test(profile))
    fail('RC012_ACTIVATION_WITNESS_UNIT_UNTRUSTED');
  const executable='/usr/bin/systemctl';
  // Preserve the historical default path on hosts without a user manager.
  try{assertTrustedLinuxMappedRootExecutable(executable);}catch{return undefined;}
  const result=spawnSync(executable,['--user','show','--property=LoadState',
    '--property=Environment','--no-pager','--','rc012-native-witness-'+profile+'.service'],
    {encoding:'utf8',timeout:4000,maxBuffer:16384,windowsHide:true,shell:false});
  if(result.error||result.signal||result.status!==0)return undefined;
  return selectActivationWitnessSocket(result.stdout);
}
export async function observeLinuxActivationWitness({profile}={}){
  if(process.platform!=='linux')fail('RC012_ACTIVATION_WITNESS_PLATFORM_INVALID');
  const uid=process.getuid(),home=os.userInfo().homedir;
  // The target may be a fresh owner with no enrollment/config directories.
  // Never surface raw filesystem exceptions or pretend missing PINs are ready.
  let selected,directory,pin;
  try{
    selected=selectOwnerEnrollmentProfile({home,requested:profile,ownerUid:uid});
    directory=resolvePinnedOwnerTunnelDirectory({home,profile:selected,ownerUid:uid});
    pin=readLinuxOwnerTunnelPin({directory,ownerUid:uid});
  }catch(error){
    const code=error?.code;
    if(typeof code==='string'&&/^(?:RC012_OWNER_WITNESS|RC012_OWNER_PAIR|RC012_SELECTED_OWNER_TUNNEL|RC012_NATIVE_WITNESS)_[A-Z0-9_]{1,80}$/.test(code))
      fail(code);
    fail('RC012_OWNER_WITNESS_PIN_UNAVAILABLE');
  }
  if(pin.profileId!==selected)fail('RC012_ACTIVATION_WITNESS_PROFILE_MISMATCH');
  const paths=resolveLinuxNativeOwnerWitnessPaths({
    home,uid,profile:pin.profileId,socketPath:discoverActivationWitnessSocket(pin.profileId)
  });
  const owner=createLinuxNativeOwnerSessionProvider({ownerIdentityMode:'host-uid-v2'});
  const ownerHash=await owner.resolveOwnerSidHash();
  if(pin.ownerSidHash!==ownerHash)
    fail('RC012_ACTIVATION_WITNESS_OWNER_MISMATCH');
  let proof;
  try{
    const transport=await createLinuxSignedBrokerTransport({
      hostId:pin.hostId,profileId:pin.profileId,expectedOwnerSidHash:ownerHash,
      expectedClientLeafDerSha256:pin.expectedClientLeafDerSha256,
      expectedExecutableSha256:pin.expectedExecutableSha256,
      pinFile:path.join(directory,'owner-tunnel-trust.json'),...paths,
      resolveOwnerSidHash:owner.resolveOwnerSidHash
    });
    proof=await transport.resolveTransportIdentity();
  }catch(error){fail(activationWitnessFailureCode(error));}
  if(proof.authenticated!==true||proof.controlPlanePollOk!==true
    ||proof.healthzStatus!==200||proof.readyzStatus!==200
    ||proof.profileId!==pin.profileId||proof.ownerSidHash!==ownerHash)
    fail('RC012_ACTIVATION_WITNESS_NOT_READY');
  return Object.freeze({schema:'rc012-native-activation-witness-status-v1',
    platform:'linux',profile:pin.profileId,authenticated:true,controlPlanePollOk:true,
    healthzStatus:200,readyzStatus:200,ownerConsentGranted:false,
    workerGrantIssued:false,productionServiceEffectAuthorized:false,
    mainMcpCutover:false,changesApplied:false});
}
