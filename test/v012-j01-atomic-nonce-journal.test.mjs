import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {V2GrantRegistry} from '../src/v2-grant-registry.mjs';
import {createV012J01AtomicNonceJournal}
  from '../src/v012-j01-atomic-nonce-journal.mjs';

const RP='review.owner.example';
const CRED=Buffer.alloc(32,47).toString('base64url');
function fixture(t,pinOverrides={}){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rc012-j01-ledger-'));
  let now=Date.now();
  const registry=new V2GrantRegistry({directory:dir,
    authorizeAdministration:async()=>false,now:()=>now});
  t.after(()=>{try{registry.close();}catch(e){if(e.code!=='ERR_INVALID_STATE')throw e;}fs.rmSync(dir,{recursive:true,force:true});});
  const pin=Object.freeze({
    issuer:'owner-rp',ownerAccountId:'real-owner-placeholder',
    hostId:'owner-host',profileId:'default',chatPrincipal:'chat-owner',
    credentialId:CRED,rpId:RP,
    publicKeyFingerprint:'a'.repeat(64),policyDigest:'b'.repeat(64),
    revocationEpoch:1,...pinOverrides
  });
  const seed=()=>{
    // ONLY the TEST fixture may seed. No production code exports enrollment.
    registry.db.prepare('INSERT INTO v2_j01_protected_credentials '+
      '(issuer,owner_account,host,profile,chat_principal,credential_id,'+
      'rp_id,public_key_fingerprint,policy_digest,revocation_epoch,sign_count,status) '+
      'VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(
        pin.issuer,pin.ownerAccountId,pin.hostId,pin.profileId,pin.chatPrincipal,
        pin.credentialId,pin.rpId,pin.publicKeyFingerprint,pin.policyDigest,
        pin.revocationEpoch,0,'ACTIVE'
      );
  };
  const make=()=>createV012J01AtomicNonceJournal({
    grantRegistry:registry,pinnedEnrollment:pin,now:()=>now});
  const claim=(overrides={})=>({
    consentNonce:randomUUID(),operationId:'system-status-canary',
    incidentId:'case-1',credentialId:CRED,signCount:1,
    grantSha256:'c'.repeat(64),expiresAtMs:now+60_000,...overrides
  });
  const archive=(sha='c'.repeat(64),overrides={})=>({
    grant:{},grantSha256:sha,enrolledPublicKeyFingerprint:pin.publicKeyFingerprint,
    rpId:RP,origin:'https://'+RP,attestedCaller:pin.chatPrincipal,
    ...overrides
  });
  return {registry,pin,seed,make,claim,archive,get now(){return now;},
    advance:ms=>{now+=ms;}};
}

test('reuses existing protected V2 SQLite file with NO second auth DB or implicit enrollment',t=>{
  const f=fixture(t),j=f.make();
  assert.equal(f.registry.db.prepare('PRAGMA user_version').get().user_version,3);
  assert.deepEqual(fs.readdirSync(f.registry.directory).filter(n=>n.endsWith('.sqlite')),
    ['v2-access.sqlite']);
  assert.equal(j.inspect().current,false);
  assert.deepEqual(j.consumeNonce(f.claim()),
    {consumed:false,counterAccepted:false});
  assert.equal(j.inspect().claimed,0);
  assert.equal(f.registry.db.prepare('SELECT COUNT(*) AS n FROM v2_worker_grants').get().n,0);
});

test('one signed-verifier-bound nonce and monotonic counter is consumed once and archived once',t=>{
  const f=fixture(t),j=f.make();f.seed();
  const request=f.claim();
  assert.deepEqual(j.consumeNonce(request),{consumed:true,counterAccepted:true});
  assert.equal(j.inspect().counter,1);
  assert.equal(j.inspect().claimed,1);
  assert.deepEqual(j.consumeNonce(request),{consumed:false,counterAccepted:false});
  assert.deepEqual(j.archiveExactGrant(f.archive()),{archived:true});
  assert.deepEqual(j.archiveExactGrant(f.archive()),{archived:false});
  assert.equal(f.registry.db.prepare(
    'SELECT COUNT(*) AS n FROM v2_worker_tool_grants').get().n,0);
  assert.throws(()=>f.registry.db.exec(
    "DELETE FROM v2_j01_nonce_claims"),/APPEND_ONLY/);
});

