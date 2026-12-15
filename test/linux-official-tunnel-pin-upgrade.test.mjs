import test from 'node:test';
import assert from 'node:assert/strict';
import {needsLinuxNativePolkitForTunnelOperation}
  from '../tools/enroll-owner-private-tunnel-linux.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {planLinuxOfficialTunnelPinUpgrade,verifyLinuxOfficialTunnelPinUpgradeFiles,
  migrateLinuxOfficialTunnelPinUpgrade,planLinuxLegacyEmadProfileRebind,
  verifyLinuxLegacyEmadProfileRebindFiles,migrateLinuxLegacyEmadProfileRebind}
  from '../src/linux-private-tunnel-owner-pin.mjs';

const arch={x64:'amd64',arm64:'arm64'}[process.arch];
const release=JSON.parse(fs.readFileSync(new URL('../tools/tunnel-client-pin.json',import.meta.url),'utf8'));
const asset=release.assets['linux-'+arch];
const now=Date.now();
function fixture(root='/home/owner/Commander/tools'){
  const old={schema:1,kind:'linux-owner-private-one-tunnel',
    hostId:'host',profileId:'MMZ',ownerSidHash:'a'.repeat(64),
    expectedExecutablePath:root+'/tunnel-client-v0.0.15-linux-'+arch+'/tunnel-client',
    expectedExecutableSha256:'b'.repeat(64),healthPort:47832,
    expectedClientLeafDerSha256:'c'.repeat(64),enrolledAtMs:now-1000};
  const observed={...old,expectedExecutablePath:root+'/tunnel-client-v'+release.version+'-linux-'+arch+'/tunnel-client',
    expectedExecutableSha256:asset.binarySha256,enrolledAtMs:now};
  return {old,observed,nowMs:now};
}
const linux={skip:process.platform!=='linux'||!arch};
test('same-profile upgrade requires the source-pinned official newer sibling release',linux,()=>{
  const args=fixture();
  assert.deepEqual(planLinuxOfficialTunnelPinUpgrade(args),args.observed);
  const scope={code:'RC012_LINUX_TUNNEL_UPGRADE_SCOPE'};
  for(const patch of [{profileId:'Saeed'},{hostId:'other-host'},{ownerSidHash:'d'.repeat(64)},
    {expectedClientLeafDerSha256:'d'.repeat(64)},{healthPort:47833},
    {expectedExecutableSha256:'d'.repeat(64)},{expectedExecutableSha256:args.old.expectedExecutableSha256},
    {expectedExecutablePath:'/other/tools/tunnel-client-v'+release.version+'-linux-'+arch+'/tunnel-client'},
    {expectedExecutablePath:'/usr/lib/chatgpt-remote-commander/tunnel/tunnel-client'},
    {expectedExecutablePath:args.observed.expectedExecutablePath.replace('/tools/','/tools/../tools/')},
    {enrolledAtMs:now-2000}]){
    assert.throws(()=>planLinuxOfficialTunnelPinUpgrade({...args,observed:{...args.observed,...patch}}),scope);
  }
  for(const v of [release.version,'999.999.999']){
    assert.throws(()=>planLinuxOfficialTunnelPinUpgrade({...args,
      old:{...args.old,expectedExecutablePath:args.old.expectedExecutablePath.replace('0.0.15',v)}}),scope);
  }
});
test('unverified binary set cannot reach owner approval or mutate an existing PIN',linux,async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'rc-official-pin-deny-'));
  try{
    const args=fixture(path.join(root,'tools'));
    const pair=path.join(root,'pair');
    fs.mkdirSync(pair,{mode:0o700});
    for(const name of [args.old.expectedExecutablePath,args.observed.expectedExecutablePath]){
      fs.mkdirSync(path.dirname(name),{recursive:true,mode:0o700});
      fs.writeFileSync(name,Buffer.alloc(10001,1),{mode:0o700});
    }
    fs.writeFileSync(path.join(path.dirname(args.observed.expectedExecutablePath),'cloudflared'),Buffer.alloc(10001,2),{mode:0o700});
    args.old.expectedExecutableSha256=createHash('sha256').update(fs.readFileSync(args.old.expectedExecutablePath)).digest('hex');
    const filename=path.join(pair,'owner-tunnel-trust.json');
    const bytes=JSON.stringify(args.old)+'\n';
    fs.writeFileSync(filename,bytes,{mode:0o600});
    assert.throws(()=>verifyLinuxOfficialTunnelPinUpgradeFiles(args),{code:'RC012_LINUX_TUNNEL_UPGRADE_BINARY_UNTRUSTED'});
    let approvals=0;
    await assert.rejects(migrateLinuxOfficialTunnelPinUpgrade({directory:pair,record:args.observed,expectedOld:args.old,nowMs:now,
      authorizeOwner:async()=>{approvals++;return true},verifyCurrent:async()=>true}),
      {code:'RC012_LINUX_TUNNEL_UPGRADE_BINARY_UNTRUSTED'});
    await assert.rejects(migrateLinuxOfficialTunnelPinUpgrade({directory:pair,record:args.observed,
      expectedOld:{...args.old,enrolledAtMs:args.old.enrolledAtMs-1},nowMs:now,
      authorizeOwner:async()=>{approvals++;return true},verifyCurrent:async()=>true}),
      {code:'RC012_LINUX_TUNNEL_UPGRADE_PREVIOUS_PIN_CHANGED'});
    assert.equal(approvals,0);
    assert.equal(fs.readFileSync(filename,'utf8'),bytes);
    assert.deepEqual(fs.readdirSync(pair),['owner-tunnel-trust.json']);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('only exact native owner rebind and official upstream upgrades select Polkit',()=>{
  for(const op of ['preflight-legacy-emad','apply-legacy-emad',
    'plan-official-binary','migrate-official-binary'])
    assert.equal(needsLinuxNativePolkitForTunnelOperation(op),true,op);
  for(const op of ['enroll-existing','migrate-packaged',undefined,
    'upgrade','--migrate-official-binary','migrate-official-binary-extra'])
    assert.equal(needsLinuxNativePolkitForTunnelOperation(op),false,String(op));
});
test('native binary migration and read-only plan are separate explicit operations',()=>{
  const source=fs.readFileSync(new URL('../tools/enroll-owner-private-tunnel-linux.mjs',import.meta.url),'utf8');
  assert.match(source,/'--plan-official-binary-upgrade':'plan-official-binary'/);
  assert.match(source,/'--migrate-official-binary':'migrate-official-binary'/);
  assert.match(source,/if\(operation==='plan-official-binary'\)\{/);
  assert.match(source,/result=await migrateLinuxOfficialTunnelPinUpgrade/);
  assert.match(source,/expectedOwnerSidHash:ownerSidHash,expectedOsSessionId:seat\.osSessionId/);
  assert.match(source,/The old PIN does not prove a persistent upstream Tunnel identifier/);
  assert.match(source,/NATIVE_OS_POLKIT_OWNER_CONFIRMATION_REQUIRED/);
  assert.match(source,/ownerConsentChannelAvailable:false,readyForLiveMigration:false/);
  assert.match(source,/const protectedOptions=needsLinuxNativePolkitForTunnelOperation\(operation\)/);
  assert.match(source,/authorizeOwner:async\(\)=>owner\.requestConsent\(/);

});

test('the exact historical default owner profile rebind validates one upstream binary upgrade',linux,()=>{
  const input=fixture();
  input.old.profileId='chatgpt-remote-commander';
  input.observed.profileId='Emad';
  assert.deepEqual(planLinuxLegacyEmadProfileRebind(input),input.observed);
  const scope={code:'RC012_LINUX_LEGACY_EMAD_PROFILE_SCOPE'};
  for(const diff of [{profileId:'MMZ'},{hostId:'different-host'},
    {healthPort:47777},{expectedClientLeafDerSha256:'f'.repeat(64)},
    {ownerSidHash:'f'.repeat(64)},{expectedExecutableSha256:'f'.repeat(64)},
    {expectedExecutablePath:'/tmp/tunnel-client-v'+release.version+'-linux-'+arch+'/tunnel-client'},
    {enrolledAtMs:now-3000}]){
    assert.throws(()=>planLinuxLegacyEmadProfileRebind({...input,
      observed:{...input.observed,...diff}}),scope);
  }
  for(const profile of ['Emad','MMZ']){
    assert.throws(()=>planLinuxLegacyEmadProfileRebind({...input,
      old:{...input.old,profileId:profile}}),scope);
  }
  assert.throws(()=>planLinuxLegacyEmadProfileRebind({...input,
    old:{...input.old,expectedExecutablePath:input.old.expectedExecutablePath.replace('0.0.15','0.0.21')}}),scope);
});
test('historical owner rebind rejects fake binary before owner consent and keeps original PIN',linux,async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'rc-emad-rebind-deny-'));
  try{
    const input=fixture(path.join(root,'tools'));
    input.old.profileId='chatgpt-remote-commander';
    input.observed.profileId='Emad';
    const pair=path.join(root,'pair');
    fs.mkdirSync(pair,{mode:0o700});
    const name=path.join(pair,'owner-tunnel-trust.json');
    const bytes=JSON.stringify(input.old)+'\n';
    fs.writeFileSync(name,bytes,{mode:0o600});
    assert.throws(()=>verifyLinuxLegacyEmadProfileRebindFiles(input),
      {code:'RC012_LINUX_TUNNEL_UPGRADE_BINARY_UNTRUSTED'});
    let prompts=0;
    await assert.rejects(migrateLinuxLegacyEmadProfileRebind({
      directory:pair,record:input.observed,expectedOld:input.old,nowMs:now,
      authorizeOwner:async()=>{prompts++;return true;},
      verifyCurrent:async()=>true
    }),{code:'RC012_LINUX_TUNNEL_UPGRADE_BINARY_UNTRUSTED'});
    assert.equal(prompts,0);
    assert.equal(fs.readFileSync(name,'utf8'),bytes);
    assert.deepEqual(fs.readdirSync(pair),['owner-tunnel-trust.json']);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('the only accepted CLI profile rebind uses installed Polkit, old PIN and current process',()=>{
  const source=fs.readFileSync(new URL('../tools/enroll-owner-private-tunnel-linux.mjs',import.meta.url),'utf8');
  assert.match(source,/'--preflight-legacy-emad-rebind':'preflight-legacy-emad'/);
  assert.match(source,/'--apply-legacy-emad-rebind':'apply-legacy-emad'/);
  assert.match(source,/protectedRunner:createLinuxPolkitProtectedRunner\(\)/);
  assert.match(source,/enrolledPin\.profileId!=='chatgpt-remote-commander'/);
  assert.match(source,/enrolledPin\.expectedClientLeafDerSha256!==expectedClientLeafDerSha256/);
  assert.match(source,/result=await migrateLinuxLegacyEmadProfileRebind/);
  assert.match(source,/authorizeOwner:async\(\)=>owner\.requestConsent\(/);
  assert.match(source,/mainChatCutover:false/);
});
