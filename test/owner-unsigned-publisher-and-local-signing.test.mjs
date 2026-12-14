import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=x=>readFileSync(path.join(root,x),'utf8');
const json=x=>JSON.parse(read(x));

test('GUI installer identifies TandemVector brand and both maintainers without claiming Authenticode',()=>{
  const pkg=json('packaging/unified/package.json');
  const core=json('package.json');
  const build=read('packaging/unified/electron-builder.yml');
  assert.equal(pkg.author,'TandemVector Labs');
  assert.deepEqual(pkg.contributors,['Aliakbar Emadoddin','Mohammad Mohammadzadeh']);
  assert.equal(core.author,'Aliakbar Emadoddin (GOD13emad)');
  assert.match(build,/^copyright:\s*["']?Copyright \(c\) 2026 TandemVector Labs/m);
  assert.match(build,/Authors: Aliakbar Emadoddin; Mohammad Mohammadzadeh/);
  assert.match(build,/requestedExecutionLevel: asInvoker/);
  assert.match(build,/perMachine: false/);
  assert.match(build,/allowElevation: false/);
  assert.doesNotMatch(build,/^\s*publisherName:/m,
    'unsigned display name must never masquerade as a verified certificate subject');
  assert.doesNotMatch(build,/verifyUpdateCodeSignature:\s*false/,
    'never disable Electron update signature verification');
});

test('standing unsigned release policy keeps automatic installation disabled until owner enrollment',()=>{
  const p=json('docs/UNSIGNED_WINDOWS_RELEASE_POLICY.json');
  assert.equal(p.stableAutoUpdateAllowed,false);
  assert.equal(p.allowUnsignedWithGitHubAttestation,true);
  const a=p.ownerLocalSigning;
  assert.equal(a.mode,'owner-scoped-optional-signing-after-native-enrollment');
  assert.equal(a.enrollment,'PENDING_NATIVE_OWNER_APPROVAL');
  for(const x of ['allowAutomaticInstallBeforeEnrollment','allowOSSecurityBypass',
      'allowMachineWideTrustEnrollment','allowUnverifiedSourceUpdate'])
    assert.equal(a[x],false,x);
  assert.equal(a.pinSignerThumbprintPerHost,true);
  assert.equal(a.requiresApprovedStableRelease,true);
  assert.equal(a.requiresIndependentGitHubSigstoreAttestation,true);
  assert.equal(a.requiresOSAuthenticodeVerification,true);
  assert.equal(a.requiresRollbackQualification,true);
});

test('owner-signing readiness helper is read-only and does not auto-enroll a certificate or sign',()=>{
  const script=read('tools/universal-install/owner-local-signing-readiness-windows.ps1');
  for(const required of ['Get-AuthenticodeSignature','Cert:\\CurrentUser\\My',
    'Cert:\\CurrentUser\\Root','Cert:\\CurrentUser\\TrustedPublisher',
    'OwnerApprovalNeeded','SmartScreenNotGuaranteed','ReadyForOwnerSigning']){
    assert.ok(script.includes(required),'required read-only observation '+required);
  }
  assert.ok(script.indexOf('RC012_OWNER_SIGNING_ARTIFACT_SHA_MISMATCH') <
    script.indexOf('Get-ChildItem Cert:'), 'reject mismatching artifact before certificate discovery');
  for(const danger of ['Import-Certificate','New-SelfSignedCertificate','Set-AuthenticodeSignature',
    'signtool sign','Set-ExecutionPolicy','Disable-SmartScreen','Start-ScheduledTask']){
    assert.ok(!script.includes(danger),'readiness tool must not perform effects '+danger);
  }
});

test('Windows native owner-signing readiness explicitly reports unenrolled cert as not ready',()=>{
  if(process.platform!=='win32')return;
  const run=spawnSync('pwsh.exe',['-NoLogo','-NoProfile','-NonInteractive',
    '-File','tools/universal-install/owner-local-signing-readiness-windows.ps1'],{
    cwd:root,encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:100000
  });
  assert.ifError(run.error);
  assert.equal(run.signal,null);
  assert.equal(run.status,0,run.stderr);
  const result=JSON.parse(run.stdout.trim());
  assert.equal(result.Brand,'TandemVector Labs');
  assert.ok(['PENDING_NATIVE_OWNER_APPROVAL','CERTIFICATE_UNAVAILABLE_OR_AMBIGUOUS','SIGNING_TOOL_UNAVAILABLE','OWNER_TRUST_ENROLLED_PENDING_RELEASE_QUALIFICATION'].includes(result.Status));
  if(result.CodeSigningCertificatePresent && !result.CurrentUserRootTrusted)
    assert.equal(result.Status,'PENDING_NATIVE_OWNER_APPROVAL');
  assert.equal(result.ReadyForOwnerSigning,false);
  assert.equal(result.OwnerApprovalNeeded,true);
  assert.equal(result.SmartScreenNotGuaranteed,true);
  assert.equal(result.DidModifyTrust,false);
  assert.equal(result.DidSignInstaller,false);
});

test('owner signing inventory rejects caller-selected executable when release digest is wrong',()=>{
  if(process.platform!=='win32')return;
  // Node's existing signed/unsigned EXE exists on both owner hosts and hosted CI;
  // the deliberately wrong hash must be rejected before any signing effect.
  const artifact=process.execPath;
  const run=spawnSync('pwsh.exe',['-NoLogo','-NoProfile','-NonInteractive',
    '-File','tools/universal-install/owner-local-signing-readiness-windows.ps1',
    '-InstallerPath',artifact,'-ExpectedUnsignedSha256','0'.repeat(64)],{
    cwd:root,encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:100000
  });
  assert.ifError(run.error);
  assert.equal(run.signal,null);
  assert.notEqual(run.status,0);
  assert.match(run.stderr+' '+run.stdout,/RC012_OWNER_SIGNING_ARTIFACT_SHA_MISMATCH/);
});
test('owner signing inventory rejects unqualified relative paths and bare digests',()=>{
  if(process.platform!=='win32')return;
  for(const args of [
    ['-InstallerPath','relative.exe','-ExpectedUnsignedSha256','0'.repeat(64)],
    ['-ExpectedUnsignedSha256','0'.repeat(64)]
  ]){
    const run=spawnSync('pwsh.exe',['-NoLogo','-NoProfile','-NonInteractive',
      '-File','tools/universal-install/owner-local-signing-readiness-windows.ps1',...args],{
      cwd:root,encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:100000
    });
    assert.ifError(run.error);
    assert.equal(run.signal,null);
    assert.notEqual(run.status,0);
    assert.match(run.stderr+' '+run.stdout,/RC012_OWNER_SIGNING_(?:ARTIFACT_INPUT_UNTRUSTED|SHA_WITHOUT_ARTIFACT)/);
  }
});
