#!/usr/bin/env node
// Hosted, disposable *real native package effect* proof for the exact shared
// coordinator. Not an owner-host installer, grant, publisher trust or cutover.
// Only GitHub-hosted runner, exact checked-out commit and one signed source
// package. Native package operations remain OS-native, never custom shell code.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {hashBoundNativeCandidate} from '../tools/universal-install/signed-native-provenance.mjs';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readPinnedFileSync} from '../src/pinned-file-read-sync.mjs';
import {fileURLToPath} from 'node:url';
import {admittedDisposableHost,inspectUnifiedNativeSource}
  from '../tools/universal-install/native-smoke.mjs';
import {createNativeOsAdapter,cleanFreshLinuxOwnerState,LINUX_PRIVILEGED_DPKG_STAGE}
  from '../tools/universal-install/native-os-adapters.mjs';
import {executeNativeTransaction}
  from '../tools/universal-install/native-transaction.mjs';
import {createNativeFileJournal}
  from '../tools/universal-install/native-journal.mjs';
import {readMigrationBaseline} from '../tools/rc012-historical-asset-recovery.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const PKG='chatgpt-remote-commander';
const STOCK_PROFILE='/etc/apparmor.d/remote-commander-unified';
const STOCK_PROFILE_SHA='855c0a71685d3cb4cee174f0c103491672af9eb712cfc7e99cbdee3ba594ff72';
const fail=c=>{throw Object.assign(new Error(c),{code:c});};
const check=(condition,code)=>{if(!condition)fail(code);};
let permittedArtifactPath=null;
let permittedArtifactSha256=null;
let permittedRollbackPath=null;
let permittedRollbackSha256=null;
// CI-only narrow bridge from polkit consent to a root-runner. The Python
// source is the exact hash-checked staging implementation from the adapter,
// never arbitrary caller-supplied code or a general root shell.
export function assertHostedNativePkexecArgs(args,expectedPath,expectedSha256){
  const validRemove=Array.isArray(args)&&args.length===3
    &&args[0]==='/usr/bin/dpkg'&&args[1]==='--remove'&&args[2]===PKG;
  const validInstall=Array.isArray(args)&&args.length===6
    &&typeof expectedPath==='string'&&path.isAbsolute(expectedPath)
    &&typeof expectedSha256==='string'&&/^[a-f0-9]{64}$/.test(expectedSha256)
    &&args[0]==='/usr/bin/python3'&&args[1]==='-I'&&args[2]==='-c'
    &&args[3]===LINUX_PRIVILEGED_DPKG_STAGE
    &&args[4]===expectedPath&&args[5]===expectedSha256;
  check(validRemove||validInstall,'RC012_HOSTED_NATIVE_EFFECT_ARGUMENT_DENIED');
  return true;
}
function nativeCommand(binary,args,opts={}){
  const {timeoutMs=15000,checkExit=true}=opts;
  const packageProbe=process.platform==='linux'&&(
    binary==='dpkg-query'||binary==='dpkg'||binary==='pkexec'||
    (binary==='sudo'&&args[2]==='/usr/bin/dpkg'));

  // The only substitute for polkit on an ephemeral, ownerless CI runner is
  // its preauthorized root package manager (sudo -n). Never expose this
  // runner to normal live owner accounts or users' installed packages.
  if(binary==='pkexec'){
    check(process.platform==='linux',
      'RC012_HOSTED_NATIVE_EFFECT_ARGUMENT_DENIED');
    if(permittedRollbackPath!==null&&args[4]===permittedRollbackPath)
      assertHostedNativePkexecArgs(args,permittedRollbackPath,permittedRollbackSha256);
    else assertHostedNativePkexecArgs(args,permittedArtifactPath,permittedArtifactSha256);
    binary='sudo';args=['-n','--',...args];
  }
  const r=spawnSync(binary,args,{
    encoding:'utf8',windowsHide:true,timeout:timeoutMs,maxBuffer:256*1024
  });
  // Bounded diagnostics only on the admitted disposable QA run.
  // No changes to the adapter result or transaction recovery rules.
  if(packageProbe&&permittedArtifactPath!==null){
    const clean=v=>String(v??'').replace(/[^\x20-\x7e\n]/g,'?').slice(-1600);
    console.error(JSON.stringify({stage:'RC012_HOSTED_PACKAGE_OBSERVATION',
      tool:binary,exit:r.status,signal:r.signal??null,error:r.error?.code??null,
      stdout:clean(r.stdout),stderr:clean(r.stderr)}));
  }
  check(!r.error&&!r.signal&&Number.isInteger(r.status),
    'RC012_HOSTED_OS_NATIVE_TOOL_UNAVAILABLE');
  if(checkExit)check(r.status===0,'RC012_HOSTED_OS_NATIVE_EFFECT_FAILED');
  return {code:r.status,stdout:(r.stdout??'').trim(),
    stderr:(r.stderr??'').trim()};
}
function hashFile(file){
  const stat=fs.lstatSync(file,{bigint:true});
  check(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1n&&stat.size>1024n
    &&stat.size<1024n*1024n*1024n,'RC012_HOSTED_ARTIFACT_UNTRUSTED');
  return hashBoundNativeCandidate(file,stat).sha256;
}
function gitHead(){
  return nativeCommand('git',['-C',root,'rev-parse','HEAD']).stdout;
}
// A fresh runner must use its actual native account, never an ambient
// HOME override. This helper performs no native effects.
export function assertHostedNativeOwnerHome(){
  const home=os.userInfo().homedir;
  check(typeof home==='string'&&path.isAbsolute(home)
    &&path.relative(home,os.homedir())==='',
    'RC012_HOSTED_NATIVE_OWNER_HOME_MISMATCH');
  return home;
}
export async function hostedNativeCoordinatorProof(args=process.argv.slice(2)){
  check(args.length===3&&args[0]==='--run'
    &&args[1]==='--expected-commit'
    &&/^[a-f0-9]{40}$/.test(args[2]),
    'RC012_HOSTED_NATIVE_COORDINATOR_ARGUMENTS_INVALID');
  const head=args[2],actual=gitHead();
  check(head===actual,'RC012_HOSTED_NATIVE_COORDINATOR_HEAD_DRIFT');
  const source=inspectUnifiedNativeSource();
  check(admittedDisposableHost({
    spec:source.spec,home:root
  }), 'RC012_HOSTED_NATIVE_COORDINATOR_CI_ONLY');
  const platform=process.platform==='win32'?'windows':process.platform;
  check(['windows','linux'].includes(platform)
    &&os.arch()==='x64','RC012_HOSTED_NATIVE_COORDINATOR_PLATFORM_UNSUPPORTED');
  const candidatePath=path.resolve(root,source.spec.artifact);
  check(candidatePath.startsWith(root+path.sep),
    'RC012_HOSTED_NATIVE_COORDINATOR_ARTIFACT_OUTSIDE_SOURCE');
  const input={
    product:'ChatGPTRemoteCommander',
    platform,architecture:'x64',installationKind:'fresh',
    expectedCommit:head,previous:null,
    candidate:{path:candidatePath,sha256:hashFile(candidatePath),
      version:source.version}
  };
  // Constrain any injected native sudo effect to this exact, hashed
  // artifact and package ID; never use runtime-supplied arbitrary commands.
  permittedArtifactPath=candidatePath;
  permittedArtifactSha256=input.candidate.sha256;
  // The actual hosted user owns this journal and native session.
  // Run before fixture tests that may create owner state; refuse a dirty
  // account instead of changing HOME or deleting pre-existing records.
  const ownerHome=assertHostedNativeOwnerHome();
  if(platform==='linux'){
    check(cleanFreshLinuxOwnerState(ownerHome),
      'RC012_HOSTED_FRESH_OWNER_STATE_PRESENT');
    check(!fs.lstatSync(STOCK_PROFILE,{throwIfNoEntry:false}),
      'RC012_HOSTED_PREEXISTING_APPARMOR_CONFIG');
  }
  const adapter=createNativeOsAdapter({platform,
    architecture:'x64',run:nativeCommand});
  const actualJournal=createNativeFileJournal();
  const journal=Object.freeze({...actualJournal,async write(stage,data){
    await actualJournal.write(stage,data);
    if(['NATIVE_EFFECT_FAILURE_CLASSIFIED','NEEDS_MANUAL_RECONCILIATION',
        'NO_CHANGE_VERIFIED','ROLLBACK_VERIFIED'].includes(stage))
      console.error(JSON.stringify({stage,reason:data.reason}));
  }});
  const ownerOfEphemeralRunner=async plan=>({
    kind:'native-owner-install-approval',
    transactionId:plan.transactionId,approved:true
  });
  const current=await executeNativeTransaction({
    action:'plan',input,adapter
  });
  check(current.status==='READY_TO_FIRST_INSTALL'
    &&current.beforeVersion===null,
    'RC012_HOSTED_NATIVE_COORDINATOR_NOT_EMPTY');
  const installed=await executeNativeTransaction({
    action:'apply',input,adapter,journal,approve:ownerOfEphemeralRunner
  });
  check(installed.status==='NATIVE_PACKAGE_FIRST_INSTALLED'
    &&installed.observedVersion===source.version,
    'RC012_HOSTED_NATIVE_FIRST_INSTALL_NOT_VERIFIED');
  const removed=await executeNativeTransaction({
    action:'rollback',input,adapter,
    journal:createNativeFileJournal(),
    approve:ownerOfEphemeralRunner
  });
  let residualConffilePurgedInDisposableQa=false;
  if(platform==='linux'&&removed.status==='NATIVE_PACKAGE_REMOVED_CONFIG_RETAINED'){
    check(removed.observedVersion===null&&removed.residualConfigurationRetained===true
      &&removed.rollbackExecutionVerified===false,'RC012_HOSTED_RESIDUAL_STATE_INVALID');
    // Only the admitted ephemeral runner, initially without the conffile,
    // may purge the one unmodified stock conffile installed by this run.
    // The production adapter continues to use dpkg --remove, never purge.
    for(const directory of ['/etc','/etc/apparmor.d']){
      const st=fs.lstatSync(directory);
      check(st.isDirectory()&&!st.isSymbolicLink()&&st.uid===0&&st.gid===0
        &&(st.mode&0o022)===0,'RC012_HOSTED_RESIDUAL_PARENT_UNTRUSTED');
    }
    const profile=fs.lstatSync(STOCK_PROFILE,{bigint:true});
    check(profile.isFile()&&!profile.isSymbolicLink()&&profile.uid===0n
      &&profile.gid===0n&&profile.nlink===1n&&(profile.mode&0o777n)===0o644n
      &&profile.size===285n,'RC012_HOSTED_RESIDUAL_CONFIG_NOT_STOCK');
    const profileBytes=readPinnedFileSync(STOCK_PROFILE,285,profile,
      'RC012_HOSTED_RESIDUAL_CONFIG_CHANGED');
    check(createHash('sha256').update(profileBytes).digest('hex')===STOCK_PROFILE_SHA,
      'RC012_HOSTED_RESIDUAL_CONFIG_NOT_STOCK');
    const config=nativeCommand('dpkg-query',['-W','-f='+String.fromCharCode(36)+'{Conffiles}',PKG]).stdout;
    check(/^\/etc\/apparmor\.d\/remote-commander-unified [a-f0-9]{32}$/.test(config),
      'RC012_HOSTED_RESIDUAL_CONFIG_SET_UNQUALIFIED');
    nativeCommand('sudo',['-n','--','/usr/bin/dpkg','--purge',PKG],{timeoutMs:180000});
    check(!fs.lstatSync(STOCK_PROFILE,{throwIfNoEntry:false}),
      'RC012_HOSTED_STOCK_CONFIG_PURGE_UNVERIFIED');
    residualConffilePurgedInDisposableQa=true;
  }else check(removed.status==='NATIVE_PACKAGE_ROLLED_BACK'
    &&removed.observedVersion===null,
    'RC012_HOSTED_NATIVE_CLEAN_ROLLBACK_NOT_VERIFIED');
  const final=await executeNativeTransaction({
    action:'plan',input,adapter
  });
  check(final.status==='READY_TO_FIRST_INSTALL'
    &&final.beforeVersion===null,
    'RC012_HOSTED_NATIVE_FINAL_ABSENCE_NOT_VERIFIED');
  // The successful journal remains evidence on the disposable VM.
  // Never recursively delete an owner home or existing Commander state.
  return Object.freeze({
    schema:'rc012-hosted-native-coordinator-v1',
    status:'DISPOSABLE_FIRST_INSTALL_AND_NATIVE_UNINSTALL_PASS',
    head,platform,candidateVersion:source.version,
    exactSourceAndArtifactVerified:true,
    nativeEffectsVerified:true,
    finalPackageAbsent:true,residualConffilePurgedInDisposableQa,
    ownerHostConsentVerified:false,
    ownerTunnelChanged:false,workerGrantIssued:false,
    stablePromotionAllowed:false
  });
}

