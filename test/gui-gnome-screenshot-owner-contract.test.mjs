import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, symlinkSync, existsSync, readFileSync } from 'node:fs';
const helper = fileURLToPath(new URL('../tools/gui-control-linux.py', import.meta.url));
const screenshotProbeScript = String.raw`
import os,sys,types,json,runpy
gi=types.ModuleType('gi')
gi.require_version=lambda *a:None
repo=types.ModuleType('gi.repository')
for name in ('Gio','GLib','GdkPixbuf'):
    setattr(repo,name,types.SimpleNamespace())
repo.GLib.get_user_runtime_dir=lambda:os.environ['RC012_TEST_RUNTIME']
gi.repository=repo
sys.modules['gi']=gi
sys.modules['gi.repository']=repo
scope=runpy.run_path(sys.argv[1],run_name='no_gui_screenshot_probe')
print(json.dumps(scope['convert_screenshot']({}, {'path':sys.argv[2]})))
`;

function photoProbe(runtime, filename) {
  const p = spawnSync('python3', ['-c', screenshotProbeScript, helper, filename], {
    env:{...process.env, RC012_TEST_RUNTIME:runtime},
    encoding:'utf8', timeout:5000, maxBuffer:65536
  });
  assert.equal(p.status, 0, p.error?.message || p.stderr);
  return JSON.parse(p.stdout.trim());
}

test('GNOME rejects extension screenshot path outside the private runtime directory without unlinking',
  {skip: process.platform !== 'linux'}, () => {
    const home = mkdtempSync(path.join(os.tmpdir(), 'rc012-gnome-image-path-'));
    try {
      const runtime = path.join(home, 'runtime');
      mkdirSync(runtime, {mode:0o700});
      const unrelated = path.join(home, 'unrelated.txt');
      writeFileSync(unrelated, 'keep');
      assert.equal(photoProbe(runtime, unrelated).error, 'GUI_CAPTURE_FILE_UNTRUSTED');
      assert.equal(readFileSync(unrelated,'utf8'), 'keep');
    } finally { rmSync(home,{recursive:true,force:true}); }
  });

test('GNOME cleans the exact private generated screenshot after an encoding error',
  {skip: process.platform !== 'linux'}, () => {
    const home = mkdtempSync(path.join(os.tmpdir(), 'rc012-gnome-image-owned-'));
    try {
      const runtime=path.join(home,'runtime');
      const dir=path.join(runtime,'chatgpt-remote-commander','gui');
      mkdirSync(dir,{recursive:true,mode:0o700});
      const generated=path.join(dir,'shot-12345678-1234-1234-1234-123456789abc.png');
      writeFileSync(generated,'not-an-image',{mode:0o600});
      assert.equal(photoProbe(runtime, generated).error, 'GUI_IMAGE_ENCODE_FAILED');
      assert.equal(existsSync(generated),false);
    } finally { rmSync(home,{recursive:true,force:true}); }
  });

test('GNOME refuses screenshot symlink without deleting symlink or target',
  {skip: process.platform !== 'linux'}, () => {
    const home = mkdtempSync(path.join(os.tmpdir(), 'rc012-gnome-image-symlink-'));
    try {
      const runtime=path.join(home,'runtime');
      const dir=path.join(runtime,'chatgpt-remote-commander','gui');
      mkdirSync(dir,{recursive:true,mode:0o700});
      const unrelated=path.join(home,'unrelated.txt');
      writeFileSync(unrelated,'preserve');
      const link=path.join(dir,'shot-12345678-1234-1234-1234-123456789abc.png');
      symlinkSync(unrelated,link);
      assert.equal(photoProbe(runtime,link).error,'GUI_CAPTURE_FILE_UNTRUSTED');
      assert.equal(readFileSync(unrelated,'utf8'),'preserve');
      assert.equal(existsSync(link),true);
    } finally { rmSync(home,{recursive:true,force:true}); }
  });


