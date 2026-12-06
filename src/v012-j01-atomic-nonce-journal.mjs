// Atomic WebAuthn replay/counter ledger using the EXISTING V2GrantRegistry SQLite authority.
// This is a storage/verification adapter, NOT owner enrollment, protected transaction
// display, a J01 grant issuer or permission to operate a Worker. A separately
// qualified OS-protected authority must provision/revoke enrolled credential rows.
// Never use the QA fixture's self-declared "protected display" label as evidence.
import {isProxy} from 'node:util/types';

import {V2GrantRegistry} from './v2-grant-registry.mjs';

const HEX=/^[a-f0-9]{64}$/;
const ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const CREDENTIAL=/^[A-Za-z0-9_-]{22,1366}$/;
const RP=/^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const PIN_FIELDS=Object.freeze([
  'issuer','ownerAccountId','hostId','profileId','chatPrincipal',
  'credentialId','rpId','publicKeyFingerprint','policyDigest','revocationEpoch'
]);
const fail=code=>{throw Object.assign(new Error(code),{code});};
function exact(value,fields,code){
  if(!value||typeof value!=='object'||Array.isArray(value)||isProxy(value)
    ||![Object.prototype,null].includes(Object.getPrototypeOf(value))
    ||Reflect.ownKeys(value).length!==fields.length)fail(code);
  const out=Object.create(null);
  for(const field of fields){
    const d=Object.getOwnPropertyDescriptor(value,field);
    if(!d||!d.enumerable||!Object.hasOwn(d,'value'))fail(code);
    out[field]=d.value;
  }
  return Object.freeze(out);
}
const id=x=>typeof x==='string'&&ID.test(x)&&x!=='.'&&x!=='..';
function pinOf(value){
  const p=exact(value,PIN_FIELDS,'RC012_J01_PIN_INVALID');
  if(![p.issuer,p.ownerAccountId,p.hostId,p.profileId,p.chatPrincipal].every(id)
    ||typeof p.credentialId!=='string'||!CREDENTIAL.test(p.credentialId)
    ||Buffer.from(p.credentialId,'base64url').toString('base64url')!==p.credentialId
    ||typeof p.publicKeyFingerprint!=='string'||!HEX.test(p.publicKeyFingerprint)
    ||typeof p.policyDigest!=='string'||!HEX.test(p.policyDigest)
    ||typeof p.rpId!=='string'||!RP.test(p.rpId)
    ||!Number.isSafeInteger(p.revocationEpoch)||p.revocationEpoch<1)
    fail('RC012_J01_PIN_INVALID');
  return p;
}
function same(row,p){
  return Boolean(row)&&row.issuer===p.issuer&&row.owner_account===p.ownerAccountId
    &&row.host===p.hostId&&row.profile===p.profileId
    &&row.chat_principal===p.chatPrincipal&&row.credential_id===p.credentialId
    &&row.rp_id===p.rpId&&row.public_key_fingerprint===p.publicKeyFingerprint
    &&row.policy_digest===p.policyDigest
    &&row.revocation_epoch===p.revocationEpoch&&row.status==='ACTIVE';
}
function transaction(db,fn){
  db.exec('BEGIN IMMEDIATE');
  try{const value=fn();db.exec('COMMIT');return value;}
  catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}


/**
 * Attach only to the same authoritative v2-access.sqlite connection already
 * owned by V2GrantRegistry. There is no second permission database or issuer.
 *
 * Enrollments are NEVER created here. An independent, OS-protected owner
 * enrollment service must populate v2_j01_protected_credentials and enforce
 * its ACL, origin, trusted-transaction display and epoch/revocation policy.
 * An ordinary Commander/ChatGPT request cannot write that trust root.
 */
