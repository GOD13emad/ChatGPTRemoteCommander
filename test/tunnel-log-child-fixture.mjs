import fs from 'node:fs';

function boundedFixtureInteger(value,fallback,maximum){
 const number=Number(value??fallback);
 if(!Number.isSafeInteger(number)||number<1||number>maximum){
  process.stderr.write('TUNNEL_FIXTURE_UNBOUNDED_INPUT\n');
  process.exit(2);
 }
 return number;
}
const pidFile = process.argv[2];
const chunks = boundedFixtureInteger(process.argv[3],12,128);
const chunkBytes = boundedFixtureInteger(process.argv[4],65536,1024*1024);
if(chunks*chunkBytes>8*1024*1024){
 process.stderr.write('TUNNEL_FIXTURE_UNBOUNDED_INPUT\n');
 process.exit(2);
}
fs.writeFileSync(pidFile, String(process.pid) + '\n');
for (let i = 0; i < chunks; i += 1) {
  const byte = 65 + (i % 26);
  // Keep the size proof on the branch that performs the allocation.
  if (chunkBytes <= 1048576) {
    const chunk = Buffer.alloc(chunkBytes, byte);
    await new Promise((resolve, reject) => {
      const stream = i % 5 === 4 ? process.stderr : process.stdout;
      if (stream.write(chunk)) resolve();
      else {
        stream.once('drain', resolve);
        stream.once('error', reject);
      }
    });
  } else process.exit(2);
  await new Promise(resolve => setTimeout(resolve, 8));
}
process.stdout.write(Buffer.from('TUNNEL_CHILD_DONE\n'));
