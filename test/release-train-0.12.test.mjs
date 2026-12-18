import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {parseReleaseVersion,compareReleaseVersions} from '../tools/semver-release.mjs';

const manifest=JSON.parse(readFileSync(new URL('../docs/release-train-0.12.json',import.meta.url),'utf8'));
const corePkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
const guiPkg=JSON.parse(readFileSync(new URL('../packaging/unified/package.json',import.meta.url),'utf8'));
test('0.12 development train has one valid NoPromote identity and a pinned source base',()=>{
 assert.equal(manifest.train,'0.12');
 assert.equal(manifest.firstStable,'0.12.1','the first target stable follows the dev.98 candidate');
 assert.equal(manifest.majorTarget,'1.0.0','major product maturity remains a later milestone');
 assert.equal(manifest.fleetCoverage.scope,'owner-authorized-commander1-connectors-as-of-2026-12-18');
 assert.equal(manifest.fleetCoverage.expectedHostIds.length,8);
 const scopes=manifest.fleetCoverage.accountScopes;
 assert.deepEqual(scopes.Emad.expectedHostIds,manifest.fleetCoverage.expectedHostIds);
 assert.ok(manifest.fleetCoverage.expectedHostIds.includes('Saeid_PC'));
 assert.deepEqual(scopes.MMZ.expectedHostIds,scopes.Emad.expectedHostIds.filter(id=>!['Server_103','Saeid_PC'].includes(id)));
 assert.equal(scopes.MMZ.expectedHostIds.length,6);
 assert.ok(scopes.MMZ.expectedHostIds.includes('Emad_Server'));
 assert.deepEqual(manifest.fleetCoverage.acceptedHostIds,[]);
 assert.equal(manifest.fleetCoverage.mappingVerified,false);
 assert.equal(manifest.fleetCoverage.bootLoginAndRollbackVerified,false);
 assert.equal(manifest.sourceVersion,corePkg.version);
 assert.equal(manifest.sourceVersion,guiPkg.version);
 assert.match(manifest.sourceVersion,/^0\.12\.0-dev\.[1-9][0-9]*$/);
 assert.equal(compareReleaseVersions(manifest.sourceVersion,'0.12.0-dev.87'),1,'qualified candidate must advance dev.87 without reusing version');
 assert.equal(compareReleaseVersions(manifest.sourceVersion,'0.12.0-dev.24'),1,
   'qualified successor advances existing QA dev.24 without reusing its package identity');
 assert.equal(compareReleaseVersions(manifest.firstStable,manifest.sourceVersion),1,'must remain development, never Stable');
 assert.equal(manifest.status,'INTEGRATION_CANDIDATE_NOT_FINAL');
 assert.equal(manifest.sourceBaseSha,'56874906da1813e7ae65ff62cc8cfc5da57e1cba');
 assert.equal(manifest.isStable,false);
 assert.equal(manifest.publishApproved,false);
 assert.equal(manifest.autoupdateApproved,false);
 assert.equal(manifest.installedPromotionApproved,false);
 assert.ok(manifest.components.length>=1);
 assert.ok(manifest.components.every(x=>x.required===true&&x.verified===false));
 assert.ok(Object.values(manifest.acceptance).every(x=>x===false));
 const sourceCheckout=existsSync(new URL('../.git',import.meta.url));
 const ignore=new URL('../.npmignore',import.meta.url);
 const privateOutputs=new URL('../outputs/',import.meta.url);
 if(sourceCheckout){
  assert.ok(existsSync(ignore),'Git source must retain the packaging exclusion policy');
  assert.match(readFileSync(ignore,'utf8'),/^outputs\/$/m);
  assert.doesNotMatch(readFileSync(ignore,'utf8'),/^\/experimental\/finite-companion-v1\.0\.0\/$/m);
  assert.equal(existsSync(new URL('../experimental/finite-companion-v1.0.0/',import.meta.url)),false,'first public source must not carry the retired snapshot');
 }else{
  assert.equal(existsSync(privateOutputs),false,'installed package must not carry private QA outputs');
  assert.equal(existsSync(new URL('../experimental/finite-companion-v1.0.0/',import.meta.url)),false,'installed package must not carry historical source-review snapshot');
 }
});
test('first public npm payload excludes historical release and audit records',()=>{
 const ignore=readFileSync(new URL('../.npmignore',import.meta.url),'utf8');
 for(const file of [
  'docs/release-train-0.11.json',
  'test/release-train-0.11.test.mjs',
  'test/release-0.10.26-candidate-identity.test.mjs',
  'docs/AUDIT_R1.md'
 ])assert.ok(ignore.split(/\r?\n/).includes(file),'missing distribution exclusion: '+file);
});

