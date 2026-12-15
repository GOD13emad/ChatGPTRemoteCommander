// OS authorization unit tests. Polkit system bus and real user prompts are
// NEVER invoked in this fixture: dependency callbacks are purely simulated.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {createLinuxPolkitProtectedRunner,verifyPinnedLinuxPolkitPolicyBytes}
  from '../src/native-owner-polkit-authority-linux.mjs';
import {createProtectedOwnerPresence}
  from '../src/native-owner-protected-presence.mjs';

const uid=1000,owner='a'.repeat(64),session='linux-logind-c2';
const message='Approve one pinned owner pair until revoked';
const digest=createHash('sha256').update(message).digest('hex');
const input=()=>({message,digest,expectedOwnerUid:uid,
  expectedOwnerSidHash:owner,expectedOsSessionId:session});
const seat=()=>({ownerSidHash:owner,osSessionId:session,
  seatId:'seat0',displayId:'polkit-c2',sessionType:'wayland'});
const sessionRecord=()=>({id:'c2',uid,leader:4123,
  active:'yes',remote:'no',klass:'user',state:'active',type:'wayland',scope:'session-c2.scope'});
function backend(overrides={}){
  const events=[];
  const opts={
    platform:'linux',ownerUid:uid,
    checkPolicy:()=>{events.push('policy');return true;},
    trustExecutable:p=>{events.push(['trusted',p]);},
    readSeat:async id=>{events.push(['seat',id]);return sessionRecord();},
    selectSeatSubject:(seat,ownerUid)=>{
      events.push(['subject',seat.id,ownerUid]);return {pid:3680,start:'12345678'};
    },
    execute:async(file,args,timeoutMs)=>{
      events.push(['os-auth',file,args,timeoutMs]);
      return {code:0,stdout:'',stderr:''};
    },
    ...overrides
  };
  return {runner:createLinuxPolkitProtectedRunner(opts),events};
}
test('Polkit owner prompt uses fixed action and exact logind process with NO untrusted details',async()=>{
  const {runner,events}=backend();
  assert.deepEqual(await runner(input()),{approved:true,digest,ownerUid:uid,
    osSessionId:session});
  const auth=events.find(e=>Array.isArray(e)&&e[0]==='os-auth');
  assert.equal(auth[1],'/usr/bin/pkcheck');
  assert.deepEqual(auth[2],[
    '--action-id','org.chatgpt.remotecommander.owner.enableOnce',
    '--process','3680,12345678,1000','--allow-user-interaction'
  ]);
  assert.equal(events.filter(e=>Array.isArray(e)&&e[0]==='seat').length,2);
});
test('unverified owner/remote seat/different logind process cannot request OS auth',async()=>{
  let executed=0;
  const noExecute=async()=>{executed++;return {code:0,stdout:'',stderr:''};};
  const cases=[
    backend({execute:noExecute,checkPolicy:()=>false}),
    backend({execute:noExecute,readSeat:async()=>({...sessionRecord(),remote:'yes'})}),
    backend({execute:noExecute,readSeat:async()=>({...sessionRecord(),uid:1001})}),
    backend({execute:noExecute,selectSeatSubject:()=>null})
  ];
  for(const candidate of cases)assert.equal(await candidate.runner(input()),null);
  const own=backend({execute:noExecute});
  assert.equal(await own.runner({...input(),expectedOwnerUid:1001}),null);
  assert.equal(await own.runner({...input(),expectedOsSessionId:'windows-wts-1'}),null);
  assert.equal(await own.runner({...input(),digest:'f'.repeat(64)}),null);
  assert.equal(await own.runner({...input(),extra:true}),null);
  assert.equal(executed,0);
});
test('real polkit 127 prints an escaped status line even after a successful OS prompt',async()=>{
  const canonical='polkit\\56result=auth_admin\n';
  const success=backend({execute:async()=>({code:0,stdout:canonical,stderr:''})});
  assert.deepEqual(await success.runner(input()),{
    approved:true,digest,ownerUid:uid,osSessionId:session
  });
  const falseSuccess=backend({execute:async()=>({code:2,stdout:canonical,stderr:''})});
  assert.equal(await falseSuccess.runner(input()),null);
  const tampered=backend({execute:async()=>({code:0,stdout:canonical+'extra',stderr:''})});
  assert.equal(await tampered.runner(input()),null);
});
test('OS denial, stale process and logind drift always return no approval',async()=>{
  const denied=backend({execute:async()=>({code:1,stdout:'',stderr:''})});
  assert.equal(await denied.runner(input()),null);
  const untrustedDetail=backend({execute:async()=>({
    code:127,stdout:'',
    stderr:'Polkit NotAuthorized: only trusted callers may pass details'
  })});
  assert.equal(await untrustedDetail.runner(input()),null);
  let reads=0;
  const drift=backend({readSeat:async()=>{
    reads++;return {...sessionRecord(),leader:reads===1?4123:4242};
  }});
  assert.equal(await drift.runner(input()),null);
  let selected=0;
  const subjectDrift=backend({selectSeatSubject:()=>{
    selected++;return {pid:selected===1?3680:3687,start:'12345678'};
  }});
  assert.equal(await subjectDrift.runner(input()),null);
  const suspicious=backend({execute:async()=>({code:0,stdout:'unexpected',stderr:''})});
  assert.equal(await suspicious.runner(input()),null);
});
test('Polkit response composes with the original protected J01 owner challenge',async()=>{
  const {runner,events}=backend();
  const proof=createProtectedOwnerPresence({
    getOwnerSessionSnapshot:async()=>seat(),
    runProtectedNativeConfirmation:runner
  });
  assert.equal(await proof.requestConsent({
    title:'Remote Commander',message:'Approve this pinned owner pair',
    expectedOwnerUid:uid,expectedOwnerSidHash:owner,expectedOsSessionId:session
  }),true);
  const auth=events.filter(e=>Array.isArray(e)&&e[0]==='os-auth');
  assert.equal(auth.length,1);
  // Only immutable OS action identity and process subject cross the Polkit
  // trust boundary. J01 binds the challenge digest to its own request/receipt.
  const argumentsUsed=auth[0][2];
  assert.deepEqual(argumentsUsed,[
    '--action-id','org.chatgpt.remotecommander.owner.enableOnce',
    '--process','3680,12345678,1000','--allow-user-interaction'
  ]);
  assert.equal(argumentsUsed.includes('--detail'),false);
});
test('unsupported platforms or missing owner UID cannot build an auth runner',()=>{
  assert.throws(()=>createLinuxPolkitProtectedRunner({platform:'win32',ownerUid:1000}));
  assert.throws(()=>createLinuxPolkitProtectedRunner({platform:'linux',ownerUid:null}));
});

