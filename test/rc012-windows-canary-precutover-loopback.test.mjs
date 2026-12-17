import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectWindowsNativeOwnerCanary}
  from '../tools/universal-install/native-owner-runtime-windows.mjs';

const binding=Object.freeze({
  schema:'rc-native-owner-canary-installed-binding-v1',
  platform:'windows',profile:'chatgpt-remote-commander',
  configSha256:'b'.repeat(64),sourceHead:'a'.repeat(40),
  corePort:53201,protectedPort:53202
});
const task=Object.freeze({
  scope:'REGISTERED_READ_ONLY_CANARY',taskRegistered:true,
  ownerBound:true,schedulerRunning:true,runtimeVerified:false,
  changesApplied:false
});
const processEvidence=Object.freeze({
  schema:'rc-native-owner-process-observation-v1',
  pid:35001,startedAtMs:1730000000000
});
const main=Object.freeze({profilePresent:true,valid:true,tls:false,port:47831});
const canary=Object.freeze({
  ok:true,version:'0.12.0-dev.158',configSha256:binding.configSha256,
  instance:{profile:'default',isolated:true},
  privilegedLegacyHttpQuarantined:true,
  access:{configuredTier:'STANDARD',fullAccessActive:false},
  protectedIngress:{required:true,wired:true,ready:false}
});
const old=Object.freeze({
  ok:true,version:'0.11.0-dev.23',privilegedLegacyHttpQuarantined:false
});
function fixture({legacy=main,sourcePort=47831,protectedPort=53202,
  authenticated=true,serverPinned=true,sourceUntouched=true,
  sourceAuthenticated=true}={}){
  const called=[];
  return {called,
    readTask:()=>task,
    readProfile:async()=>binding,
    observeProcess:async()=>processEvidence,
    readMainTunnelBinding:()=>legacy,
    qualifyTransport:async params=>{
      called.push(params);
      return {
        schema:'rc-native-connection-status-v1',platform:'windows',
        profile:'chatgpt-remote-commander',
        sourcePort,protectedPort,
        oldProfileUntouched:sourceUntouched,
        exactStaticMtlsTargetPlanned:true,
        ownerPairTlsServerPinned:serverPinned,
        pinnedPrivateMcpStatusAuthenticated:authenticated,
        ownerNativeTunnelWitnessAuthenticated:true,
        authenticatedCurrentChatConnectorVerified:false,
        mainChatCutoverVerified:false,noChangesApplied:true
      };
    },
    inspectCanaryIngress:async({protectedPort:requestedPort})=>({
      schema:'rc-native-connection-ingress-v1',platform:'windows',
      profile:'chatgpt-remote-commander',protectedPort:requestedPort,
      readOnlyPrivateStatusVerified:true,
      authenticatedOwnerPair:requestedPort===sourcePort?sourceAuthenticated:true,
      localPinnedTlsServerVerified:true,
      authenticatedCurrentChatConnectorVerified:false,
      ownerConsentGranted:false,workerGrantIssued:false,
      hostToolExecuted:false,mainRouteChanged:false,
      mainChatCutoverVerified:false,connectionReady:false
    }),
    readHealth:async port=>port===53201?canary:port===47831?old:null
  };
}

test('precutover Canary admits legacy loopback HTTP only alongside separately authenticated Native HTTPS',
  {skip:process.platform!=='win32'},async()=>{
    const opt=fixture();
    const result=await inspectWindowsNativeOwnerCanary(opt);
    assert.equal(result.schema,'rc-native-owner-canary-attestation-v1');
    assert.equal(result.nativeOwnerProcessVerified,true);
    assert.equal(result.legacyCoreProtected,true);
    assert.equal(result.pinnedPrivateIngressVerified,true);
    assert.equal(result.currentClientConnectionVerified,false);
    assert.equal(result.workerGrantIssued,false);
    assert.equal(result.mainRouteChanged,false);
    assert.equal(result.ownerConsentGranted,false);
    assert.equal(opt.called.length,1);
    assert.deepEqual(opt.called[0],{
      profile:binding.profile,protectedPort:binding.protectedPort,
      platform:'windows'
    });
});

test('precutover Canary refuses unbound legacy, changed source port and missing Native mTLS',
  {skip:process.platform!=='win32'},async()=>{
    for(const opt of [
      fixture({legacy:{...main,valid:false}}),
      fixture({legacy:{...main,tls:'unqualified'}}),
      fixture({legacy:{...main,tls:true},sourceAuthenticated:false}),
      fixture({legacy:{...main,port:53202}}),
      fixture({legacy:{...main,port:47832}}),
      fixture({sourcePort:47832}),
      fixture({protectedPort:47831}),
      fixture({authenticated:false}),
      fixture({serverPinned:false}),
      fixture({sourceUntouched:false})
    ]){
      await assert.rejects(inspectWindowsNativeOwnerCanary(opt),{
        code:/^RC_NATIVE_CANARY_(?:MAIN_TUNNEL_UNTRUSTED|TRANSPORT_NOT_QUALIFIED|SECURE_SOURCE_NOT_QUALIFIED)$/
      });
    }
});

test('existing pinned HTTPS main may be verified independently of the isolated HTTPS Canary',
 {skip:process.platform!=='win32'},async()=>{
  const options=fixture({
    legacy:{...main,tls:true,port:53198},
    sourcePort:53198,sourceAuthenticated:true
  });
  const observed=await inspectWindowsNativeOwnerCanary(options);
  assert.equal(observed.nativeOwnerProcessVerified,true);
  assert.equal(observed.pinnedPrivateIngressVerified,true);
  assert.equal(observed.mainRouteChanged,false);
  assert.equal(observed.workerGrantIssued,false);
  assert.equal(observed.currentClientConnectionVerified,false);
});
