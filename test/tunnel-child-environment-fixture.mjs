import fs from 'node:fs';
// The caller sets cwd to its fresh 0700 QA fixture directory. Never use a
// command-line pathname as a write target or overwrite a raced existing file.
fs.writeFileSync('child-env.json',
  JSON.stringify(Object.fromEntries(Object.entries(process.env)
    .sort(([a],[b])=>a.localeCompare(b)))),
  {flag:'wx',mode:0o600});
process.stdout.write('TUNNEL_CHILD_ENV_CAPTURED\n');