test('0.12.0-dev.9 advances every 0.11 release and rejects noncanonical leading zero',()=>{
 assert.equal(parseReleaseVersion('0.12.0-dev.9').revision,9n);
 for(const old of ['0.11.0-dev.105','0.11.0-dev.23','0.11.0-dev.19','0.11.0','0.11.1'])
  assert.equal(compareReleaseVersions('0.12.0-dev.9',old),1,old);
 assert.equal(compareReleaseVersions('0.12.0-dev.9','0.12.0-dev.8'),1,'dev.9 upgrades installed dev.8');
 assert.throws(()=>parseReleaseVersion('0.12.0-dev.01'),/RC_VERSION_INVALID/);
});

test('0.12 development manifest retains the 14 owner-approved account-host pairs and observed source mapping',()=>{
 const mapping=manifest.migration;
 assert.ok(mapping,'historically approved migration identity map must not disappear during branch integration');
 assert.equal(mapping.id,'V012-FLEET-ACCOUNT-MAPPING-20261218');
 assert.equal(mapping.ownerConfirmed,true);
 assert.equal(mapping.targetVersion,manifest.sourceVersion);
 assert.equal(mapping.targetTier,'FULL_ACCESS');
 assert.equal(mapping.tierEnrollmentStatus,'requires-native-os-acceptance-per-host');
 assert.equal(mapping.noCrossAccountCredentialMoves,true);
 assert.equal(mapping.noProfileDataOverwrite,true);
 assert.equal(mapping.deploymentStatus,'NOT_DEPLOYED');
 assert.equal(mapping.hosts.length,8);
 const expected={
  Emad_Labtop:[['default','Emad',48831],['MMZ','MMZ',47910]],
  Emad_PC_LIte:[['default','Emad',47831],['MMZ','MMZ',47831]],
  MMZ_Labtop:[['default','MMZ',47831],['emad-mmz','Emad',47921]],
  Emad_PC_Ultimate:[['default','Emad',48834],['MMZ','MMZ',47836]],
  Emad_Server:[['default','Emad',48833],['MMZ','MMZ',47835]],
  Server_Amirreza:[['default','Emad',48831],['MMZ','MMZ',47835]],
  Saeid_PC:[['Emad','Emad',47834]],
  Server_103:[['default','Emad',48831]]
 };
 assert.deepEqual(mapping.hosts.map(h=>h.host).sort(),Object.keys(expected).sort());
 for(const host of mapping.hosts){
  assert.ok(['desktop','headless'].includes(host.mode),host.host+' mode');
  const actual=host.profiles.map(p=>[p.legacyProfile,p.account,p.sourcePort]);
  assert.deepEqual(actual,expected[host.host],host.host+' profile identity map');
  assert.ok(host.profiles.every(p=>p.targetProfile===p.account),host.host+' canonical target names');
  assert.equal(new Set(host.profiles.map(p=>p.account)).size,host.profiles.length,host.host+' no duplicate account target');
 }
 assert.equal(mapping.hosts.reduce((n,h)=>n+h.profiles.length,0),14);
 const approvedPairCount=Object.values(manifest.fleetCoverage.accountScopes)
  .reduce((n,scope)=>n+scope.expectedHostIds.length,0);
 assert.equal(approvedPairCount,14);
 assert.ok(manifest.fleetCoverage.accountScopes.MMZ.expectedHostIds.includes('Emad_PC_LIte'));
 assert.deepEqual(mapping.hosts.find(h=>h.host==='Emad_PC_LIte')?.profiles.map(p=>[p.legacyProfile,p.account,p.targetProfile,p.sourcePort]),
  [['default','Emad','Emad',47831],['MMZ','MMZ','MMZ',47831]],
  'owner-observed profiles may share the same legacy Core source port');
 assert.ok(mapping.hosts.every(h=>h.profiles.every(p=>p.account!=='Saeid')),'removed Saeed account has no active profile mapping');
 assert.deepEqual(mapping.hosts.find(h=>h.host==='Saeid_PC')?.profiles.map(p=>[p.legacyProfile,p.account,p.sourcePort]),[['Emad','Emad',47834]],'Saeid_PC retains its authorized Emad profile only');
 assert.equal(manifest.fleetCoverage.mappingVerified,false,'historical identity confirmation is not current host verification');
 assert.equal(manifest.fleetCoverage.bootLoginAndRollbackVerified,false);
 assert.deepEqual(manifest.fleetCoverage.acceptedHostIds,[]);
 assert.equal(manifest.installedPromotionApproved,false);
 assert.equal(manifest.autoupdateApproved,false);
 assert.equal(manifest.publishApproved,false);
});
