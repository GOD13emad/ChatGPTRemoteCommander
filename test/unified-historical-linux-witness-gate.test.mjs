import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Synthetic metadata only. The real workflow separately verifies exact artifact
// bytes and Sigstore source identity; this checks its selective run gate.
const SHA = '6d67dfd107d6b434e2b81186a583463036649d40';
const REF = 'refs/heads/review/emad-rc012-dev12-source-pinned-20261123';
const NAMES = Object.freeze({
  linux: 'ubuntu-latest — source-pinned installer',
  windows: 'windows-latest — source-pinned installer',
  parity: 'Windows + Linux - same Core source, zero live deployment',
  provenance: 'Source-pinned native QA provenance (NoPromote)',
  rollback: 'Windows NSIS old-to-candidate-to-old rollback (NoPromote)',
});

function fixture() {
  return {
    headSha: SHA,
    headBranch: REF.slice('refs/heads/'.length),
    event: 'workflow_dispatch',
    attempt: 2,
    conclusion: 'failure',
    jobs: Object.values(NAMES).map(name => ({
      name, conclusion: name === NAMES.rollback ? 'failure' : 'success',
      steps: name === NAMES.rollback
        ? [{ name: 'Fetch old exact-source built NSIS from previous qualified run', conclusion: 'failure' }]
        : [],
    })),
  };
}

test('historical Linux witness accepts exact signed-source jobs, not unrelated expired Windows rollback', {
  skip: process.platform === 'win32' ? 'jq gate executes on Ubuntu runner' : false,
}, () => {
  const workflow = readFileSync(new URL('../.github/workflows/unified-installer-pilot.yml', import.meta.url), 'utf8');
  const start = '      - name: Fetch exact attested historical Linux DEB (NoPromote)';
  const end = '      - name: One common native install/upgrade/rollback lifecycle';
  assert.equal(workflow.split(start).length, 2, 'one historical witness step');
  const chunk = workflow.split(start)[1].split(end)[0];
  assert.match(chunk, /old_commit=6d67dfd107d6b434e2b81186a583463036649d40/);
  assert.match(chunk, /old_hash=e641dc9eb0a6ec2a35b61346b6627fbe3bd22ba7914517619460dcb42e7aa35e/);
  assert.match(chunk, /run=45114621889/);
  assert.match(chunk, /--json headSha,headBranch,event,attempt,jobs/);
  assert.match(chunk, /gh attestation verify "\$old" --repo "\$repo" --source-digest "\$old_commit"/);
  assert.match(chunk, /--source-ref "\$old_ref" --signer-workflow/);
  assert.match(chunk, /--deny-self-hosted-runners/);
  // Preserve the actual hosted old->candidate->old script and existing CI
  // contract test. A workflow-only re-pin would silently break native QA.
  const shell = readFileSync(new URL('./unified-native-upgrade-smoke.sh', import.meta.url), 'utf8');
  const nativeTests = readFileSync(new URL('./universal-native-smoke.test.mjs', import.meta.url), 'utf8');
  for (const source of [shell, nativeTests]) {
    assert.ok(source.includes('e641dc9eb0a6ec2a35b61346b6627fbe3bd22ba7914517619460dcb42e7aa35e'));
  }
  assert.match(shell, /Remote-Commander-Unified-0\\.12\\.0-dev\\.12-Linux-amd64\\.deb/);
  assert.match(shell, /OLD_SHA256=e641dc9e/);
  assert.match(shell, /Version\\)" = '0\\.12\\.0~dev\\.12'/);
  assert.doesNotMatch(shell, /dev\\.45-Linux-amd64/);
  assert.ok(nativeTests.includes('45114621889'));

  const match = chunk.match(/jq -e --arg sha "\$old_commit" --arg ref "\$old_ref" \\\n\s+'([\s\S]*?)' >\/dev\/null/);
  assert.ok(match, 'actual jq expression in workflow');
  const expression = match[1];
  function accepted(payload) {
    const result = spawnSync('jq', ['-e', '--arg', 'sha', SHA, '--arg', 'ref', REF, expression], {
      input: JSON.stringify(payload), encoding: 'utf8', timeout: 5000,
    });
    assert.ifError(result.error);
    assert.ok([0, 1, 4].includes(result.status), 'jq exited normally');
    return result.status === 0;
  }
  const valid = fixture();
  assert.equal(accepted(valid), true, 'Windows-only historic rollback failure does not invalidate Linux provenance');
  assert.equal(accepted({ ...valid, conclusion: 'success', jobs: valid.jobs.map(j => ({ ...j, conclusion: 'success' })) }), true);
  assert.equal(accepted({ ...valid, headSha: '0'.repeat(40) }), false);
  assert.equal(accepted({ ...valid, headBranch: 'untrusted' }), false);
  assert.equal(accepted({ ...valid, event: 'pull_request' }), false);
  assert.equal(accepted({ ...valid, attempt: 1 }), false, 'no stale attempt accepted');
  assert.equal(accepted({ ...valid, attempt: 3 }), false, 'no new unreviewed rerun accepted');
  assert.equal(accepted({ ...valid, jobs: valid.jobs.map(j => j.name === NAMES.rollback ? { ...j, steps: [] } : j) }), false, 'missing failure identity rejected');
  assert.equal(accepted({ ...valid, jobs: valid.jobs.map(j => j.name === NAMES.rollback ? { ...j, steps: [{ name: 'Unexpected NSIS security regression', conclusion: 'failure' }] } : j) }), false, 'unrelated Windows failure rejected');
  assert.equal(accepted({ ...valid, jobs: valid.jobs.map(j => j.name === NAMES.rollback ? { ...j, steps: [...j.steps, { name: 'Another failing step', conclusion: 'failure' }] } : j) }), false, 'multiple Windows failures rejected');
  assert.equal(accepted({ ...valid, jobs: valid.jobs.filter(j => j.name !== NAMES.provenance) }), false);
  assert.equal(accepted({ ...valid, jobs: valid.jobs.filter(j => j.name !== NAMES.parity) }), false);
  assert.equal(accepted({ ...valid, jobs: valid.jobs.filter(j => j.name !== NAMES.rollback) }), false);
  assert.equal(accepted({ ...valid, jobs: valid.jobs.map(j => j.name === NAMES.linux ? { ...j, conclusion: 'failure' } : j) }), false);
  assert.equal(accepted({ ...valid, jobs: valid.jobs.map(j => j.name === NAMES.provenance ? { ...j, conclusion: 'failure' } : j) }), false);
  assert.equal(accepted({ ...valid, jobs: valid.jobs.concat({ name: 'Unexpected validation', conclusion: 'failure' }) }), false);
  assert.equal(accepted({ ...valid, jobs: valid.jobs.map(j => j.name === NAMES.linux ? { ...j, conclusion: null } : j) }), false);
  assert.equal(accepted({ ...valid, jobs: valid.jobs.map(j => j.name === NAMES.rollback ? { ...j, conclusion: null } : j) }), false);
});
