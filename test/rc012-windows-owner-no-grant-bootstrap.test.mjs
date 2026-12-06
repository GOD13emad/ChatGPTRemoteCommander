import fsForSourceOnly from 'node:fs';
// Windows NO_GRANT owner-pair bootstrap source QA: pure boundary tests.
// No GUI, native owner approval, secrets, Tunnel or installed Core is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertWindowsNoGrantOwnerPairScope,
  createWindowsNoGrantSecurity,
  createOwnerPrivatePairBootstrap
} from '../src/rc012-owner-enrolled-no-grant-bootstrap-windows.mjs';

const H='a'.repeat(64),T='b'.repeat(64),C='c'.repeat(64);
const pin=Object.freeze({
  enrolledAtMs:1800000000000,
  expectedClientLeafDerSha256:C,
  expectedExecutablePath:'C:\\Program Files\\OpenAI\\tunnel-client.exe',
  expectedExecutableSha256:T,
  healthPort:47832,
  hostId:'Emad-Long-Desktop',
  kind:'windows-owner-private-one-tunnel',
  ownerSidHash:H,
  profileId:'chatgpt-remote-commander',
  schema:1
});
const sample=(overrides={})=>({
  coreProfileId:'default',
  tunnelProfileId:'chatgpt-remote-commander',
  configuredHostId:'Emad-Long-Desktop',
  observedHostId:'Emad-Long-Desktop',
  pin,ownerSidHash:H,clientLeafSha256:C,httpsPort:52933,...overrides
});
const failure=(input,code)=>assert.throws(
  ()=>assertWindowsNoGrantOwnerPairScope(input),{code}
);
test('explicit default alias matches full pinned hostname and owner/mTLS certificate',()=>{
  const result=assertWindowsNoGrantOwnerPairScope(sample());
  assert.equal(result.coreProfileId,'default');
  assert.equal(result.tunnelProfileId,'chatgpt-remote-commander');
  assert.equal(result.expectedOwnerSidHash,H);
  assert.equal(result.httpsPort,52933);
  assert.equal(Object.isFrozen(result),true);
  assert.equal(Object.hasOwn(result,'grantIssued'),false);
});
test('named MMZ account profile is scoped independently and host case is normalized',()=>{
  const record={...pin,profileId:'MMZ',healthPort:47835};
  const r=assertWindowsNoGrantOwnerPairScope(sample({
    coreProfileId:'MMZ',tunnelProfileId:'MMZ',
    pin:record,configuredHostId:'emad-long-desktop'
  }));
  assert.equal(r.tunnelProfileId,'MMZ');
});
test('cross-profile, short COMPUTERNAME and renamed tunnel profile are denied',()=>{
  failure(sample({coreProfileId:'MMZ'}),'RC012_WINDOWS_NO_GRANT_ENROLLMENT_MISMATCH');
  failure(sample({observedHostId:'EMAD-LONG-DESK'}),'RC012_WINDOWS_NO_GRANT_ENROLLMENT_MISMATCH');
  failure(sample({tunnelProfileId:'saeed-emad'}),'RC012_WINDOWS_NO_GRANT_ENROLLMENT_MISMATCH');
});
test('stale owner SID, changed client certificate and pin host fail closed',()=>{
  failure(sample({ownerSidHash:'d'.repeat(64)}),'RC012_WINDOWS_NO_GRANT_ENROLLMENT_MISMATCH');
  failure(sample({clientLeafSha256:'d'.repeat(64)}),'RC012_WINDOWS_NO_GRANT_ENROLLMENT_MISMATCH');
  failure(sample({pin:{...pin,hostId:'another-host'}}),'RC012_WINDOWS_NO_GRANT_ENROLLMENT_MISMATCH');
  failure(sample({configuredHostId:'another-host'}),'RC012_WINDOWS_NO_GRANT_ENROLLMENT_MISMATCH');
});
test('malformed pin fields, extra/omitted metadata and poisoned input fail closed',()=>{
  failure(sample({pin:{...pin,shadowGrant:'approved'}}),'RC012_WINDOWS_NO_GRANT_SCOPE_INVALID');
  const {kind:ignored,...missing}=pin;
  failure(sample({pin:missing}),'RC012_WINDOWS_NO_GRANT_SCOPE_INVALID');
  failure(sample({pin:[]}), 'RC012_WINDOWS_NO_GRANT_SCOPE_INVALID');
  failure(sample({pin:{...pin,expectedExecutableSha256:'INVALID'}}),
    'RC012_WINDOWS_NO_GRANT_ENROLLMENT_MISMATCH');
  failure(sample({coreProfileId:'../another'}),'RC012_WINDOWS_NO_GRANT_SCOPE_INVALID');
  let invoked=false;
  const getter={...pin};
  Object.defineProperty(getter,'hostId',{enumerable:true,get(){invoked=true;throw Error('POISONED_GETTER')}});
  failure(sample({pin:getter}),'RC012_WINDOWS_NO_GRANT_SCOPE_INVALID');
  assert.equal(invoked,false);
  const proxy=new Proxy(pin,{get(){invoked=true;throw Error('POISONED_PROXY')}});
  failure(sample({pin:proxy}),'RC012_WINDOWS_NO_GRANT_SCOPE_INVALID');
  assert.equal(invoked,false);
});
test('same port as tunnel health and invalid HTTPS ports denied',()=>{
  failure(sample({httpsPort:47832}),'RC012_WINDOWS_NO_GRANT_ENROLLMENT_MISMATCH');
  failure(sample({httpsPort:0}),'RC012_WINDOWS_NO_GRANT_SCOPE_INVALID');
  failure(sample({httpsPort:65536}),'RC012_WINDOWS_NO_GRANT_SCOPE_INVALID');
});
test('native no-grant security rejects all worker and operation authority',async()=>{
  const route=Object.freeze({
    hostId:'Emad-Long-Desktop',profileId:'chatgpt-remote-commander',
    principalId:'owner-not-enrolled',conversationId:'pair-'+'e'.repeat(32),
    operationId:'owner-bind',target:Object.freeze({kind:'desktop-seat',id:'current-owner'})
  });
  const security=createWindowsNoGrantSecurity({
    directory:'C:\\Users\\Owner\\AppData\\Roaming\\Commander\\no-grant',
    sessionHandle:route.conversationId,
    ownerRoute:route
  });
  assert.equal((await security.resolveOwnerRoute(route.conversationId)).operationId,'owner-bind');
  await assert.rejects(security.resolveOwnerRoute('pair-'+'f'.repeat(32)),
    {code:'RC012_WINDOWS_NO_GRANT_SESSION_ROUTE_MISMATCH'});
  for(const name of [
    'resolveTrustedToolRoute','resolveCurrentOwnerRoute',
    'resolveCurrentWorkerId','withLease'
  ]) await assert.rejects(security[name](),{
    code:'RC012_WINDOWS_NO_GRANT_OPERATION_DENIED'
  });
  for(const fn of [
    security.workerAuthority.authorizeWorker,
    security.workerRegistry.get,security.workerRegistry.isRevoked
  ]) await assert.rejects(fn(),{code:'RC012_WINDOWS_NO_GRANT_OPERATION_DENIED'});
  assert.equal(typeof security.bindWorkerToNativeOwner,'undefined');
  assert.equal(typeof security.createOwnerGrantAdministration,'undefined');
});
test('no-grant security rejects forged session handles and invalid authority requests',()=>{
  const route={hostId:'h',profileId:'p',principalId:'owner-not-enrolled',
    conversationId:'pair-'+'e'.repeat(32),operationId:'owner-bind',
    target:{kind:'desktop-seat',id:'current-owner'}};
  assert.throws(()=>createWindowsNoGrantSecurity({
    directory:'C:\\Owner\\private',sessionHandle:'attacker',ownerRoute:route
  }),{code:'RC012_WINDOWS_NO_GRANT_SECURITY_SCOPE_INVALID'});
  assert.throws(()=>createWindowsNoGrantSecurity({
    directory:'relative',sessionHandle:route.conversationId,ownerRoute:route
  }),{code:'RC012_WINDOWS_NO_GRANT_SECURITY_SCOPE_INVALID'});
});
test('non-Windows bootstrap cannot enroll, start listener or create credentials',async()=>{
  if(process.platform==='win32')return;
  await assert.rejects(createOwnerPrivatePairBootstrap({
    profileId:'default',configSha256:H
  }),{code:'RC012_WINDOWS_NO_GRANT_BOOTSTRAP_REQUIRED'});
});

