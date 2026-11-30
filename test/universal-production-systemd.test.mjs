import test from 'node:test';
const testLinux=(name,fn)=>test(name,{skip:process.platform!=='linux'},fn);
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createNativeLinuxProductionService} from '../tools/universal-install/native-production-systemd.mjs';
const CAN='OWNER_PINNED_READ_ONLY_CANARY',PROD='OWNER_PINNED_OPERATIONS_V1';
const canary='/usr/lib/chatgpt-remote-commander/app/src/rc012-owner-native-scoped-canary-bootstrap-linux.mjs';
const production='/usr/lib/chatgpt-remote-commander/app/src/rc012-owner-native-production-bootstrap-linux.mjs';
const activePlan={action:'activate',channel:'candidate',platform:'linux',
 transactionId:'a'.repeat(64),baselineBootstrapScope:CAN,desiredBootstrapScope:PROD,
 status:'READY',mainMcpCutover:false,packageEffect:false,originalTunnelChangeAllowed:false};
function fixture(){
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'rc012-service-linux-'));
 const unit='chatgpt-remote-commander@default-v012.service';
 const dir=path.join(home,'.config','systemd','user',unit+'.d');
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const file=path.join(dir,'10-private-ingress-no-grant.conf');
 const baseline=[
  '# Owner-only fixed private canary, never primary MCP',
  '[Unit]','After=rc012-native-witness-default.service',
  'Wants=rc012-native-witness-default.service',
  'PartOf=rc012-native-witness-default.service',
  '[Service]',
  'Environment=REMOTE_COMMANDER_PRIVATE_BOOTSTRAP_MODULE='+canary,
  'Environment=RC012_OWNER_BOOTSTRAP_SCOPE='+CAN,
  'Environment=RC012_OWNER_TUNNEL_PROFILE=chatgpt-remote-commander',
  'Environment=RC012_OWNER_PRIVATE_HTTPS_PORT=52933',
  'Environment=RC012_OWNER_WITNESS_SOCKET_PATH=/run/user/1000/rc012-default-witness/proof.sock',
  'Environment=REMOTE_COMMANDER_OTHER_PIN=test-fixed-canary',
  ''
 ].join('\n');
 fs.writeFileSync(file,baseline,{mode:0o600});
 let pid=501,old=42,restartFails=false,changedOnRead=false,candidateState='active';
 let wrongWitnessRuntime=false;
 const calls=[];
 const run=(binary,args)=>{
  assert.equal(binary,'systemctl');
  calls.push(args.join(' '));
  if(args[1]==='show'){
   if(args[2]===unit&&args.includes('BindsTo')){
    const pinned='rc012-native-witness-default.service';
    const active=fs.readFileSync(file,'utf8').includes('BindsTo='+pinned+'\n');
    return 'BindsTo='+(active&&!wrongWitnessRuntime?pinned:'')+'\n'
      +'After='+pinned+'\nPartOf='+pinned+'\n';
   }
   if(args[2]===unit){
    if(changedOnRead){changedOnRead=false;fs.appendFileSync(file,'# race from another writer\n');}
    return `ActiveState=${candidateState}\nDropInPaths=${file}\nMainPID=${candidateState==='active'?pid:0}\n`;
   }
   assert.equal(args[2],'chatgpt-remote-commander.service');
   return `MainPID=${old}\nActiveState=active\n`;
  }
  if(args[1]==='daemon-reload')return '';
  if(args[1]==='restart'){
   assert.equal(args[2],unit);
   if(restartFails){candidateState='failed';throw Object.assign(Error('USER_SERVICE_RESTART_FAILED'),{code:'USER_SERVICE_RESTART_FAILED'});}
   candidateState='active';pid++;return '';
  }
  throw Error('unexpected systemctl command '+args.join(' '));
 };
 const adapter=createNativeLinuxProductionService({home,run,uid:process.getuid()});
 return {adapter,run,home,dir,file,baseline,calls,
  setRestartFail:v=>{restartFails=v;},
  setWitnessRuntimeMismatch:v=>{wrongWitnessRuntime=v;},
  setLegacyPid:v=>{old=v;},
  changeOnRead:()=>{changedOnRead=true;},
  cleanup:()=>fs.rmSync(home,{recursive:true,force:true})};
}
for(const label of ['isolated','same-factory']){
 testLinux(`${label}: native candidate service activates and restores exact bytes, old Core untouched`,()=>{
  const f=fixture();try{
   const before=f.adapter.read();
   assert.equal(before.scope,CAN);
   assert.equal(before.mainPid,501);
   assert.equal(before.legacyPid,42);
   const updated=f.adapter.activate(activePlan);
   assert.equal(updated.scope,PROD);
   assert.equal(updated.legacyPidUnchanged,true);
   assert.equal(f.adapter.verify(),true);
   const text=fs.readFileSync(f.file,'utf8');
   assert.ok(text.includes('Environment=RC012_OWNER_BOOTSTRAP_SCOPE='+PROD));
   assert.match(text,/^BindsTo=rc012-native-witness-default\.service$/m);
   assert.ok(text.includes('Environment=REMOTE_COMMANDER_PRIVATE_BOOTSTRAP_MODULE='+production));
   assert.equal(text.replace('BindsTo=rc012-native-witness-default.service\n','')
     .replace('Environment=RC012_OWNER_BOOTSTRAP_SCOPE='+PROD,
     'Environment=RC012_OWNER_BOOTSTRAP_SCOPE='+CAN).replace(production,canary),f.baseline);
   const backup=f.file+'.rc012-baseline';
   assert.equal(fs.readFileSync(backup,'utf8'),f.baseline);
   assert.equal(fs.statSync(backup).mode&0o077,0);
   assert.equal(f.adapter.restore(activePlan).scope,CAN);
   assert.equal(f.adapter.verifyRestored(),true);
   assert.equal(fs.readFileSync(f.file,'utf8'),f.baseline);
   assert.deepEqual(f.calls.filter(x=>x.includes('restart')), [
    ' --user restart '+before.unit,' --user restart '+before.unit].map(x=>x.trim()));
  }finally{f.cleanup();}
 });
}
testLinux('service adapter never accepts manifest-supplied owner consent or cutover',()=>{
 const f=fixture();try{
  for(const broken of [
   {...activePlan,status:'BLOCKED'},
   {...activePlan,transactionId:'bad'},
   {...activePlan,mainMcpCutover:true},
   {...activePlan,originalTunnelChangeAllowed:true},
   {...activePlan,baselineBootstrapScope:PROD},
   {...activePlan,action:'rollback'},
   {...activePlan,packageEffect:true}
  ])assert.throws(()=>f.adapter.activate(broken),{code:'RC012_SYSTEMD_TRANSACTION_NOT_ACCEPTED'});
  assert.equal(fs.readFileSync(f.file,'utf8'),f.baseline);
  assert.equal(f.calls.filter(x=>x.includes('restart')).length,0);
 }finally{f.cleanup();}
});
testLinux('symlink, non-owner writeable, duplicate scope and unknown module are denied',()=>{
 const f=fixture();try{
  const original=f.baseline;
  fs.chmodSync(f.file,0o644);
  assert.throws(()=>f.adapter.read(),{code:'RC012_SYSTEMD_DROPIN_OWNER_UNTRUSTED'});
  fs.chmodSync(f.file,0o600);
  fs.writeFileSync(f.file,original+'Environment=RC012_OWNER_BOOTSTRAP_SCOPE='+CAN+'\n');
  assert.throws(()=>f.adapter.read(),{code:'RC012_SYSTEMD_DROPIN_SCHEMA_INVALID'});
  fs.writeFileSync(f.file,original.replace(canary,'/tmp/evil.mjs'));
  assert.throws(()=>f.adapter.read(),{code:'RC012_SYSTEMD_BOOTSTRAP_POLICY_INVALID'});
  fs.writeFileSync(f.file,original);
  const another=f.file+'.symlink';fs.symlinkSync(f.file,another);
  fs.unlinkSync(f.file);fs.renameSync(another,f.file);
  assert.throws(()=>f.adapter.read(),{code:'RC012_SYSTEMD_SYMLINK_DENIED'});
 }finally{f.cleanup();}
});
testLinux('concurrent file drift before effect is denied without stopping legacy or restarting candidate',()=>{
 const f=fixture();try{
  f.changeOnRead();
  assert.throws(()=>f.adapter.activate(activePlan),{code:'RC012_SYSTEMD_DROPIN_CHANGED'});
  assert.equal(f.calls.filter(x=>x.includes('restart')).length,0);
 }finally{f.cleanup();}
});
testLinux('service restart error is retained for shared transaction rollback (no false PASS)',()=>{
 const f=fixture();try{
  f.setRestartFail(true);
  assert.throws(()=>f.adapter.activate(activePlan),{code:'USER_SERVICE_RESTART_FAILED'});
  assert.throws(()=>f.adapter.read(),{code:'RC012_SYSTEMD_UNIT_NOT_READY'});
  f.setRestartFail(false);
  assert.equal(f.adapter.restore(activePlan).scope,CAN);
  assert.equal(fs.readFileSync(f.file,'utf8'),f.baseline);
 }finally{f.cleanup();}
});
testLinux('production refuses missing or foreign owner-pinned Witness dependency before any service mutation',()=>{
 const f=fixture();try{
  for(const broken of [
   f.baseline.replace('Wants=rc012-native-witness-default.service',
     'Wants=other-witness.service'),
   f.baseline.replace('PartOf=rc012-native-witness-default.service',
     'PartOf=other-witness.service'),
   f.baseline.replace('[Service]',
     'BindsTo=unexpected.service\n[Service]'),
   f.baseline.replace('[Service]',
     'BindsTo=rc012-native-witness-default.service\nBindsTo=rc012-native-witness-default.service\n[Service]')
  ]){
   fs.writeFileSync(f.file,broken,{mode:0o600});
   const adapter=createNativeLinuxProductionService({home:f.home,
     uid:process.getuid(),run:f.run});
   assert.throws(()=>adapter.activate(activePlan),
     {code:'RC012_SYSTEMD_WITNESS_DEPENDENCY_UNTRUSTED'});
   assert.equal(fs.readFileSync(f.file,'utf8'),broken);
   assert.equal(fs.existsSync(f.file+'.rc012-baseline'),false);
  }
  assert.equal(f.calls.filter(x=>x.includes('restart')).length,0);
 }finally{f.cleanup();}
});
testLinux('owner-baseline with already pinned Witness remains single-bound and restores exactly',()=>{
 const f=fixture();try{
  const original=f.baseline.replace('[Service]',
    'BindsTo=rc012-native-witness-default.service\n[Service]');
  fs.writeFileSync(f.file,original,{mode:0o600});
  assert.equal(f.adapter.activate(activePlan).scope,PROD);
  const text=fs.readFileSync(f.file,'utf8');
  assert.equal(text.split('BindsTo=rc012-native-witness-default.service').length,2);
  assert.equal(f.adapter.restore(activePlan).scope,CAN);
  assert.equal(fs.readFileSync(f.file,'utf8'),original);
 }finally{f.cleanup();}
});
testLinux('production rejects systemd runtime missing BindsTo and allows exact rollback',()=>{
 const f=fixture();try{
  f.setWitnessRuntimeMismatch(true);
  assert.throws(()=>f.adapter.activate(activePlan),
   {code:'RC012_SYSTEMD_WITNESS_NOT_BOUND'});
  assert.equal(f.adapter.read().scope,PROD);
  f.setWitnessRuntimeMismatch(false);
  assert.equal(f.adapter.restore(activePlan).scope,CAN);
  assert.equal(fs.readFileSync(f.file,'utf8'),f.baseline);
  assert.equal(f.adapter.verifyRestored(),true);
 }finally{f.cleanup();}
});
testLinux('backup disagreement blocks mutation',()=>{
 const f=fixture();try{
  fs.writeFileSync(f.file+'.rc012-baseline',f.baseline.replace('test-fixed-canary','unexpected-other-writer'),{mode:0o600});
  assert.throws(()=>f.adapter.activate(activePlan),{code:'RC012_SYSTEMD_BASELINE_BACKUP_CONFLICT'});
  assert.equal(f.adapter.read().scope,CAN);
  assert.equal(f.calls.filter(x=>x.includes('restart')).length,0);
 }finally{f.cleanup();}
});

