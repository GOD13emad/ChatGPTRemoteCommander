'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {classifyOwnerNativeRecovery}=require('../packaging/unified/owner-recovery-inspector.cjs');
const {createOwnerAccessBridge}=require('../packaging/unified/owner-access-bridge.cjs');
const source='f32bfa7b8b07680378ac652ab1d7c4bda2669b2a';
const old='0b63e2fe4e0ed6204708eff2698391ca513703fc';
const cfg=head=>JSON.stringify({nativeOwnerService:{schema:'rc012-windows-owner-canary-v1',
  sourceHead:head,tunnelProfile:'chatgpt-remote-commander'},
  sensitiveOtherConfig:'DO_NOT_DISCLOSE'});
const launcher=head=>"$wantHead='"+head+"'\r\n$wantExe='"+'a'.repeat(64)+"'\r\n";
test('realistic orphaned upgrade reports two separate source pins without approval',()=>{
 const o=classifyOwnerNativeRecovery({manifestHead:source,configText:cfg(old),
   pilotLauncherText:launcher(old)});
 assert.deepEqual(o.blockers,[
  'CANARY_SOURCE_PIN_MISMATCH','PRODUCTION_PILOT_SOURCE_PIN_MISMATCH',
  'NATIVE_OWNER_CHANNEL_UNAVAILABLE']);
 assert.equal(o.readOnly,true);
 assert.equal(o.nativeOwnerBound,false);
 assert.equal(o.autoInstallAuthorized,false);
 assert.equal(o.releaseProvenanceVerified,false);
 assert.equal(o.rollbackQualified,false);
 assert.equal(o.mainChatCutover,false);
 assert.equal(JSON.stringify(o).includes('DO_NOT_DISCLOSE'),false);
});
test('matching pins still never count as a live native owner channel',()=>{
 const o=classifyOwnerNativeRecovery({manifestHead:source,configText:cfg(source),
   pilotLauncherText:launcher(source)});
 assert.deepEqual(o.blockers,['NATIVE_OWNER_CHANNEL_UNAVAILABLE']);
 assert.equal(o.nativeOwnerBound,false);
 assert.equal(o.ownerApprovalGranted,false);
});
test('missing malformed source or private files fail closed and never reveal contents',()=>{
 for(const v of [
  {manifestHead:'bad',configText:cfg(old),pilotLauncherText:launcher(old)},
  {manifestHead:source,configText:'{private',pilotLauncherText:launcher(old)},
  {manifestHead:source,configText:cfg(old),pilotLauncherText:'untrusted'},
  {manifestHead:source,configText:cfg(old),pilotLauncherText:launcher(old)+'x'.repeat(70000)}
 ]){
  const q=classifyOwnerNativeRecovery(v);
  assert.equal(q.nativeOwnerBound,false);
  assert.equal(q.autoInstallAuthorized,false);
  assert.ok(q.blockers.length>=1);
 }
});
test('disconnected pinned CLI returns read-only recovery hints instead of a grant',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'rc012-owner-orphan-ui-'));
 const script=path.join(root,'tools','v012-owner-grant-admin-cli-windows.mjs');
 fs.mkdirSync(path.dirname(script),{recursive:true});
 fs.writeFileSync(script,'// trusted pinned owner CLI\n'+'a'.repeat(160));
 const invoked=[];
 try{
  const bridge=createOwnerAccessBridge({platform:'win32',packaged:true,
   coreRoot:root,validateCore:()=>({head:source,files:{
    'tools/v012-owner-grant-admin-cli-windows.mjs':'b'.repeat(64)}}),
   executable:'C:\\Windows\\Remote Commander.exe',
   run:(_exe,args,_options,cb)=>{invoked.push(args[1]);cb(
    Object.assign(Error('owner channel stopped'),{code:1}),'',
    'RC012_WINDOWS_ADMIN_CLIENT_CHANNEL_UNAVAILABLE\n');},
   inspectRecovery:()=>classifyOwnerNativeRecovery({manifestHead:source,
    configText:cfg(old),pilotLauncherText:launcher(old)})});
  const status=await bridge.status();
  assert.equal(status.channelReady,false);
  assert.equal(status.nativeOwnerBound,false);
  assert.equal(status.workerActive,false);
  assert.equal(status.administratorGranted,false);
  assert.deepEqual(status.ownerRecovery.blockers,[
   'CANARY_SOURCE_PIN_MISMATCH','PRODUCTION_PILOT_SOURCE_PIN_MISMATCH',
   'NATIVE_OWNER_CHANNEL_UNAVAILABLE']);
  assert.deepEqual(invoked,['--status']);
  await assert.rejects(bridge.enable(),{code:'RC012_OWNER_ACCESS_NATIVE_OWNER_NOT_BOUND'});
  assert.deepEqual(invoked,['--status','--status']);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
test('Native access package includes offline inspector but cannot execute owner effect',()=>{
 const y=fs.readFileSync(path.join(__dirname,'..','packaging','unified',
  'electron-builder.yml'),'utf8');
 assert.match(y,/^\s+- owner-recovery-inspector[.]cjs$/m);
 const text=fs.readFileSync(path.join(__dirname,'..','packaging','unified',
  'owner-recovery-inspector.cjs'),'utf8');
 for(const word of ['Start-ScheduledTask','Set-Content','WriteAllBytes','signtool sign',
   'Import-Certificate','runAction','--enable-once'])
  assert.equal(text.includes(word),false,word);
});


test('an existing exact one-field Canary rollback remains a distinct recovery hold',()=>{
 const rollback=cfg(old).replace(old,'b'.repeat(40));
 const got=classifyOwnerNativeRecovery({manifestHead:source,configText:cfg(old),
   pilotLauncherText:launcher(old),canaryRollbackText:rollback});
 assert.deepEqual(got.blockers,[
  'CANARY_SOURCE_PIN_MISMATCH','CANARY_ROLLBACK_PREIMAGE_UNRESOLVED',
  'PRODUCTION_PILOT_SOURCE_PIN_MISMATCH','NATIVE_OWNER_CHANNEL_UNAVAILABLE'
 ]);
 assert.equal(got.configurationModified,false);
 assert.equal(got.ownerApprovalGranted,false);
 assert.equal(got.autoInstallAuthorized,false);
 assert.equal(JSON.stringify(got).includes('DO_NOT_DISCLOSE'),false);
});
test('a substituted or malformed Canary rollback cannot be accepted as historical',()=>{
 for(const bad of [cfg(old),'{bad',cfg('c'.repeat(40))+' ']){
   const got=classifyOwnerNativeRecovery({manifestHead:source,
     configText:cfg(old),pilotLauncherText:launcher(old),canaryRollbackText:bad});
   assert.ok(got.blockers.includes('CANARY_ROLLBACK_PREIMAGE_UNVERIFIED'));
   assert.equal(got.nativeOwnerBound,false);
   assert.equal(got.ownerApprovalGranted,false);
 }
});
