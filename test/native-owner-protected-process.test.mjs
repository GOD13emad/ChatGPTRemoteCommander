import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {createHash} from 'node:crypto';
import {createNativeProtectedProcess}
  from '../src/native-owner-protected-process.mjs';

const message='Approve one pinned Worker until revoked';
const digest=createHash('sha256').update(message).digest('hex');
const owner='a'.repeat(64);
const input=(uid,session=uid===null?'windows-wts-1':'linux-logind-c2')=>({message,digest,expectedOwnerUid:uid,
  expectedOwnerSidHash:owner,expectedOsSessionId:session});
function spawned(receipt,{code=0,stderr='',beforeClose}={}){
  const seen=[];
  function spawn(exe,args,opts){
    seen.push({exe,args,opts});
    const child=new EventEmitter();
    child.stdin=new PassThrough();
    child.stdout=new PassThrough();
    child.stderr=new PassThrough();
    const parts=[];
    child.stdin.on('data',x=>parts.push(x));
    child.stdin.once('finish',()=>{
      queueMicrotask(()=>{
        beforeClose?.({stdin:Buffer.concat(parts).toString('utf8')});
        child.stdout.end(receipt);
        child.stderr.end(stderr);
        child.emit('close',code);
      });
    });
    child.kill=()=>{child.emit('close',1);return true;};
    return child;
  }
  return {spawn,seen};
}
test('Windows native process verifies the exact digest and fixed executable',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'commander-hello-run-'));
  try{
    const exe=path.win32.join('C:\\Trusted','owner_hello_consent.exe');
    const contents=Buffer.from('fixture-native-owner-hello-v1');
    const mock=spawned(JSON.stringify({approved:true,digest}));
    const original=fs.readFileSync;
    // The test uses an ordinary local fixture path for hash verification.
    const realFile=path.join(root,'native-consent.bin');
    fs.writeFileSync(realFile,contents);
    const runner=createNativeProtectedProcess({platform:'win32',
      windowsHelperPath:exe,
      windowsHelperSha256:createHash('sha256').update(contents).digest('hex'),
      spawn:mock.spawn,verifyFile:()=>{}});
    // Under unit testing the fixed Windows-style path can't be opened on
    // Linux and is not an executable; this must safely reject, never spawn.
    const answer=await runner(input(null));
    assert.equal(answer,null);
    assert.equal(mock.seen.length,0);
    const winPath=process.platform==='win32'?path.win32.join(root,'native-consent.bin'):null;
    if(winPath){
      const live=createNativeProtectedProcess({platform:'win32',
        windowsHelperPath:winPath,
        windowsHelperSha256:createHash('sha256').update(contents).digest('hex'),
        spawn:mock.spawn,verifyFile:()=>{}});
      assert.deepEqual(await live(input(null)),{approved:true,digest});
      assert.equal(mock.seen.length,1);
      assert.deepEqual(mock.seen[0].args,['--consent',digest]);
      assert.equal(mock.seen[0].opts.shell,false);
    }
    assert.ok(original);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('Linux polkit invocation is fixed-purpose, UID-bound, and refuses forged receipt',async()=>{
  const mock=spawned(JSON.stringify({approved:true,digest,ownerUid:1000,osSessionId:'linux-logind-c2'}));
  const runner=createNativeProtectedProcess({platform:'linux',
    spawn:mock.spawn,verifyFile:()=>{}});
  assert.deepEqual(await runner(input(1000)),{approved:true,digest,ownerUid:1000,osSessionId:'linux-logind-c2'});
  assert.equal(mock.seen.length,1);
  assert.equal(mock.seen[0].exe,'/usr/bin/pkexec');
  assert.deepEqual(mock.seen[0].args,[
    '/usr/lib/chatgpt-remote-commander/bin/owner-polkit-consent',
    '--consent',digest,'linux-logind-c2']);
  const forged=spawned(JSON.stringify({approved:true,digest,ownerUid:1001,osSessionId:'linux-logind-c2'}));
  assert.equal(await createNativeProtectedProcess({
    platform:'linux',spawn:forged.spawn,verifyFile:()=>{}
  })(input(1000)),null);
  const otherSeat=spawned(JSON.stringify({approved:true,digest,ownerUid:1000,
    osSessionId:'linux-logind-c1'}));
  const otherRunner=createNativeProtectedProcess({platform:'linux',
    spawn:otherSeat.spawn,verifyFile:()=>{}});
  assert.equal(await otherRunner(input(1000)),null);
  const spoofedSession=spawned(JSON.stringify({approved:true,digest,ownerUid:1000,
    osSessionId:'linux-logind-c2'}));
  assert.equal(await createNativeProtectedProcess({platform:'linux',
    spawn:spoofedSession.spawn,verifyFile:()=>{}
  })(input(1000,'windows-wts-1')),null);
  assert.equal(spoofedSession.seen.length,0);
  const tampered=await runner({...input(1000),digest:'f'.repeat(64)});
  assert.equal(tampered,null);
  assert.equal(mock.seen.length,1);
});
test('malformed, extra fields, callback errors and oversized replies deny',async()=>{
  const fake=createNativeProtectedProcess({platform:'linux',
    verifyFile:()=>{},spawn:spawned(
      JSON.stringify({approved:true,digest,ownerUid:1000,extra:true})).spawn});
  assert.equal(await fake(input(1000)),null);
  assert.equal(await fake({...input(1000),extra:1}),null);
  const fail=createNativeProtectedProcess({platform:'linux',
    verifyFile:()=>{throw Error('missing OS helper')},
    spawn:()=>{throw Error('must never be invoked')}});
  assert.equal(await fail(input(1000)),null);
  const over=createNativeProtectedProcess({platform:'linux',
    verifyFile:()=>{},spawn:spawned('x'.repeat(1025)).spawn});
  assert.equal(await over(input(1000)),null);
});

test('Windows native helper ignores ambient SystemRoot and WINDIR',async(t)=>{
  if(process.platform!=='win32'){t.skip('Windows native child env');return;}
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'commander-hello-env-'));
  const originalRoot=process.env.SystemRoot,originalWindir=process.env.WINDIR;
  try{
    const exe=path.join(dir,'consent-fixture.exe');
    const bytes=Buffer.from('native-owner-helper-env-fixture');
    fs.writeFileSync(exe,bytes);
    const mock=spawned(JSON.stringify({approved:true,digest}));
    const runner=createNativeProtectedProcess({
      platform:'win32',windowsHelperPath:exe,
      windowsHelperSha256:createHash('sha256').update(bytes).digest('hex'),
      spawn:mock.spawn,verifyFile:()=>{}
    });
    process.env.SystemRoot='C:\\attacker-controlled-root';
    process.env.WINDIR='C:\\attacker-controlled-root';
    assert.deepEqual(await runner(input(null)),{approved:true,digest});
    assert.equal(mock.seen.length,1);
    assert.equal(mock.seen[0].opts.env.SystemRoot,'C:\\Windows');
    assert.equal(mock.seen[0].opts.env.WINDIR,'C:\\Windows');
    assert.equal(mock.seen[0].opts.shell,false);
  }finally{
    if(originalRoot===undefined)delete process.env.SystemRoot;
    else process.env.SystemRoot=originalRoot;
    if(originalWindir===undefined)delete process.env.WINDIR;
    else process.env.WINDIR=originalWindir;
    fs.rmSync(dir,{recursive:true,force:true});
  }
});