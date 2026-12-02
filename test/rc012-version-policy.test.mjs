import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const json = path => JSON.parse(readFileSync(join(root, path), 'utf8'));

test('RC012 owner-facing four-component development label maps to valid three-component package SemVer', () => {
  const manifest = json('docs/release-train-0.12.json');
  const core = json('package.json');
  const gui = json('packaging/unified/package.json');
  const lock = json('packaging/unified/package-lock.json');
  const plugin = json('plugin-template/plugin.json');
  const codex = json('plugin-template/.codex-plugin/plugin.json');

  assert.match(manifest.displayVersion, /^\d+\.\d+\.\d+\.\d+$/, 'four-component owner-facing build label');
  assert.match(manifest.sourceVersion, /^\d+\.\d+\.\d+-dev\.\d+$/, 'SemVer-compatible internal version');
  assert.equal(manifest.displayVersion, manifest.sourceVersion.replace('-dev.', '.'));
  for (const [name, version] of [
    ['Core', core.version],
    ['Electron', gui.version],
    ['Electron lock root', lock.version],
    ['Electron lock package', lock.packages[''].version],
    ['Plugin', plugin.version],
    ['Codex Plugin', codex.version]
  ]) {
    assert.equal(version, manifest.sourceVersion, name + ' version must match exactly');
  }
  assert.equal(manifest.firstStable, '0.12.1');
  assert.equal(manifest.status, 'INTEGRATION_CANDIDATE_NOT_FINAL');
  assert.equal(manifest.channel, 'development');
  assert.equal(manifest.isStable, false);
  assert.equal(manifest.publishApproved, false);
  assert.equal(manifest.autoupdateApproved, false);
  assert.equal(manifest.installedPromotionApproved, false);
  assert.equal(manifest.releaseTag, null);
  assert.ok(manifest.components.every(component => component.verified === false));
  assert.deepEqual(manifest.fleetCoverage?.acceptedHostIds ?? [], []);
});