export function createV012J01AtomicNonceJournal({
  grantRegistry,pinnedEnrollment,now=Date.now
}={}){
  if(!(grantRegistry instanceof V2GrantRegistry)
    ||typeof grantRegistry.db?.exec!=='function'
    ||typeof now!=='function')
    fail('RC012_J01_EXISTING_GRANT_REGISTRY_REQUIRED');
  const pin=pinOf(pinnedEnrollment);
  const db=grantRegistry.db;
  // Additive tables in the EXISTING v2-access.sqlite; do not modify version
  // or make a separate writable file. Trust provisioning is intentionally
  // unavailable through this module.
  transaction(db,()=>{
    db.exec("CREATE TABLE IF NOT EXISTS v2_j01_protected_credentials ("+
      "issuer TEXT NOT NULL, owner_account TEXT NOT NULL, host TEXT NOT NULL,"+
      "profile TEXT NOT NULL, chat_principal TEXT NOT NULL,"+
      "credential_id TEXT NOT NULL, rp_id TEXT NOT NULL,"+
      "public_key_fingerprint TEXT NOT NULL, policy_digest TEXT NOT NULL,"+
      "revocation_epoch INTEGER NOT NULL CHECK(revocation_epoch>=1),"+
      "sign_count INTEGER NOT NULL CHECK(sign_count>=0),"+
      "status TEXT NOT NULL CHECK(status IN ('ACTIVE','REVOKED')),"+
      "PRIMARY KEY(issuer,credential_id))");
    db.exec("CREATE TABLE IF NOT EXISTS v2_j01_nonce_claims ("+
      "issuer TEXT NOT NULL, consent_nonce TEXT NOT NULL, credential_id TEXT NOT NULL,"+
      "operation_id TEXT NOT NULL, incident_id TEXT NOT NULL,"+
      "grant_sha256 TEXT NOT NULL, revocation_epoch INTEGER NOT NULL,"+
      "counter INTEGER NOT NULL, expires_at_ms INTEGER NOT NULL,"+
      "claimed_at_ms INTEGER NOT NULL, archived_at_ms INTEGER,"+
      "PRIMARY KEY(issuer,consent_nonce), UNIQUE(issuer,grant_sha256))");
    for(const kind of ['update','delete']){
      db.exec('CREATE TRIGGER IF NOT EXISTS v2_j01_nonce_no_'+kind+' '+
        'BEFORE '+kind.toUpperCase()+' ON v2_j01_nonce_claims '+
        // Archive timestamp is a single, controlled transition, not mutable
        // trust. An explicit delete is forbidden, as are all other updates.
        (kind==='update'
          ? "WHEN NEW.archived_at_ms IS OLD.archived_at_ms OR "+
            "OLD.archived_at_ms IS NOT NULL OR NEW.archived_at_ms IS NULL OR "+
            "NEW.issuer<>OLD.issuer OR NEW.consent_nonce<>OLD.consent_nonce OR "+
            "NEW.credential_id<>OLD.credential_id OR "+
            "NEW.operation_id<>OLD.operation_id OR NEW.incident_id<>OLD.incident_id OR "+
            "NEW.grant_sha256<>OLD.grant_sha256 OR "+
            "NEW.revocation_epoch<>OLD.revocation_epoch OR NEW.counter<>OLD.counter OR "+
            "NEW.expires_at_ms<>OLD.expires_at_ms OR NEW.claimed_at_ms<>OLD.claimed_at_ms "
          : '')+
        "BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END");
    }
  });
  const read=()=>db.prepare('SELECT * FROM v2_j01_protected_credentials '+
    'WHERE issuer=? AND credential_id=?').get(pin.issuer,pin.credentialId);
  function time(){
    const t=now();
    if(!Number.isSafeInteger(t)||t<0)fail('RC012_J01_CLOCK_INVALID');
    return t;
  }
  // Returns safe data only, never private signing material or a permission.
  function inspect(){
    const row=read();
    return Object.freeze({current:same(row,pin),revocationEpoch:row?.revocation_epoch??null,
      counter:row?.sign_count??null,claimed:db.prepare(
        'SELECT COUNT(*) AS n FROM v2_j01_nonce_claims WHERE issuer=? AND credential_id=?'
      ).get(pin.issuer,pin.credentialId).n});
  }
  function consumeNonce(value){
    const claim=exact(value,[
      'consentNonce','operationId','incidentId','credentialId',
      'signCount','grantSha256','expiresAtMs'
    ],'RC012_J01_NONCE_CLAIM_INVALID');
    if(typeof claim.consentNonce!=='string'||!UUID.test(claim.consentNonce)||!id(claim.operationId)
      ||!id(claim.incidentId)||claim.credentialId!==pin.credentialId
      ||!Number.isSafeInteger(claim.signCount)||claim.signCount<0
      ||claim.signCount>0xffffffff||typeof claim.grantSha256!=='string'||!HEX.test(claim.grantSha256)
      ||!Number.isSafeInteger(claim.expiresAtMs))
      return Object.freeze({consumed:false,counterAccepted:false});
    return transaction(db,()=>{
      const t=time();
      if(claim.expiresAtMs<=t||claim.expiresAtMs>t+120_000)
        return Object.freeze({consumed:false,counterAccepted:false});
      const enrolled=read();
      // The CURRENT protected credential policy/epoch is checked under
      // the same SQLite write lock as nonce and sign-count reservation.
      if(!same(enrolled,pin))return Object.freeze({consumed:false,counterAccepted:false});
      const previous=enrolled.sign_count;
      if(previous>0&&claim.signCount<=previous)
        return Object.freeze({consumed:false,counterAccepted:false});
      const spent=db.prepare('INSERT OR IGNORE INTO v2_j01_nonce_claims '+
        '(issuer,consent_nonce,credential_id,operation_id,incident_id,'+
        'grant_sha256,revocation_epoch,counter,expires_at_ms,claimed_at_ms) '+
        'VALUES(?,?,?,?,?,?,?,?,?,?)').run(
          pin.issuer,claim.consentNonce,pin.credentialId,claim.operationId,
          claim.incidentId,claim.grantSha256,pin.revocationEpoch,
          claim.signCount,claim.expiresAtMs,t
        );
      if(spent.changes!==1)return Object.freeze({consumed:false,counterAccepted:false});
      const wrote=db.prepare('UPDATE v2_j01_protected_credentials '+
        'SET sign_count=? WHERE issuer=? AND credential_id=? AND '+
        'revocation_epoch=? AND sign_count=? AND status=?').run(
          claim.signCount,pin.issuer,pin.credentialId,pin.revocationEpoch,
          previous,'ACTIVE'
        );
      if(wrote.changes!==1)fail('RC012_J01_ATOMIC_COUNTER_CONFLICT');
      return Object.freeze({consumed:true,counterAccepted:true});
    });
  }
  function archiveExactGrant(value){
    const grant=exact(value,[
      'grant','grantSha256','enrolledPublicKeyFingerprint',
      'rpId','origin','attestedCaller'
    ],'RC012_J01_ARCHIVE_INVALID');
    if(typeof grant.grantSha256!=='string'||!HEX.test(grant.grantSha256)
      ||grant.enrolledPublicKeyFingerprint!==pin.publicKeyFingerprint
      ||grant.rpId!==pin.rpId||grant.attestedCaller!==pin.chatPrincipal
      ||grant.origin!=='https://'+pin.rpId)
      return Object.freeze({archived:false});
    // The full signed assertion is verified by createJ01WebAuthnVerifier,
    // not by the storage adapter. Never trust a direct archive call as a grant.
    return transaction(db,()=>{
      if(!same(read(),pin))return Object.freeze({archived:false});
      const t=time();
      const saved=db.prepare('SELECT * FROM v2_j01_nonce_claims '+
        'WHERE issuer=? AND grant_sha256=? AND credential_id=?').get(
          pin.issuer,grant.grantSha256,pin.credentialId);
      if(!saved||saved.revocation_epoch!==pin.revocationEpoch
        ||saved.archived_at_ms!==null||saved.expires_at_ms<=t)
        return Object.freeze({archived:false});
      const updated=db.prepare('UPDATE v2_j01_nonce_claims SET archived_at_ms=? '+
        'WHERE issuer=? AND grant_sha256=? AND archived_at_ms IS NULL').run(
          t,pin.issuer,grant.grantSha256);
      return Object.freeze({archived:updated.changes===1});
    });
  }
  return Object.freeze({consumeNonce,archiveExactGrant,inspect,
    // Verification callbacks only; never create or change an owner enrollment.
    source:'existing-v2-access-sqlite-no-enrollment'});
}
