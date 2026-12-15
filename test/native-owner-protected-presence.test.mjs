import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createProtectedOwnerPresence}
  from '../src/native-owner-protected-presence.mjs';

const owner='a'.repeat(64);
const seat=()=>({
  ownerSidHash:owner,osSessionId:'windows-wts-1',
  seatId:'wts-1',displayId:'WinSta0/Default',sessionType:'windows'
});
const input=()=>({
  title:'Commander trusted owner enrollment',
  message:'Approve one scoped Worker on this host until revoked',
  expectedOwnerSidHash:owner,expectedOsSessionId:'windows-wts-1',
  expectedOwnerUid:null
});
test('single native OS verification binds the exact summary and one fresh challenge',async()=>{
  let snapshots=0,probes=0;
  const verifier=createProtectedOwnerPresence({
    getOwnerSessionSnapshot:async()=>{snapshots++;return seat();},
    runProtectedNativeConfirmation:async p=>{
      probes++;
      assert.match(p.message,/One-time owner challenge: [a-f0-9]{32}/);
      assert.match(p.message,/Approve one scoped Worker/);
      assert.equal(createHash('sha256').update(p.message).digest('hex'),p.digest);
      return {approved:true,digest:p.digest};
    }
  });
  assert.equal(await verifier.requestConsent(input()),true);
  assert.equal(snapshots,2);
  assert.equal(probes,1);
});
test('denials, extras, replayable fixed digest and unsafe output do not grant',async()=>{
  for(const fake of [
    p=>({approved:false,digest:p.digest}),
    p=>({approved:true,digest:'f'.repeat(64)}),
    p=>({approved:true,digest:p.digest,extra:'caller-injected'}),
    p=>new Proxy({approved:true,digest:p.digest},{})
  ]){
    const v=createProtectedOwnerPresence({
      getOwnerSessionSnapshot:async()=>seat(),
      runProtectedNativeConfirmation:async p=>fake(p)
    });
    assert.equal(await v.requestConsent(input()),false);
  }
});
test('owner or OS session drift after OS approval denies',async()=>{
  let n=0;
  const v=createProtectedOwnerPresence({
    getOwnerSessionSnapshot:async()=>{n++;return n===1?seat():
      {...seat(),osSessionId:'windows-wts-2'};},
    runProtectedNativeConfirmation:async p=>({approved:true,digest:p.digest})
  });
  assert.equal(await v.requestConsent(input()),false);
});
test('missing owner, inaccessible native consent and expired approval deny',async()=>{
  let calls=0;
  const missing=createProtectedOwnerPresence({
    getOwnerSessionSnapshot:async()=>({...seat(),ownerSidHash:'b'.repeat(64)}),
    runProtectedNativeConfirmation:async()=>{calls++;return null;}
  });
  assert.equal(await missing.requestConsent(input()),false);
  assert.equal(calls,0);
  const offline=createProtectedOwnerPresence({
    getOwnerSessionSnapshot:async()=>seat(),
    runProtectedNativeConfirmation:async()=>{throw Error('OS_AUTH_UNAVAILABLE')}
  });
  assert.equal(await offline.requestConsent(input()),false);
  let t=1000;
  const stale=createProtectedOwnerPresence({
    getOwnerSessionSnapshot:async()=>seat(),now:()=>t,maxDurationMs:5000,
    runProtectedNativeConfirmation:async p=>{
      t+=5001;
      return {approved:true,digest:p.digest};
    }
  });
  assert.equal(await stale.requestConsent(input()),false);
});
test('Linux Polkit UID must match caller, never trust an extra platform field',async()=>{
  const linuxSeat=()=>({...seat(),osSessionId:'linux-logind-8',
    seatId:'seat0',displayId:':0',sessionType:'x11'});
  const request={...input(),expectedOsSessionId:'linux-logind-8',
    expectedOwnerUid:1000};
  const okay=createProtectedOwnerPresence({
    getOwnerSessionSnapshot:async()=>linuxSeat(),
    runProtectedNativeConfirmation:async p=>({
      approved:true,digest:p.digest,ownerUid:1000,osSessionId:'linux-logind-8'
    })
  });
  assert.equal(await okay.requestConsent(request),true);
  const forged=createProtectedOwnerPresence({
    getOwnerSessionSnapshot:async()=>linuxSeat(),
    runProtectedNativeConfirmation:async p=>({
      approved:true,digest:p.digest,ownerUid:1001,osSessionId:'linux-logind-8'
    })
  });
  assert.equal(await forged.requestConsent(request),false);
  const otherSession=createProtectedOwnerPresence({
    getOwnerSessionSnapshot:async()=>linuxSeat(),
    runProtectedNativeConfirmation:async p=>({
      approved:true,digest:p.digest,ownerUid:1000,
      osSessionId:'linux-logind-9'
    })
  });
  assert.equal(await otherSession.requestConsent(request),false);
  const oldReceipt=createProtectedOwnerPresence({
    getOwnerSessionSnapshot:async()=>linuxSeat(),
    runProtectedNativeConfirmation:async p=>({
      approved:true,digest:p.digest,ownerUid:1000
    })
  });
  assert.equal(await oldReceipt.requestConsent(request),false);
});
