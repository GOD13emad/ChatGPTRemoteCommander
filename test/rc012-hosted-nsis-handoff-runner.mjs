#!/usr/bin/env node
// Disposable GitHub-hosted Windows ONLY. Synthetic, source-scoped QA approval
// proves the NSIS broker protocol and same-family installed-byte transition.
// This is NOT an actual owner's Native approval, trusted publisher, or deployment.
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {withWindowsOwnerNsisHandoff}
 from '../tools/universal-install/native-windows-nsis-handoff.mjs';
import {hashBoundNativeCandidate}
 from '../tools/universal-install/signed-native-provenance.mjs';

const fail=c=>{throw Object.assign(Error(c),{code:c});};
const SHA=/^[a-f0-9]{64}$/,HEAD=/^[a-f0-9]{40}$/;
const [candidatePath,expectedSha]=process.argv.slice(2);
const repoRoot=path.resolve(import.meta.dirname,'..');
if(process.platform!=='win32'||process.env.GITHUB_ACTIONS!=='true'
  ||process.env.RUNNER_OS!=='Windows'
  ||process.env.RUNNER_ENVIRONMENT!=='github-hosted'
  ||process.env.GITHUB_EVENT_NAME!=='workflow_dispatch'
  ||process.env.GITHUB_REPOSITORY!=='GOD13emad/ChatGPTRemoteCommander'
  ||process.env.CI!=='true'
  ||!path.win32.isAbsolute(candidatePath??'')
  ||!SHA.test(expectedSha??'')
  ||!HEAD.test(process.env.GITHUB_SHA??'')
  ||path.resolve(process.env.GITHUB_WORKSPACE??'')!==repoRoot)
  fail('RC012_HOSTED_OWNER_HANDOFF_ENV_UNVERIFIED');
const git=spawnSync('git',['rev-parse','HEAD'],{
 cwd:repoRoot,windowsHide:true,encoding:'utf8',timeout:8000});
if(git.status!==0||git.stdout.trim()!==process.env.GITHUB_SHA)
  fail('RC012_HOSTED_OWNER_HANDOFF_SOURCE_DRIFT');
const pkg=JSON.parse(fs.readFileSync(path.join(repoRoot,'package.json'),'utf8'));
if(!/^0\.12\.0-dev\.[1-9]\d*$/.test(pkg.version))
  fail('RC012_HOSTED_OWNER_HANDOFF_VERSION_INVALID');
const expectedDir=path.join(path.resolve(process.env.RUNNER_TEMP),
  'rc012-new-nsis');
const canonical=fs.realpathSync.native(candidatePath);
if(path.dirname(canonical).toLowerCase()!==
  fs.realpathSync.native(expectedDir).toLowerCase()
  ||path.basename(canonical)!==
    'Remote-Commander-Unified-'+pkg.version+'-Windows-x64.exe')
  fail('RC012_HOSTED_OWNER_HANDOFF_CANDIDATE_PATH_INVALID');
const hashed=hashBoundNativeCandidate(canonical);
if(hashed.sha256!==expectedSha)
  fail('RC012_HOSTED_OWNER_HANDOFF_PACKAGE_SHA_MISMATCH');

function runChild(env){
 return new Promise((resolve,reject)=>{
  const child=spawn(canonical,['/S'],{windowsHide:true,timeout:180000,
    env:{...process.env,...env}});
  const errors=[];
  child.stderr?.on('data',b=>{if(errors.length<4)errors.push(b.length);});
  child.once('error',()=>reject(Error('RC012_HOSTED_NSIS_PROCESS_FAILED')));
  child.once('close',(code,signal)=>{
    if(code===0&&!signal)resolve('NATIVE_NSIS_EXIT_ZERO');
    else reject(Error('RC012_HOSTED_NSIS_PROCESS_UNVERIFIED'));
  });
 });
}
const transactionId=createHash('sha256').update(
 'HOSTED_ONLY_SYNTHETIC_NSIS_QA_V1\0'+process.env.GITHUB_SHA+'\0'+expectedSha
).digest('hex');
const result=await withWindowsOwnerNsisHandoff({
 artifact:{path:canonical,sha256:expectedSha,version:pkg.version},
 plan:{transactionId,installationKind:'upgrade',ownerApprovedAction:'apply'},
 ownerApproval:{kind:'native-owner-install-approval',
   transactionId,approved:true},
 launch:runChild
});
if(!result.packageHandoffVerified||result.ownerTaskMutated
  ||result.standaloneInstallerAuthorized)
 fail('RC012_HOSTED_OWNER_HANDOFF_RESULT_INVALID');
process.stdout.write('RC012_HOSTED_SYNTHETIC_OWNER_NSIS_HANDOFF_PASS_NO_PROMOTE\n');