test('no-grant staging requires native Windows private-DACL attestation',async()=>{
 const fs=await import('node:fs');
 const source=fs.readFileSync(new URL('../src/rc012-owner-enrolled-no-grant-bootstrap-windows.mjs',import.meta.url),'utf8');
 assert.match(source,/await ensureWindowsMonitorDirectories\(\[stateDir\],\{create:true\}\)/);
 assert.match(source,/create:false,ownerFiles:/);
 assert.doesNotMatch(source,/Set-Acl|icacls\.exe|RC012_OWNER_GRANT_AUTO_ALLOW/);
});

test('bootstrap reads core-attested host identity rather than untrusted config path',()=>{
 const fs=requireFsForSourceOnly();
 const moduleSource=fs.readFileSync(new URL('../src/rc012-owner-enrolled-no-grant-bootstrap-windows.mjs',import.meta.url),'utf8');
 const coreSource=fs.readFileSync(new URL('../src/server-v0.3.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(moduleSource,/process\.env\.REMOTE_COMMANDER_CONFIG/);
 assert.match(moduleSource,/trustedCoreHostId/);
 assert.match(coreSource,/trustedCoreHostId:config\.deviceName/);
 assert.match(coreSource,/trustedCoreBindAddress:config\.host/);
 assert.match(moduleSource,/case 'chatgpt-remote-commander'/);
 assert.match(moduleSource,/case 'MMZ'/);
 assert.match(moduleSource,/case 'saeed-emad'/);
});
function requireFsForSourceOnly(){return fsForSourceOnly;}