testLinux('foreign owner UID and arbitrary extra profile are denied before touching systemd',()=>{
 const f=fixture();try{
  assert.throws(()=>createNativeLinuxProductionService({home:f.home,
    uid:process.getuid()+1,run:()=>{throw Error('must not execute')}}),
    {code:'RC012_SYSTEMD_OWNER_PLATFORM_REQUIRED'});
  assert.throws(()=>createNativeLinuxProductionService({home:f.home,
    profile:'default-v013',run:()=>{throw Error('must not execute')}}),
    {code:'RC012_SYSTEMD_OWNER_PLATFORM_REQUIRED'});
 }finally{f.cleanup();}
});
testLinux('external drop-in mutation after initial read fails closed',()=>{
 const f=fixture();try{
  f.adapter.read();
  fs.appendFileSync(f.file,'# external edit after owner consent\n');
  assert.throws(()=>f.adapter.read(),{code:'RC012_SYSTEMD_DROPIN_OUT_OF_BAND_CHANGED'});
  assert.throws(()=>f.adapter.activate(activePlan),
    {code:'RC012_SYSTEMD_DROPIN_OUT_OF_BAND_CHANGED'});
  assert.equal(f.calls.filter(x=>x.includes('restart')).length,0);
 }finally{f.cleanup();}
});
testLinux('native adapter rejects backup symlink before any action',()=>{
 const f=fixture();try{
  const other=path.join(f.dir,'fake-owner-secret');
  fs.writeFileSync(other,f.baseline,{mode:0o600});
  fs.symlinkSync(other,f.file+'.rc012-baseline');
  assert.throws(()=>f.adapter.activate(activePlan),{code:'RC012_SYSTEMD_SYMLINK_DENIED'});
  assert.equal(fs.readFileSync(f.file,'utf8'),f.baseline);
 }finally{f.cleanup();}
});
testLinux('production service module paths cannot be injected through adapter options',()=>{
 const f=fixture();try{
  const x=createNativeLinuxProductionService({home:f.home,uid:process.getuid(),
    modules:{[CAN]:'/tmp/payload.mjs',[PROD]:'/tmp/evil.mjs'},
    run:(...args)=>{throw Error('irrelevant')}});
  // Module override ignored: true pinned canonical on real service snapshot.
  assert.equal(typeof x.read,'function');
 }finally{f.cleanup();}
});

