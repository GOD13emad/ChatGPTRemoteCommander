import fs from 'node:fs';

const pidFile = process.argv[2];
const bounded = (raw, fallback, min, max) => {
  const n = raw === undefined ? fallback : Number(raw);
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    process.stderr.write('TUNNEL_FIXTURE_RESOURCE_LIMIT\n');
    process.exit(2);
  }
  return Math.max(min, Math.min(max, n));
};
const chunks = bounded(process.argv[3], 12, 1, 64);
const chunkBytes = bounded(process.argv[4], 65536, 1, 1048576);
if (chunks * chunkBytes > 16777216) {
  process.stderr.write('TUNNEL_FIXTURE_TOTAL_LIMIT\n');
  process.exit(2);
}
fs.writeFileSync(pidFile, String(process.pid) + '\n');
for (let i = 0; i < chunks; i += 1) {
  const byte = 65 + (i % 26);
  const chunk = Buffer.alloc(Math.min(1048576, chunkBytes), byte);
  await new Promise((resolve, reject) => {
    const stream = i % 5 === 4 ? process.stderr : process.stdout;
    if (stream.write(chunk)) resolve();
    else {
      stream.once('drain', resolve);
      stream.once('error', reject);
    }
  });
  await new Promise(resolve => setTimeout(resolve, 8));
}
process.stdout.write(Buffer.from('TUNNEL_CHILD_DONE\n'));
