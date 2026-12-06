import test from 'node:test';
import assert from 'node:assert/strict';
import {createWindowsNativeOwnerTunnelObserver} from '../src/windows-native-owner-tunnel-observer.mjs';
const winTest=process.platform==='win32'?test:test.skip;
const stamp=Date.parse('2026-12-06T03:40:00.000Z');
const pin=Object.freeze({
  schema:1,kind:'windows-owner-private-one-tunnel',
  hostId:'rc012-qa-host',profileId:'synthetic-profile',
  ownerSidHash:'a'.repeat(64),expectedExecutablePath:'C:\\Tools\\Tunnel\\tunnel-client.exe',
  expectedExecutableSha256:'b'.repeat(64),expectedClientLeafDerSha256:'c'.repeat(64),
  healthPort:48335
});
function fixture({owner=pin.ownerSidHash,changedPid=false,badHealth=false}={}){
  let count=0;
  const inspectProcess=async()=>({
    schema:1,source:'windows-native-owner-cim-tcp',profileId:pin.profileId,
    pid:changedPid&&count++>0?222:111,startedAtMs:stamp-20000,
    healthPort:pin.healthPort,processOwned:true,socketOwned:true,matchCount:1,
    executablePath:pin.expectedExecutablePath,executableSha256:pin.expectedExecutableSha256
  });
  const fetchImpl=async url=>{
    const data=url.endsWith('/health?details=true')?{
      live:true,ready:true,runtime:{
        started_at:new Date(stamp-20000).toISOString(),
        instance_id:'rc012-synthetic-fixture-instance-12345'
      }
    }:url.endsWith('/health/control-plane')?{
      component:'control-plane',status:'ok',state:'polling',limited:false,
      details:{consecutive_failures:0,
        last_success:new Date(stamp-(badHealth?130000:1000)).toISOString()}
    }:{};
    return new Response(JSON.stringify(data),{status:200});
  };
  return createWindowsNativeOwnerTunnelObserver({
    pin,resolveOwnerSidHash:async()=>owner,hostname:()=>pin.hostId,
    inspectProcess,fetchImpl,now:()=>stamp
  });
}
winTest('accepts a pinned native Windows process with fresh control-plane evidence',async()=>{
  const obs=fixture(),first=await obs.enrollSnapshot();
  assert.equal(first.authenticated,true);
  assert.equal(first.source,'native-tunnel-attestor');
  assert.equal(first.profileId,pin.profileId);
  assert.match(first.tunnelIdHash,/^[a-f0-9]{64}$/);
  const next=await obs.resolveTransportIdentity();
  assert.equal(next.tunnelIdHash,first.tunnelIdHash);
  assert.ok(next.expiresAtMs>stamp);
});
winTest('owner-pinned Windows native observer rejects mismatched host and invalid scope',()=>{
  assert.throws(()=>createWindowsNativeOwnerTunnelObserver({
    pin,hostname:()=> 'different-host',resolveOwnerSidHash:async()=>pin.ownerSidHash
  }),/RC012_WINDOWS_NATIVE_OBSERVER_HOST_MISMATCH/);
  assert.throws(()=>createWindowsNativeOwnerTunnelObserver({
    pin:{...pin,profileId:'../wrong'},hostname:()=>pin.hostId,
    resolveOwnerSidHash:async()=>pin.ownerSidHash
  }),/RC012_WINDOWS_NATIVE_OBSERVER_CONFIGURATION_REQUIRED/);
});
winTest('observer never authenticates before native initialization',async()=>{
  await assert.rejects(fixture().resolveTransportIdentity(),
    /RC012_WINDOWS_NATIVE_OBSERVER_NOT_INITIALIZED/);
});
winTest('owner switch, process drift, and stale control-plane all deny',async()=>{
  await assert.rejects(fixture({owner:'d'.repeat(64)}).enrollSnapshot(),
    /RC012_WINDOWS_NATIVE_OBSERVER_OWNER_CHANGED/);
  await assert.rejects(fixture({changedPid:true}).enrollSnapshot(),
    /RC012_WINDOWS_NATIVE_OBSERVER_PROCESS_CHANGED/);
  await assert.rejects(fixture({badHealth:true}).enrollSnapshot(),
    /NATIVE_TUNNEL_HEALTH_UNVERIFIED/);
});

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const sourceDir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
test('native observer on slow owner hosts preserves bounded PowerShell timeout contract',()=>{
 const files={observer:fs.readFileSync(path.join(sourceDir,'windows-native-owner-tunnel-observer.mjs'),'utf8'),bootstrap:fs.readFileSync(path.join(sourceDir,'rc012-owner-enrolled-no-grant-bootstrap-windows.mjs'),'utf8')};
 assert.match(files.observer,/timeout:15000,windowsHide:true,maxBuffer:4096/);
 assert.match(files.bootstrap,/createWindowsNativeOwnerSessionProvider\(\{snapshotTimeoutMs:10000\}\)/);
 assert.match(files.observer,/if\(before\.pid!==after\.pid\|\|before\.startedAtMs!==after\.startedAtMs\)/);
});
