import test from 'node:test';
import {execFileSync} from 'node:child_process';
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
function fixture({owner=pin.ownerSidHash,changedPid=false,badHealth=false,listenerAddresses=['127.0.0.1'],
  processPid=111,processStartedAtMs=stamp-20000,clientInstanceId='rc012-synthetic-fixture-instance-12345',
  selectedPin=pin}={}){
  let count=0;
  const inspectProcess=async()=>({
    schema:1,source:'windows-native-owner-cim-tcp',profileId:selectedPin.profileId,
    pid:changedPid&&count++>0?222:processPid,startedAtMs:processStartedAtMs,
    healthPort:selectedPin.healthPort,processOwned:true,socketOwned:true,matchCount:1,
    listenerAddresses,
    executablePath:selectedPin.expectedExecutablePath,executableSha256:selectedPin.expectedExecutableSha256
  });
  const fetchImpl=async url=>{
    const data=url.endsWith('/health?details=true')?{
      live:true,ready:true,runtime:{
        started_at:new Date(processStartedAtMs).toISOString(),
        instance_id:clientInstanceId
      }
    }:url.endsWith('/health/control-plane')?{
      component:'control-plane',status:'ok',state:'polling',limited:false,
      details:{consecutive_failures:0,
        last_success:new Date(stamp-(badHealth?130000:1000)).toISOString()}
    }:{};
    return new Response(JSON.stringify(data),{status:200});
  };
  return createWindowsNativeOwnerTunnelObserver({
    pin:selectedPin,resolveOwnerSidHash:async()=>owner,hostname:()=>selectedPin.hostId,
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
winTest('durable owner pair identity survives a freshly attested Tunnel restart',async()=>{
  const original=await fixture().enrollSnapshot();
  const restarted=await fixture({processPid:2222,
    processStartedAtMs:stamp-8000,
    clientInstanceId:'rc012-synthetic-fixture-instance-67890'}).enrollSnapshot();
  assert.equal(restarted.tunnelIdHash,original.tunnelIdHash);
  assert.equal(restarted.authenticated,true);
  // A changed PID *during* any single proof is still refused. Persistence
  // never substitutes for the native socket and owner-process checks.
  await assert.rejects(fixture({changedPid:true}).enrollSnapshot(),
    /RC012_WINDOWS_NATIVE_OBSERVER_PROCESS_CHANGED/);
});
winTest('pinned certificate, executable and owner rotation changes durable pair identity',async()=>{
  const original=await fixture().enrollSnapshot();
  for(const rotated of [
    {...pin,expectedClientLeafDerSha256:'d'.repeat(64)},
    {...pin,expectedExecutableSha256:'e'.repeat(64)},
    {...pin,ownerSidHash:'f'.repeat(64)}
  ]){
    const newPair=await fixture({selectedPin:rotated,
      owner:rotated.ownerSidHash}).enrollSnapshot();
    assert.notEqual(newPair.tunnelIdHash,original.tunnelIdHash);
  }
});
winTest('rejects wildcard or extra listeners on the owner health port',async()=>{
  for(const addresses of [
    ['127.0.0.1','0.0.0.0'],
    ['127.0.0.1','::'],
    ['0.0.0.0'],
    ['::']
  ]){
    await assert.rejects(fixture({listenerAddresses:addresses}).enrollSnapshot(),
      /RC012_WINDOWS_NATIVE_OBSERVER_PROCESS_MISMATCH/);
  }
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
winTest('Windows PowerShell process observer rejects every non-loopback listener on the health port',()=>{
 const helperPath=path.resolve(sourceDir,'..','tools','inspect-owner-tunnel-process-windows.ps1');
 const command=[
  "$ErrorActionPreference='Stop'",
  `$helper=${JSON.stringify(helperPath)}`,
  "$script:OwnerSid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value",
  "function Get-CimInstance { [CmdletBinding()] param([string]$ClassName,[string]$Filter) [pscustomobject]@{ProcessId=123;CommandLine='tunnel-client.exe run --profile synthetic-profile';ExecutablePath='C:\\fake\\tunnel-client.exe';CreationDate=[datetime]::UtcNow} }",
  "function Invoke-CimMethod { [CmdletBinding()] param($InputObject,[string]$MethodName) [pscustomobject]@{ReturnValue=0;Sid=$script:OwnerSid} }",
  "function Get-NetTCPConnection { [CmdletBinding()] param([string]$State,[int]$LocalPort) return $script:FakeListeners }",
  "function Get-Item { [CmdletBinding()] param([string]$LiteralPath) [pscustomobject]@{PSIsContainer=$false;Attributes=[IO.FileAttributes]::Normal;FullName=$LiteralPath} }",
  "function Get-FileHash { [CmdletBinding()] param([string]$LiteralPath,[string]$Algorithm) [pscustomobject]@{Hash=('a'*64)} }",
  "$script:FakeListeners=@([pscustomobject]@{LocalAddress='127.0.0.1';OwningProcess=123})",
  "$good=. $helper -Profile 'synthetic-profile' -HealthPort 48335",
  "$record=$good | ConvertFrom-Json",
  "if($record.listenerAddresses.Count -ne 1 -or $record.listenerAddresses[0] -ne '127.0.0.1'){throw 'LOOPBACK_ACCEPTANCE_FAILED'}",
  "foreach($address in @('0.0.0.0','::')) {",
  " $script:FakeListeners=@([pscustomobject]@{LocalAddress='127.0.0.1';OwningProcess=123},[pscustomobject]@{LocalAddress=$address;OwningProcess=123})",
  " $denied=$false",
  " try { $null=. $helper -Profile 'synthetic-profile' -HealthPort 48335 } catch { $denied=$_.Exception.Message -like '*RC012_WINDOWS_TUNNEL_HEALTH_SOCKET_NOT_PINN*' }",
  " if(-not $denied){throw 'WILDCARD_LISTENER_ACCEPTED'}",
  " $script:FakeListeners=@([pscustomobject]@{LocalAddress=$address;OwningProcess=123})",
  " $denied=$false",
  " try { $null=. $helper -Profile 'synthetic-profile' -HealthPort 48335 } catch { $denied=$_.Exception.Message -like '*RC012_WINDOWS_TUNNEL_HEALTH_SOCKET_NOT_PINN*' }",
  " if(-not $denied){throw 'WILDCARD_ONLY_LISTENER_ACCEPTED'}",
  "}",
  "Write-Output 'WINDOWS_LOOPBACK_LISTENER_SCOPE_PASS'"
 ].join("\n");
 const output=execFileSync('C:\\Program Files\\PowerShell\\7\\pwsh.exe',
  ['-NoLogo','-NoProfile','-NonInteractive','-Command',command],
  {encoding:'utf8',timeout:15000,windowsHide:true,maxBuffer:4096});
 assert.match(output,/WINDOWS_LOOPBACK_LISTENER_SCOPE_PASS/);
});
test('native observer on slow owner hosts preserves bounded PowerShell timeout contract',()=>{
 const files={observer:fs.readFileSync(path.join(sourceDir,'windows-native-owner-tunnel-observer.mjs'),'utf8'),bootstrap:fs.readFileSync(path.join(sourceDir,'rc012-owner-enrolled-no-grant-bootstrap-windows.mjs'),'utf8')};
 assert.match(files.observer,/timeout:15000,windowsHide:true,maxBuffer:4096/);
 assert.match(files.bootstrap,/createWindowsNativeOwnerSessionProvider\(\{snapshotTimeoutMs:10000\}\)/);
 assert.match(files.observer,/if\(before\.pid!==after\.pid\|\|before\.startedAtMs!==after\.startedAtMs\)/);
 const helper=fs.readFileSync(path.resolve(sourceDir,'..','tools','inspect-owner-tunnel-process-windows.ps1'),'utf8');
 assert.ok(helper.includes('Get-NetTCPConnection -State Listen -LocalPort $HealthPort -ErrorAction Stop'));
 assert.ok(helper.includes('if($tcp.Count -ne 1)'));
 assert.ok(helper.includes('listenerAddresses=@($listenerAddresses)'));
 assert.equal(helper.includes("Where-Object {$_.LocalAddress -eq '127.0.0.1'}"),false);
});
