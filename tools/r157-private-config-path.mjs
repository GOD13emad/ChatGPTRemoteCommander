// Isolated GitHub-hosted R157 only: create a real owner-private config root.
// Never changes production Host path admission or a live installation.
import path from 'node:path';
import {makeOwnerPrivateTestTemp} from '../test/helpers/owner-private-temp.mjs';

const fail = code => { process.stderr.write(code + '\n'); process.exitCode = 2; };
const env = process.env;
if(process.platform !== 'win32' || env.CI !== 'true' ||
   env.GITHUB_ACTIONS !== 'true' || env.RUNNER_OS !== 'Windows' ||
   env.RUNNER_ENVIRONMENT !== 'github-hosted' || !env.RUNNER_TEMP ||
   !env.LOCALAPPDATA) {
  fail('R157_PRIVATE_CONFIG_HOSTED_SCOPE_REQUIRED');
} else {
  const expected = path.resolve(env.RUNNER_TEMP, 'remote-commander-updater-r157',
    'STATE', 'ChatGPTRemoteCommander').toLowerCase();
  const actual = path.resolve(env.LOCALAPPDATA, 'ChatGPTRemoteCommander').toLowerCase();
  if(actual !== expected) {
    fail('R157_PRIVATE_CONFIG_STATE_SCOPE_INVALID');
  } else {
    try {
      process.stdout.write(await makeOwnerPrivateTestTemp('rc-r157-private-config-'));
    } catch {
      fail('R157_PRIVATE_CONFIG_OWNER_ROOT_UNVERIFIED');
    }
  }
}