test('nonzero counter cannot repeat or decrease; increasing counter succeeds',t=>{
  const f=fixture(t),j=f.make();f.seed();
  assert.equal(j.consumeNonce(f.claim()).consumed,true);
  assert.equal(j.consumeNonce(f.claim({
    grantSha256:'d'.repeat(64),signCount:1})).consumed,false);
  assert.equal(j.consumeNonce(f.claim({
    grantSha256:'e'.repeat(64),signCount:0})).consumed,false);
  assert.equal(j.consumeNonce(f.claim({
    grantSha256:'f'.repeat(64),signCount:2})).consumed,true);
  assert.equal(j.inspect().counter,2);
});
test('passkey zero counter is allowed ONLY with unique one-time nonces',t=>{
  const f=fixture(t),j=f.make();f.seed();
  const first=f.claim({signCount:0});
  assert.equal(j.consumeNonce(first).consumed,true);
  assert.equal(j.consumeNonce(first).consumed,false);
  assert.equal(j.consumeNonce(f.claim({
    grantSha256:'f'.repeat(64),signCount:0})).consumed,true);
  assert.equal(j.inspect().counter,0);
});
test('fresh nonce cannot reuse a signed grant digest, even for other operation',t=>{
  const f=fixture(t),j=f.make();f.seed();
  assert.equal(j.consumeNonce(f.claim()).consumed,true);
  assert.equal(j.consumeNonce(f.claim({
    operationId:'another-read',signCount:2})).consumed,false);
  assert.equal(j.inspect().claimed,1);
});
test('revocation epoch invalidates unarchived signature and every later nonce',t=>{
  const f=fixture(t),j=f.make();f.seed();
  assert.equal(j.consumeNonce(f.claim()).consumed,true);
  f.registry.db.exec(
    "UPDATE v2_j01_protected_credentials "+
    "SET status='REVOKED',revocation_epoch=revocation_epoch+1");
  assert.deepEqual(j.archiveExactGrant(f.archive()),{archived:false});
  assert.deepEqual(j.consumeNonce(f.claim({
    grantSha256:'d'.repeat(64),signCount:2})),{
      consumed:false,counterAccepted:false
    });
  assert.equal(j.inspect().current,false);
});
test('policy digest rotation denies stale pin until separately accepted',t=>{
  const f=fixture(t),j=f.make();f.seed();
  f.registry.db.prepare('UPDATE v2_j01_protected_credentials SET policy_digest=?')
    .run('e'.repeat(64));
  assert.equal(j.consumeNonce(f.claim()).consumed,false);
  assert.equal(j.inspect().claimed,0);
});
test('stale claim expires and cannot be archived after expiration',t=>{
  const f=fixture(t),j=f.make();f.seed();
  const first=f.claim({expiresAtMs:f.now+10});
  assert.equal(j.consumeNonce(first).consumed,true);
  f.advance(20);
  assert.deepEqual(j.archiveExactGrant(f.archive()),{archived:false});
  assert.equal(j.consumeNonce(f.claim({
    expiresAtMs:f.now-1,grantSha256:'e'.repeat(64),signCount:2})).consumed,false);
});
test('parallel eight same-nonce submissions win exactly once',async t=>{
  const f=fixture(t),j=f.make();f.seed();
  const claim=f.claim({signCount:0});
  const results=await Promise.all(Array.from({length:8},()=>j.consumeNonce(claim)));
  assert.equal(results.filter(x=>x.consumed).length,1);
  assert.equal(j.inspect().claimed,1);
});
test('forged credential/operation and unsafe getters/proxies are rejected before writes',t=>{
  const f=fixture(t),j=f.make();f.seed();
  assert.equal(j.consumeNonce(f.claim({credentialId:'other-id'})).consumed,false);
  assert.equal(j.consumeNonce(f.claim({operationId:'x;DROP TABLE'})).consumed,false);
  assert.throws(()=>j.consumeNonce(new Proxy(f.claim(),{})),
    /RC012_J01_NONCE_CLAIM_INVALID/);
  const x=f.claim();Object.defineProperty(x,'consentNonce',{get(){throw Error('SIDE_EFFECT')}});
  assert.throws(()=>j.consumeNonce(x),/RC012_J01_NONCE_CLAIM_INVALID/);
  assert.equal(j.inspect().claimed,0);
});
test('archive requires pinned rp, credential fingerprint and current claimed digest',t=>{
  const f=fixture(t),j=f.make();f.seed();
  assert.equal(j.archiveExactGrant(f.archive()).archived,false);
  assert.equal(j.consumeNonce(f.claim()).consumed,true);
  assert.equal(j.archiveExactGrant(f.archive('d'.repeat(64))).archived,false);
  assert.equal(j.archiveExactGrant(f.archive('c'.repeat(64),{rpId:'evil.example'})).archived,false);
  assert.equal(j.archiveExactGrant(f.archive('c'.repeat(64),{
    enrolledPublicKeyFingerprint:'f'.repeat(64)})).archived,false);
  assert.equal(j.archiveExactGrant(f.archive()).archived,true);
});
test('closed existing registry refuses further writes rather than minting a new DB',t=>{
  const f=fixture(t);const j=f.make();f.seed();
  f.registry.close();
  assert.throws(()=>j.consumeNonce(f.claim()));
});

