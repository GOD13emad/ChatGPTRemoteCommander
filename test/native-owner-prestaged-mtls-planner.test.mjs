import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {planOwnerPrivateTunnelCutover}
  from '../tools/plan-owner-private-tunnel-cutover.mjs';
import {parseMainTunnelBinding}
  from '../packaging/unified/migration-preflight.mjs';

const root=process.platform==='win32'?'C:\\Owner\\private':'/home/owner/private';
const cert=path.join(root,'client.crt');
const key=path.join(root,'client.key');
const ca=path.join(root,'ca.crt');
const original=[
  'config_version: 1',
  'control_plane:',
  '  api_key: env:FIXTURE_ONLY',
  'mcp:',
  '  oauth_discovery: disabled',
  '  client_cert: '+JSON.stringify(cert),
  '  client_key: '+JSON.stringify(key),
  '  server_urls:',
  '    - channel: main',
  '      url: http://127.0.0.1:47831/mcp',
  'ca_bundle: '+JSON.stringify(ca),
  ''
].join('\n');
const options={protectedPort:53198,clientCertPath:cert,clientKeyPath:key,
  clientCaPath:ca,staticMtls:true};

test('exact pre-staged single-main mTLS references permit only a read-only URL plan',()=>{
  const plan=planOwnerPrivateTunnelCutover({...options,currentYaml:original});
  assert.equal(plan.mode,'OFFLINE_PLAN_NO_CUTOVER');
  assert.equal(plan.sourcePort,47831);
  assert.equal(plan.protectedPort,53198);
  assert.equal(plan.activeTunnelChanged,false);
  assert.equal(plan.ownerNativeConsentRequired,true);
  assert.equal(plan.rollbackRequired,true);
  assert.equal(plan.oauthDiscoveryMode,'disabled');
  assert.equal(parseMainTunnelBinding(plan.candidateYaml).port,53198);
  assert.equal(parseMainTunnelBinding(plan.candidateYaml).tls,true);
  assert.equal(plan.candidateYaml,original.replace('url: http://127.0.0.1:47831/mcp',
    'url: https://127.0.0.1:53198/mcp'));
  for(const name of ['client_cert','client_key','ca_bundle','oauth_discovery']){
    assert.equal(plan.candidateYaml.split(new RegExp('^\\s*'+name+':','gm')).length-1,1);
  }
  assert.ok(plan.candidateYaml.includes('api_key: env:FIXTURE_ONLY'));
  assert.ok(!JSON.stringify({...plan,candidateYaml:undefined}).includes('FIXTURE_ONLY'));
});

test('pre-staged certs are rejected unless every pinned reference and scope agrees',()=>{
  const cases=[
    [original.replace(JSON.stringify(ca),JSON.stringify(path.join(root,'foreign-ca.crt'))),
      'RC012_OWNER_TUNNEL_EXISTING_CA_CONFLICT'],
    [original.replace(JSON.stringify(key),JSON.stringify(path.join(root,'foreign-client.key'))),
      'RC012_OWNER_TUNNEL_STATIC_MTLS_SCOPE'],
    [original.replace('  client_cert: '+JSON.stringify(cert),
      '  client_cert: '+JSON.stringify(cert)+'\n  client_cert: '+JSON.stringify(cert)),
      'RC012_OWNER_TUNNEL_STATIC_MTLS_SCOPE'],
    [original.replace('  oauth_discovery: disabled','  oauth_discovery: enabled'),
      'RC012_OWNER_TUNNEL_STATIC_MTLS_SCOPE'],
    [original.replace('  server_urls:','  custom_auth: true\n  server_urls:'),
      'RC012_OWNER_TUNNEL_STATIC_MTLS_SCOPE'],
    [original.replace('ca_bundle: '+JSON.stringify(ca),
      'ca_bundle: '+JSON.stringify(ca)+'\nca_bundle: '+JSON.stringify(ca)),
      'RC012_OWNER_TUNNEL_EXISTING_CA_CONFLICT']
  ];
  for(const [currentYaml,code] of cases){
    assert.throws(()=>planOwnerPrivateTunnelCutover({...options,currentYaml}),
      {code});
  }
  assert.throws(()=>planOwnerPrivateTunnelCutover({...options,
    currentYaml:original,staticMtls:false}),
    {code:'RC012_OWNER_TUNNEL_EXISTING_CA_CONFLICT'});
});

