import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {withWindowsOwnerNsisHandoff}
  from '../tools/universal-install/native-windows-nsis-handoff.mjs';

const SHA=b=>createHash('sha256').update(b).digest('hex');
const receipt={kind:'native-owner-install-approval',transactionId:'c'.repeat(64),
  approved:true};
const plan={transactionId:receipt.transactionId,
  ownerApprovedAction:'apply',installationKind:'upgrade'};

function fixture(run){
  const dir=fs.realpathSync.native(fs.mkdtempSync(
    path.join(os.homedir(),'rc012-nsis-owner-handshake-')));
  const file=path.join(dir,'Remote-Commander-Unified-0.12.0-dev.99-Windows-x64.exe');
  const bytes=Buffer.alloc(4096,0x3c);
  fs.writeFileSync(file,bytes);
  const artifact={path:file,sha256:SHA(bytes),version:'0.12.0-dev.99'};
  return Promise.resolve().then(()=>run({dir,file,artifact})).finally(()=>
    fs.rmSync(dir,{recursive:true,force:true}));
}
function client(env,{secret=env.RC012_NATIVE_NSIS_NONCE}={}){
  return new Promise((resolve,reject)=>{
    const pipe='\\\\.\\pipe\\'+env.RC012_NATIVE_NSIS_PIPE;
    const c=net.createConnection(pipe),parts=[];
    c.on('connect',()=>c.write('RC012_NATIVE_NSIS_REQUEST_V1 '+secret+'\n'));
    c.on('data',b=>parts.push(b));
    c.on('end',()=>resolve(Buffer.concat(parts).toString('utf8')));
    c.on('error',reject);
  });
}
test('Windows package handoff answers one exact in-memory challenge, no durable token',
  {skip:process.platform!=='win32'},async()=>{
    await fixture(async({dir,artifact})=>{
      const verified=await withWindowsOwnerNsisHandoff({artifact,plan,
        ownerApproval:receipt,launch:async env=>{
          assert.match(env.RC012_NATIVE_NSIS_PIPE,/^rc012-native-nsis-[a-f0-9]{48}$/);
          assert.match(env.RC012_NATIVE_NSIS_NONCE,/^[a-f0-9]{64}$/);
          assert.equal(await client(env),
            'RC012_NATIVE_NSIS_ADMIT_V1 '+env.RC012_NATIVE_NSIS_NONCE+'\n');
          return 'NATIVE_NSIS_EXIT_ZERO';
        }});
      assert.equal(verified.packageHandoffVerified,true);
      assert.equal(verified.ownerTaskMutated,false);
      assert.deepEqual(fs.readdirSync(dir),[
        'Remote-Commander-Unified-0.12.0-dev.99-Windows-x64.exe']);
    });
});
test('Windows handoff denies wrong nonce and post-read artifact drift',
  {skip:process.platform!=='win32'},async()=>{
    await fixture(async({artifact,file})=>{
      await assert.rejects(withWindowsOwnerNsisHandoff({artifact,plan,
        ownerApproval:receipt,launch:async env=>{
          assert.equal(await client(env,{secret:'f'.repeat(64)}),'');
          return 'NATIVE_NSIS_EXIT_ZERO';
        }}),{code:'RC012_NSIS_OWNER_HANDOFF_UNVERIFIED'});
      await assert.rejects(withWindowsOwnerNsisHandoff({artifact,plan,
        ownerApproval:receipt,launch:async env=>{
          fs.writeFileSync(file,Buffer.alloc(4096,0x3d));
          assert.equal(await client(env),'');
          return 'NATIVE_NSIS_EXIT_ZERO';
        }}),{code:'RC012_NSIS_OWNER_HANDOFF_UNVERIFIED'});
    });
});
test('Windows handoff refuses forged owner receipt before creating a pipe',
  {skip:process.platform!=='win32'},async()=>{
    await fixture(async({artifact})=>{
      let ran=false;
      await assert.rejects(withWindowsOwnerNsisHandoff({artifact,plan,
        ownerApproval:{...receipt,transactionId:'e'.repeat(64)},
        launch:async()=>{ran=true;}
      }),{code:'RC012_NSIS_OWNER_HANDOFF_APPROVAL_REQUIRED'});
      assert.equal(ran,false);
    });
});