import {generateKeyPairSync,createHash,sign} from 'node:crypto';
import {createJ01WebAuthnVerifier,j01WebAuthnChallenge}
  from '../src/gui-j01-webauthn-verifier.mjs';

test('full synthetic ES256 verifier writes nonce and counter into SAME V2 registry and denies replay',async t=>{
  // The key pair and owner-screen flag are TEST INPUTS, not real WebAuthn
  // enrollment, protected display, ChatGPT account proof or Worker approval.
  const key=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const fingerprint=createHash('sha256')
    .update(key.publicKey.export({type:'spki',format:'der'})).digest('hex');
  const f=fixture(t,{publicKeyFingerprint:fingerprint});
  const journal=f.make();f.seed();
  const nonce=randomUUID(),issuedAtMs=f.now;
  const p={
    protocol:'Commander-J01-OS-OWNER-GRANT-V1',
    origin:'OS_PROTECTED_OWNER_SIGNER',
    signerPrincipal:'qa-j01-signer',keyId:'qa-j01-key',
    incidentId:'case-1',operationId:'system-status-canary',
    callerPrincipal:f.pin.chatPrincipal,
    ownerPrincipal:'QA_OWNER',sessionId:'1',seatId:'seat',
    displayId:'display',consentNonce:nonce,
    requestedInput:{pointer:true,keyboard:false},ttlSeconds:15,
    issuedAtMs,expiresAtMs:issuedAtMs+14_000,ownerInteracted:true
  };
  const expected={
    incidentId:p.incidentId,operationId:p.operationId,
    callerPrincipal:p.callerPrincipal,
    session:{ownerPrincipal:p.ownerPrincipal,sessionId:p.sessionId,
      seatId:p.seatId,displayId:p.displayId},
    consentNonce:nonce,requestedInput:p.requestedInput,
    ttlSeconds:p.ttlSeconds
  };
  const auth=Buffer.alloc(37);
  createHash('sha256').update(RP).digest().copy(auth,0);
  auth[32]=0x05;auth.writeUInt32BE(1,33);
  const c=Buffer.from(JSON.stringify({
    type:'webauthn.get',challenge:j01WebAuthnChallenge(p),
    origin:'https://'+RP,crossOrigin:false
  }));
  const signature=sign('sha256',
    Buffer.concat([auth,createHash('sha256').update(c).digest()]),
    key.privateKey);
  const signedOwnerGrant={payload:p,webAuthnAssertion:{
    credentialId:CRED,clientDataJSON:c.toString('base64url'),
    authenticatorData:auth.toString('base64url'),
    signature:signature.toString('base64url')
  }};
  const verify=createJ01WebAuthnVerifier({
    enrolledPublicKey:key.publicKey,enrolledCredentialId:CRED,
    rpId:RP,origin:'https://'+RP,
    signerPrincipal:p.signerPrincipal,keyId:p.keyId,
    consumeNonce:journal.consumeNonce,
    archiveExactGrant:journal.archiveExactGrant,
    clock:()=>f.now
  });
  const result=await verify({signedOwnerGrant,expected});
  assert.equal(result.verified,true);
  assert.equal(result.grantConsumed,true);
  assert.equal(result.archiveConfirmed,true);
  assert.equal(journal.inspect().claimed,1);
  assert.equal(journal.inspect().counter,1);
  const replay=await verify({signedOwnerGrant,expected});
  assert.equal(replay.verified,false);
  assert.equal(replay.code,'J01_REPLAY_OR_COUNTER_NOT_RESERVED');
  assert.equal(f.registry.db.prepare('SELECT COUNT(*) AS n FROM v2_worker_grants').get().n,0);
  assert.equal(f.registry.db.prepare('SELECT COUNT(*) AS n FROM v2_worker_tool_grants').get().n,0);
});