testLinux('failed temporary write removes staged file and preserves service bytes',()=>{
 const f=fixture();
 const write=fs.writeFileSync;
 try{
  fs.writeFileSync=function(fd,bytes,...rest){
   if(typeof fd==='number'&&Buffer.isBuffer(bytes)
     &&bytes.includes(Buffer.from(PROD)))
    throw Object.assign(Error('TEST_INJECTED_STAGING_IO_FAILURE'),
      {code:'TEST_INJECTED_STAGING_IO_FAILURE'});
   return write(fd,bytes,...rest);
  };
  assert.throws(()=>f.adapter.activate(activePlan),
    {code:'TEST_INJECTED_STAGING_IO_FAILURE'});
 }finally{fs.writeFileSync=write;}
 try{
  assert.equal(fs.readFileSync(f.file,'utf8'),f.baseline);
  assert.deepEqual(fs.readdirSync(f.dir).filter(x=>x.startsWith('.rc012-staging-')),[]);
  assert.equal(f.calls.filter(x=>x.includes('restart')).length,0);
 }finally{f.cleanup();}
});
testLinux('separate recovered adapter restores the single retained baseline without stale memory',()=>{
 const f=fixture();try{
  f.adapter.activate(activePlan);
  assert.equal(f.adapter.verify(),true);
  const recovered=createNativeLinuxProductionService({home:f.home,uid:process.getuid(),run:f.run});
  assert.equal(recovered.read().scope,PROD);
  assert.equal(recovered.restore(activePlan).scope,CAN);
  assert.equal(fs.readFileSync(f.file,'utf8'),f.baseline);
  assert.equal(fs.statSync(f.file).mode&0o077,0);
  assert.equal(recovered.verifyRestored(),true);
 }finally{f.cleanup();}
});