test('PowerShell 5.1 NSIS client exchanges exact one-shot challenge and denies absent broker',
  {skip:process.platform!=='win32'},async()=>{
    // Fixed QA executable, matching the other native Windows PowerShell 5.1 fixtures.
    const powershell='C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
    const clientFile=path.resolve('packaging/unified/windows-nsis-handoff-client.ps1');
    async function invoke(env){
      return new Promise((resolve,reject)=>{
        const child=spawn(powershell,['-NoLogo','-NoProfile','-NonInteractive',
          '-File',clientFile],{shell:false,windowsHide:true,env:{
          ...process.env,...env}});
        const stdout=[],stderr=[];
        child.stdout.on('data',b=>stdout.push(b));
        child.stderr.on('data',b=>stderr.push(b));
        child.once('error',reject);
        child.once('close',code=>resolve({code,
          out:Buffer.concat(stdout).toString('utf8'),
          err:Buffer.concat(stderr).toString('utf8')}));
      });
    }
    const without=await invoke({RC012_NATIVE_NSIS_PIPE:'',
      RC012_NATIVE_NSIS_NONCE:''});
    assert.equal(without.code,50);
    await fixture(async({artifact})=>{
      const result=await withWindowsOwnerNsisHandoff({artifact,plan,
        ownerApproval:receipt,launch:async env=>{
          const observed=await invoke(env);
          assert.equal(observed.code,0,observed.err);
          assert.equal(observed.out,'RC012_NSIS_HANDOFF_PASS');
          return 'NATIVE_NSIS_EXIT_ZERO';
        }});
      assert.equal(result.packageHandoffVerified,true);
    });
});

test('NSIS owner package hook is one-shot and production Windows upgrade remains gated',()=>{
  const nsh=fs.readFileSync(new URL('../packaging/unified/legacy-inno-guard.nsh',import.meta.url),'utf8');
  const client=fs.readFileSync(new URL('../packaging/unified/windows-nsis-handoff-client.ps1',import.meta.url),'utf8');
  const adapter=fs.readFileSync(new URL('../tools/universal-install/native-os-adapters.mjs',import.meta.url),'utf8');
  assert.ok(nsh.includes('ReadEnvStr $R8 "RC012_NATIVE_NSIS_PIPE"'));
  assert.ok(nsh.includes('ReadEnvStr $R8 "RC012_NATIVE_NSIS_NONCE"'));
  assert.ok(nsh.includes('windows-nsis-handoff-client.ps1'));
  assert.ok(nsh.includes('${PROJECT_DIR}\\windows-nsis-handoff-client.ps1'));
  assert.ok(!nsh.includes('${__FILEDIR__}\\windows-nsis-handoff-client.ps1'));
  assert.ok(nsh.includes('nsExec::ExecToStack'));
  assert.ok(nsh.includes('StrCmp $R8 "0" rc012_native_init_complete'));
  assert.ok(nsh.includes('RC012_OWNER_NATIVE_UPGRADE_TRANSACTION_REQUIRED'));
  assert.ok(client.includes('$pipe.Connect(12000)'));
  assert.ok(client.includes('RC012_NATIVE_NSIS_ADMIT_V1'));
  assert.ok(adapter.includes("return true;"));
  assert.ok(adapter.includes("effectContext?.nativeOwnerApproval?.transactionId===plan.transactionId"));
});

test('production Windows upgrade launches exact signed NSIS via direct non-shell child, matching hosted positive lifecycle',()=>{
 const adapter=fs.readFileSync(
   new URL('../tools/universal-install/native-os-adapters.mjs',import.meta.url),'utf8');
 const broker=fs.readFileSync(
   new URL('../tools/universal-install/native-windows-nsis-handoff.mjs',import.meta.url),'utf8');
 assert.match(adapter,/function runWindowsNsisDirectAsync\(executable,env\)/);
 assert.match(adapter,/spawn\(executable,\['\/S'\],\{/);
 assert.match(adapter,/shell:false,windowsHide:true,timeout:180000/);
 assert.match(adapter,/stdio:'ignore'/);
 assert.match(adapter,/WINDOWS_NSIS_BASENAME\.test\(path\.win32\.basename\(executable\)\)/);
 assert.match(adapter,/Object\.keys\(env\)\.sort\(\)\.join\(','\)==='RC012_NATIVE_NSIS_NONCE,RC012_NATIVE_NSIS_PIPE'/);
 assert.match(adapter,/launch:env=>runWindowsNsisDirectAsync\(p,env\)/);
 assert.doesNotMatch(adapter,/runWindowsNsisPowerShellAsync/);
 assert.match(adapter,/withWindowsOwnerNsisHandoff\(/);
 assert.match(broker,/ownerApproval\.transactionId!==plan\.transactionId/);
 assert.match(broker,/socket\.end\('RC012_NATIVE_NSIS_ADMIT_V1 '/);
 assert.match(adapter,/if\(code!==0\|\|signal\)/);
});
