// Cross-layer unit handshake: the runner's strict OS receipt must be accepted
// by the shared J01 owner-presence validator for the SAME logind seat only.
// All OS execution is mocked; no polkit request or grant is issued here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {createHash} from 'node:crypto';
import {createNativeProtectedProcess}
  from '../src/native-owner-protected-process.mjs';
import {createProtectedOwnerPresence}
  from '../src/native-owner-protected-presence.mjs';

const owner='a'.repeat(64),session='linux-logind-c2';
const seat=()=>({
  ownerSidHash:owner,osSessionId:session,seatId:'seat0',
  displayId:':0',sessionType:'x11'
});
const request=()=>({
  title:'Remote Commander owner confirmation',
  message:'Approve one scoped Worker on this exact host and owner seat',
  expectedOwnerSidHash:owner,expectedOsSessionId:session,
  expectedOwnerUid:1000
});
function mockProtectedSpawn(replySession){
  const invocations=[];
  function spawn(executable,args,options){
    invocations.push({executable,args,options});
    const child=new EventEmitter();
    child.stdin=new PassThrough();
    child.stdout=new PassThrough();
    child.stderr=new PassThrough();
    const chunks=[];
    child.stdin.on('data',data=>chunks.push(data));
    child.stdin.once('finish',()=>queueMicrotask(()=>{
      const body=Buffer.concat(chunks).toString('utf8');
      assert.ok(body.endsWith('\n'));
      const hash=createHash('sha256').update(body.slice(0,-1)).digest('hex');
      child.stdout.end(JSON.stringify({
        approved:true,digest:hash,ownerUid:1000,osSessionId:replySession
      }));
      child.stderr.end('');
      child.emit('close',0);
    }));
    child.kill=()=>{child.emit('close',1);return true;};
    return child;
  }
  return {spawn,invocations};
}
function verifier(replySession){
  const child=mockProtectedSpawn(replySession);
  const runner=createNativeProtectedProcess({
    platform:'linux',spawn:child.spawn,verifyFile:()=>{}
  });
  const broker=createProtectedOwnerPresence({
    getOwnerSessionSnapshot:async()=>seat(),
    runProtectedNativeConfirmation:runner
  });
  return {broker,...child};
}

test('native Linux runner and J01 presence agree on exact owner seat and digest',async()=>{
  const {broker,invocations}=verifier(session);
  assert.equal(await broker.requestConsent(request()),true);
  assert.equal(invocations.length,1);
  assert.equal(invocations[0].executable,'/usr/bin/pkexec');
  assert.equal(invocations[0].args[3],session);
  assert.equal(invocations[0].options.shell,false);
});

test('native Linux runner and J01 presence reject a different same-UID logind seat',async()=>{
  const {broker,invocations}=verifier('linux-logind-c3');
  assert.equal(await broker.requestConsent(request()),false);
  assert.equal(invocations.length,1);
});
