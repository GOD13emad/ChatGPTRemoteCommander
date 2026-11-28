import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createWindowsDpapiProjectionKeyLoader,createWindowsDpapiSeedLoader,createWindowsNativeOwnerSidHashResolver} from '../src/native-worker-key-provider-windows.mjs';
const stream='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002';
test('fixed entropy domains preserve Worker and isolate Projection',async()=>{
 const scripts=[],opts={platform:'win32',credentialPath:'C:\\Users\\owner\\synthetic.dpapi',verifyExecutable:()=>{},execFileImpl:(_f,args,_o,cb)=>{scripts.push(Buffer.from(args[args.indexOf('-EncodedCommand')+1],'base64').toString('utf16le'));cb(null,Buffer.alloc(32,7));}};
 const ownerSidHash='a'.repeat(64);
 const a=await createWindowsDpapiProjectionKeyLoader({...opts,streamId:stream,purpose:'ignored'})({ownerSidHash});
 const b=await createWindowsDpapiSeedLoader({...opts,profileId:stream,purpose:'ignored'})({ownerSidHash});
 try{
  assert.match(scripts[0],/commander\.projection\.hmac\.v1/);assert.doesNotMatch(scripts[0],/commander\.worker\.identity\.v1/);
  assert.match(scripts[1],/commander\.worker\.identity\.v1/);
  assert.match(scripts[0],/AreAccessRulesProtected/);assert.match(scripts[0],/ANCESTOR_REPARSE/);
  assert.throws(()=>createWindowsDpapiProjectionKeyLoader({...opts,streamId:'invalid'}),/NATIVE_PROJECTION_STREAM_INVALID/);
 }finally{a.fill(0);b.fill(0);}
});
test('native Windows synthetic DPAPI and unchanged ACL gates',{skip:process.platform!=='win32'},async()=>{
 const root=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'rc-projection-dpapi-')));
 const file=path.join(root,'synthetic.dpapi'),ps='C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
 const fixture=String.raw`
 $ErrorActionPreference='Stop'
 Add-Type -AssemblyName System.Security
 $root=$env:QA_ROOT
 $file=Join-Path $root 'synthetic.dpapi'
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
 function PrivateAcl($p,$directory){
   if($directory){$a=New-Object Security.AccessControl.DirectorySecurity}else{$a=New-Object Security.AccessControl.FileSecurity}
   $a.SetOwner($sid);$a.SetAccessRuleProtection($true,$false)
   $a.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','Allow'))
   if($directory){[IO.Directory]::SetAccessControl($p,$a)}else{[IO.File]::SetAccessControl($p,$a)}
 }
 if($env:QA_ACTION -eq 'broad'){
   $a=[IO.File]::GetAccessControl($file)
   $a.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-1-0'),'Read','Allow'))
   [IO.File]::SetAccessControl($file,$a)
   exit 0
 }
 PrivateAcl $root $true
 $key=[byte[]](1..32)
 $entropy=[Text.Encoding]::UTF8.GetBytes('commander.projection.hmac.v1|'+$env:QA_STREAM+'|'+$env:QA_OWNER)
 try{
   $cipher=[Security.Cryptography.ProtectedData]::Protect($key,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
   [IO.File]::WriteAllBytes($file,$cipher)
   PrivateAcl $file $false
 }finally{[Array]::Clear($key,0,$key.Length);[Array]::Clear($entropy,0,$entropy.Length);if($cipher){[Array]::Clear($cipher,0,$cipher.Length)}}
 `;
 try{
  const ownerSidHash=await createWindowsNativeOwnerSidHashResolver()();
  const run=action=>execFileSync(ps,['-NoLogo','-NoProfile','-NonInteractive','-Command',fixture],{env:{...process.env,QA_ROOT:root,QA_STREAM:stream,QA_OWNER:ownerSidHash,QA_ACTION:action},stdio:'pipe',timeout:15000});
  run('create');
  const opts={credentialPath:file},loader=createWindowsDpapiProjectionKeyLoader({...opts,streamId:stream});
  const loaded=await loader({ownerSidHash});
  try{assert.deepEqual(loaded,Buffer.from(Array.from({length:32},(_,i)=>i+1)));}finally{loaded.fill(0);}
  const denied=/NATIVE_WORKER_KEY_CREDENTIAL_UNAVAILABLE/;
  await assert.rejects(createWindowsDpapiProjectionKeyLoader({...opts,streamId:other})({ownerSidHash}),denied);
  await assert.rejects(createWindowsDpapiSeedLoader({...opts,profileId:stream})({ownerSidHash}),denied);
  await assert.rejects(loader({ownerSidHash:'f'.repeat(64)}),denied);
  run('broad');await assert.rejects(loader({ownerSidHash}),denied);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
