import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const script='tools/universal-install/owner-local-signed-artifact-verify-windows.ps1';
const source=readFileSync(path.join(root,script),'utf8');
const fakeThumb='a'.repeat(40);
const fakeDigest='0'.repeat(64);
const run=(args)=>spawnSync('pwsh.exe',['-NoLogo','-NoProfile','-NonInteractive',
  '-File',script,...args],{cwd:root,encoding:'utf8',windowsHide:true,timeout:10000});

test('native OS verifier never imports root trust, signs, installs, or claims auto-update authority',()=>{
  for(const disallowed of ['Import-Certificate','Import-PfxCertificate','Set-AuthenticodeSignature',
    'New-SelfSignedCertificate','signtool sign','Start-ScheduledTask',
    'Set-ExecutionPolicy','Disable-SmartScreen'])
    assert.ok(!source.includes(disallowed),disallowed);
  for(const required of ['Get-AuthenticodeSignature','CurrentUser\\Root',
    'CurrentUser\\TrustedPublisher','AutoInstallAuthorized=$false',
    'UpstreamSigstoreVerifiedByThisHelper=$false','RollbackQualifiedByThisHelper=$false',
    'Get-FileHash','RC012_LOCAL_SIGNED_ARTIFACT_SIGNER_MISMATCH'])
    assert.ok(source.includes(required),required);
});

test('native verifier refuses bare hash, relative candidate and invalid signer pin',()=>{
  if(process.platform!=='win32')return;
  for(const args of [
    ['-CandidatePath','relative.exe','-ExpectedSignedSha256',fakeDigest,
      '-ExpectedSignerThumbprint',fakeThumb],
    ['-CandidatePath',process.execPath,'-ExpectedSignedSha256',fakeDigest,
      '-ExpectedSignerThumbprint','bad']
  ]){
    const q=run(args);
    assert.notEqual(q.status,0);
    assert.match(q.stderr+q.stdout,/RC012_LOCAL_SIGNED_ARTIFACT_INPUT_INVALID/);
  }
});

test('native verifier compares the exact signed-file hash before consulting trust',()=>{
  if(process.platform!=='win32')return;
  const dir=mkdtempSync(path.join(tmpdir(),'rc-owner-signed-proof-'));
  try{
    const exe=path.join(dir,'unsigned-test.exe');
    writeFileSync(exe,Buffer.from('MZ\\u0000\\u0000Untrusted Test Image'));
    const q=run(['-CandidatePath',exe,'-ExpectedSignedSha256',fakeDigest,
      '-ExpectedSignerThumbprint',fakeThumb]);
    assert.notEqual(q.status,0);
    assert.match(q.stderr+q.stdout,/RC012_LOCAL_SIGNED_ARTIFACT_DIGEST_MISMATCH/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});

test('native verifier rejects a precisely hashed unsigned file',()=>{
  if(process.platform!=='win32')return;
  const dir=mkdtempSync(path.join(tmpdir(),'rc-owner-unsigned-proof-'));
  try{
    const exe=path.join(dir,'unsigned-test.exe');
    const payload=Buffer.from('MZ\\u0000\\u0000Untrusted Test Image');
    writeFileSync(exe,payload);
    const sha=createHash('sha256').update(payload).digest('hex');
    const q=run(['-CandidatePath',exe,'-ExpectedSignedSha256',sha,
      '-ExpectedSignerThumbprint',fakeThumb]);
    assert.notEqual(q.status,0);
    assert.match(q.stderr+q.stdout,/RC012_LOCAL_SIGNED_ARTIFACT_AUTHENTICODE_UNTRUSTED/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