// A CA-only preparation is read-only and must retain the exact owner CA.
test('exact CA-only preparation is reusable without weakening the canonical scope',()=>{
 const source=original.split('\n').filter(line=>!/^  (?:oauth_discovery|client_cert|client_key):/.test(line)).join('\n');
 for(const staticMtls of [false,true]){
  const plan=planOwnerPrivateTunnelCutover({...options,currentYaml:source,staticMtls});
  assert.equal(plan.activeTunnelChanged,false);
  assert.equal(plan.ownerNativeConsentRequired,true);
  assert.equal(plan.rollbackRequired,true);
  for(const field of ['ca_bundle','client_cert','client_key']){
   assert.equal(plan.candidateYaml.split(new RegExp('^\\s*'+field+':','gm')).length-1,1);
  }
  assert.ok(plan.candidateYaml.includes('ca_bundle: '+JSON.stringify(ca)));
  assert.equal(parseMainTunnelBinding(plan.candidateYaml).tls,true);
  assert.throws(()=>planOwnerPrivateTunnelCutover({...options,staticMtls,
    currentYaml:source.replace('  server_urls:','  custom_auth: true\n  server_urls:')}),
    {code:'RC012_OWNER_TUNNEL_STATIC_MTLS_SCOPE'});
  assert.throws(()=>planOwnerPrivateTunnelCutover({...options,staticMtls,
    currentYaml:source.replace(JSON.stringify(ca),JSON.stringify(path.join(root,'wrong-ca.crt')))}),
    {code:'RC012_OWNER_TUNNEL_EXISTING_CA_CONFLICT'});
 }
});

test('HTTPS mTLS source is retained and migrated to independently protected HTTPS without downgrade',()=>{
 const currentYaml=original.replace('url: http://127.0.0.1:47831/mcp',
   'url: https://127.0.0.1:47831/mcp');
 const plan=planOwnerPrivateTunnelCutover({...options,currentYaml});
 assert.equal(plan.originalTlsTarget,true);
 assert.equal(plan.sourcePort,47831);
 assert.equal(plan.protectedPort,53198);
 assert.equal(plan.activeTunnelChanged,false);
 assert.equal(plan.ownerNativeConsentRequired,true);
 assert.equal(plan.rollbackRequired,true);
 assert.equal(plan.candidateYaml,currentYaml.replace('https://127.0.0.1:47831/mcp',
   'https://127.0.0.1:53198/mcp'));
 assert.equal(parseMainTunnelBinding(plan.candidateYaml).tls,true);
 assert.notEqual(plan.sourceSha256,plan.candidateSha256);
 assert.equal(plan.candidateYaml.includes('api_key: env:FIXTURE_ONLY'),true);
 assert.equal(plan.staticMtlsOnly,true);
});
test('secure HTTPS source rejects absent or weakened static-mTLS identity',()=>{
 const secure=original.replace('url: http://127.0.0.1:47831/mcp',
   'url: https://127.0.0.1:47831/mcp');
 assert.throws(()=>planOwnerPrivateTunnelCutover({...options,
   currentYaml:secure,staticMtls:false}),
   {code:'RC012_OWNER_TUNNEL_SINGLE_PLAINTEXT_MAIN_REQUIRED'});
 const missingIdentity=secure.split('\n').filter(x=>!/^  (?:client_cert|client_key):/.test(x)).join('\n');
 assert.throws(()=>planOwnerPrivateTunnelCutover({...options,
   currentYaml:missingIdentity}),
   {code:'RC012_OWNER_TUNNEL_SECURE_SOURCE_UNQUALIFIED'});
 const foreign=secure.replace(JSON.stringify(cert),JSON.stringify(path.join(root,'foreign-client.crt')));
 assert.throws(()=>planOwnerPrivateTunnelCutover({...options,
   currentYaml:foreign}),{code:'RC012_OWNER_TUNNEL_STATIC_MTLS_SCOPE'});
});