test('noncanonical credentials and RP IDs cannot bootstrap a journal',t=>{
  const f=fixture(t);
  for(const rpId of ['localhost','bad.example/evil','Bad.Example','-bad.example','bad..example']){
    assert.throws(()=>createV012J01AtomicNonceJournal({
      grantRegistry:f.registry,pinnedEnrollment:{...f.pin,rpId}
    }),/RC012_J01_PIN_INVALID/);
  }
  assert.throws(()=>createV012J01AtomicNonceJournal({
    grantRegistry:f.registry,
    pinnedEnrollment:{...f.pin,credentialId:'A'.repeat(21)+'B'}
  }),/RC012_J01_PIN_INVALID/);
});
test('archive refuses untrusted HTTPS origin even if caller claims pinned RP',t=>{
  const f=fixture(t),j=f.make();f.seed();
  assert.equal(j.consumeNonce(f.claim()).consumed,true);
  assert.deepEqual(j.archiveExactGrant(f.archive('c'.repeat(64),{
    origin:'https://phishing.owner.example'
  })),{archived:false});
  assert.deepEqual(j.archiveExactGrant(f.archive()),{archived:true});
});
test('claim journal rejects UPDATE of identity fields even before archival',t=>{
  const f=fixture(t),j=f.make();f.seed();
  assert.equal(j.consumeNonce(f.claim()).consumed,true);
  assert.throws(()=>f.registry.db.exec(
    "UPDATE v2_j01_nonce_claims SET grant_sha256='"+'f'.repeat(64)+"'"
  ),/APPEND_ONLY/);
  assert.equal(j.inspect().claimed,1);
});

test('nonprimitive claim scalar fields never invoke coercion hooks',t=>{
  const f=fixture(t),j=f.make();f.seed();
  let called=0;
  const hostile={toString(){called++;return 'c'.repeat(64);}};
  assert.deepEqual(j.consumeNonce(f.claim({grantSha256:hostile})),
    {consumed:false,counterAccepted:false});
  assert.equal(called,0);
  assert.equal(j.inspect().claimed,0);
});
test('nonce expiry is evaluated while the registry write transaction is held',t=>{
  const f=fixture(t);f.make();f.seed();
  assert.equal(typeof f.registry.db.isTransaction,'boolean');
  const j=createV012J01AtomicNonceJournal({
    grantRegistry:f.registry,pinnedEnrollment:f.pin,
    now:()=>f.now+(f.registry.db.isTransaction?20:0)
  });
  assert.deepEqual(j.consumeNonce(f.claim({expiresAtMs:f.now+10})),
    {consumed:false,counterAccepted:false});
  assert.equal(j.inspect().claimed,0);
});