test('root-owned static Polkit action describes one-time owner pairing without retained authorization',()=>{
  const policy=fs.readFileSync(new URL(
    '../native/linux-owner-polkit/org.chatgpt.remotecommander.owner.policy',
    import.meta.url),'utf8');
  assert.match(policy,/<action id="org\.chatgpt\.remotecommander\.owner\.enableOnce">/);
  assert.match(policy,/Authenticate to enable the trusted Remote Commander owner pairing until you revoke it/);
  assert.match(policy,/<allow_any>no<\/allow_any>/);
  assert.match(policy,/<allow_inactive>no<\/allow_inactive>/);
  assert.match(policy,/<allow_active>auth_admin<\/allow_active>/);
  assert.doesNotMatch(policy,/auth_(?:self|admin)_keep/);
});

test('installed root-owned Polkit policy is accepted by exact compiled source digest, never a missing Core-relative source file',()=>{
  const policy=fs.readFileSync(new URL(
    '../native/linux-owner-polkit/org.chatgpt.remotecommander.owner.policy',
    import.meta.url));
  const expected='8f59fc97d1890ca8e6d3afb174874d4821fd1d50c24af036b3bf2b363785be6f';
  assert.equal(createHash('sha256').update(policy).digest('hex'),expected);
  assert.equal(verifyPinnedLinuxPolkitPolicyBytes(policy),true);
  const corrupted=Buffer.from(policy);
  corrupted[20]^=1;
  for(const variant of [
    corrupted,Buffer.concat([policy,Buffer.from('\n')]),
    policy.subarray(0,policy.length-1),
    Buffer.from(policy.toString('utf8').replace('<allow_active>auth_admin</allow_active>',
      '<allow_active>yes</allow_active>')),
    Buffer.alloc(0),null,'a malicious string'
  ]){
    assert.throws(()=>verifyPinnedLinuxPolkitPolicyBytes(variant),
      {code:'RC012_POLKIT_POLICY_SOURCE_MISMATCH'});
  }
});