// Use the SAME effect coordinator and native OS adapter for migration from
// the pinned baseline. This is disposable Linux QA, not a live owner approval.
// The workflow independently verifies the baseline attestation before entry.
export async function hostedNativeMigrationProof(args=process.argv.slice(2)){
  const modes=['--install-baseline','--upgrade-baseline','--rollback-baseline'];
  check(args.length===3&&modes.includes(args[0])
    &&args[1]==='--expected-commit'&&/^[a-f0-9]{40}$/.test(args[2]),
    'RC012_HOSTED_NATIVE_COORDINATOR_ARGUMENTS_INVALID');
  const [mode,,head]=args;
  check(gitHead()===head,'RC012_HOSTED_NATIVE_COORDINATOR_HEAD_DRIFT');
  const source=inspectUnifiedNativeSource();
  check(admittedDisposableHost({spec:source.spec,home:root}),
    'RC012_HOSTED_NATIVE_COORDINATOR_CI_ONLY');
  check(process.platform==='linux'&&os.arch()==='x64',
    'RC012_HOSTED_NATIVE_COORDINATOR_PLATFORM_UNSUPPORTED');
  const ownerHome=assertHostedNativeOwnerHome();
  const baseline=readMigrationBaseline();
  const old=baseline.assets.linux;
  const previousPath=path.join(root,'dist','qa-historical',old.file);
  check(fs.lstatSync(previousPath,{bigint:true}).size===BigInt(old.bytes)
    &&hashFile(previousPath)===old.sha256,'RC012_MIGRATION_BASELINE_DIGEST_MISMATCH');
  const previous={path:previousPath,sha256:old.sha256,version:baseline.version};
  const fresh=mode==='--install-baseline';
  const action=mode==='--rollback-baseline'?'rollback':'apply';
  if(fresh){
    check(cleanFreshLinuxOwnerState(ownerHome)
      &&!fs.lstatSync(STOCK_PROFILE,{throwIfNoEntry:false}),
      'RC012_HOSTED_FRESH_OWNER_STATE_PRESENT');
  }
  const candidatePath=path.resolve(root,source.spec.artifact);
  check(candidatePath.startsWith(root+path.sep),
    'RC012_HOSTED_NATIVE_COORDINATOR_ARTIFACT_OUTSIDE_SOURCE');
  const candidate=fresh?previous:{path:candidatePath,
    sha256:hashFile(candidatePath),version:source.version};
  const input={
    product:'ChatGPTRemoteCommander',platform:'linux',architecture:'x64',
    installationKind:fresh?'fresh':'upgrade',
    expectedCommit:fresh?baseline.sourceHead:head,
    previous:fresh?null:previous,candidate
  };
  permittedArtifactPath=candidate.path;
  permittedArtifactSha256=candidate.sha256;
  permittedRollbackPath=fresh?null:previous.path;
  permittedRollbackSha256=fresh?null:previous.sha256;
  const adapter=createNativeOsAdapter({platform:'linux',architecture:'x64',run:nativeCommand});
  const ownerOfEphemeralRunner=async plan=>({
    kind:'native-owner-install-approval',transactionId:plan.transactionId,approved:true
  });
  const before=await executeNativeTransaction({action:'plan',input,adapter});
  const wantedPlan=fresh?'READY_TO_FIRST_INSTALL':
    action==='apply'?'READY_TO_APPLY':'VERSION_MATCH_SOURCE_UNVERIFIED';
  check(before.status===wantedPlan&&before.beforeVersion===(fresh?null:
    action==='apply'?baseline.version:source.version),'RC012_HOSTED_MIGRATION_BASELINE_NOT_ADMITTED');
  const result=await executeNativeTransaction({action,input,adapter,
    journal:createNativeFileJournal(),approve:ownerOfEphemeralRunner});
  const wantedResult=fresh?'NATIVE_PACKAGE_FIRST_INSTALLED':
    action==='apply'?'NATIVE_PACKAGE_UPGRADED':'NATIVE_PACKAGE_ROLLED_BACK';
  const version=fresh||action==='rollback'?baseline.version:source.version;
  check(result.status===wantedResult&&result.observedVersion===version
    &&result.nativePackageEffectPerformed===true&&result.productionCutover===false
    &&result.workerGrantIssued===false,'RC012_HOSTED_MIGRATION_NATIVE_EFFECT_UNVERIFIED');
  return Object.freeze({schema:'rc012-hosted-native-migration-v1',
    status:result.status,mode,head,baselineVersion:baseline.version,
    baselineSource:baseline.sourceHead,observedVersion:version,
    transactionId:result.transactionId,qaOnly:true,
    ownerHostConsentVerified:false,productionPromotion:false});
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))
  (process.argv[2]==='--run'||!['--install-baseline','--upgrade-baseline','--rollback-baseline'].includes(process.argv[2])
    ?hostedNativeCoordinatorProof():hostedNativeMigrationProof()).then(x=>console.log(JSON.stringify(x)))
    .catch(e=>{
      console.error(JSON.stringify({status:'RC012_HOSTED_NATIVE_COORDINATOR_DENIED',
        reason:e?.code??'RC012_HOSTED_NATIVE_UNEXPECTED_ERROR',
        productionPromotion:false}));
      process.exitCode=2;
    });
