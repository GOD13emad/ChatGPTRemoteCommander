import { appendFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { renameSync, writeFileSync, writeSync } from 'node:fs';
import os from 'node:os';

// This directly executable QA fixture must reject unbounded argv values
// before allocating large buffers, scheduling children or changing files.
function boundedFixtureInteger(value,fallback,maximum){
  const numeric=Number(value??fallback);
  if(!Number.isSafeInteger(numeric)||numeric<0||numeric>maximum){
    process.stderr.write('QA_FIXTURE_INTEGER_OUT_OF_RANGE\n');
    process.exit(2);
  }
  return numeric;
}
const [mode, arg1, arg2, arg3] = process.argv.slice(2);
if (mode === 'sleep') {
  const delay=boundedFixtureInteger(arg1,100,120000);
  // The accepted branch carries the explicit upper-bound invariant all the
  // way to the timer sink. A rejected duration creates no effects.
  if (delay <= 120000) {
    await new Promise((resolve, reject) => {
      // This closure executes later: enforce the bound again at the actual
      // timer sink instead of relying on a distant outer branch.
      if (delay <= 120000) setTimeout(resolve, delay);
      else reject(new RangeError('QA_FIXTURE_INTEGER_OUT_OF_RANGE'));
    });
    process.stdout.write(arg2 || 'done');
  } else process.exit(2);
} else if (mode === 'linger-stdio') {
  const holdMs = boundedFixtureInteger(arg3,10000,120000);
  const child = spawn(process.execPath, ['-e', `setTimeout(()=>{},${holdMs})`], {
    detached: true,
    windowsHide: true,
    cwd: os.tmpdir(),
    stdio: ['ignore', 'inherit', 'inherit']
  });
  child.unref();
  // Signal that the direct child has actually been scheduled and established
  // the inherited-stdio condition. The regression timer starts from this
  // marker, not from operation creation under unrelated CI scheduler load.
  if (arg2) {
    const readyTmp = arg2 + '.tmp-' + process.pid;
    writeFileSync(readyTmp, String(child.pid) + '\n', 'utf8');
    renameSync(readyTmp, arg2);
  }
  // Write the direct child's tiny marker synchronously, then exit immediately.
  // This constructs the intended regression condition without depending on a
  // stream callback that can be delayed under hosted-runner load while the
  // detached grandchild keeps the inherited pipe descriptor open.
  writeSync(1, arg1 || 'parent-done');
  process.exit(0);
} else if (mode === 'large') {
  const bytes = boundedFixtureInteger(arg1,1024,4*1024*1024);
  if (bytes <= 4194304) {
    process.stdout.write('x'.repeat(bytes));
  } else process.exit(2);
} else if (mode === 'effect') {
  const delay=boundedFixtureInteger(arg2,100,120000);
  if (delay <= 120000) {
    await appendFile(arg1, 'x', 'utf8');
    await new Promise((resolve, reject) => {
      // This closure executes later: enforce the bound again at the actual
      // timer sink instead of relying on a distant outer branch.
      if (delay <= 120000) setTimeout(resolve, delay);
      else reject(new RangeError('QA_FIXTURE_INTEGER_OUT_OF_RANGE'));
    });
    process.stdout.write('effect-done');
  } else process.exit(2);
} else if (mode === 'write') {
  await writeFile(arg1, arg2 || 'ok', 'utf8');
} else {
  process.stderr.write('unknown mode');
  process.exitCode = 2;
}
