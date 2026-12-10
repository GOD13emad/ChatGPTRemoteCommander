import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';

const source=fileURLToPath(new URL('../tools/owner-atspi-semantic.py',import.meta.url));

test('AT-SPI browser executable check binds to pinned proc inode, not app label or caller pathname',()=>{
  const text=fs.readFileSync(source,'utf8');
  assert.match(text,/with os\.scandir\(root_fd\) as entries:/);
  assert.match(text,/os\.readlink\("exe", dir_fd=process_fd\)/);
  assert.match(text,/os\.stat\("exe", dir_fd=process_fd\)/);
  assert.match(text,/executable_stat\.st_uid != 0/);
  assert.match(text,/executable_stat\.st_mode & 0o022/);
  assert.doesNotMatch(text,/os\.stat\(executable\)/);
  assert.doesNotMatch(text,/os\.open\(str\(pid\)/);
});

test('AT-SPI browser executable guard rejects spoofed owner application and allows root-owned matching executable families',{
  skip:process.platform!=='linux'
},()=>{
  const py=[
    'import importlib.util,os,sys,types,stat',
    'from unittest.mock import patch',
    'gi=types.ModuleType("gi")',
    'gi.require_version=lambda *args:None',
    'repo=types.ModuleType("gi.repository")',
    'repo.Atspi=object()',
    'gi.repository=repo',
    'sys.modules["gi"]=gi',
    'sys.modules["gi.repository"]=repo',
    'spec=importlib.util.spec_from_file_location("rc_atspi_binary_guard",sys.argv[1])',
    'mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)',
    'pid=os.getpid()',
    'def deny(label,exe,uid,mode):',
    '    with patch.object(mod.os,"readlink",return_value=exe),patch.object(mod.os,"stat",return_value=types.SimpleNamespace(st_uid=uid,st_mode=stat.S_IFREG|mode)):',
    '        try:mod.assert_browser_executable(pid,label)',
    '        except ValueError as exc:assert str(exc)=="ATSPI_BROWSER_EXECUTABLE_UNVERIFIED",str(exc)',
    '        else:raise AssertionError("spoof accepted: "+label+" / "+exe)',
    'deny("Firefox","/tmp/owned/firefox",42000,0o700)',
    'deny("Google Chrome","/tmp/owned/chrome",42000,0o700)',
    'deny("Google Chrome","/opt/google/chrome/chrome",0,0o777)',
    'deny("Google Chrome","/opt/google/chrome/chrome (deleted)",0,0o755)',
    'deny("Firefox","/opt/google/chrome/chrome",0,0o755)',
    'deny("Google Chrome","relative/chrome",0,0o755)',
    'cases=[("Firefox","/usr/lib/firefox/firefox"),("Brave Browser","/opt/brave.com/brave/brave"),("Google Chrome","/opt/google/chrome/chrome"),("Chromium Browser","/usr/bin/chromium"),("Microsoft Edge","/opt/microsoft/msedge/msedge"),("Vivaldi","/opt/vivaldi/vivaldi-bin"),("Opera","/usr/lib/opera/opera")]',
    'for name,exe in cases:',
    '    with patch.object(mod.os,"readlink",return_value=exe),patch.object(mod.os,"stat",return_value=types.SimpleNamespace(st_uid=0,st_mode=stat.S_IFREG|0o755)):',
    '        mod.assert_browser_executable(pid,name)',
    'print("ATSPI_EXECUTABLE_INODE_PROVENANCE_PASS")'
  ].join('\n');
  const r=spawnSync('/usr/bin/python3',['-I','-B','-c',py,source],{encoding:'utf8',timeout:6500});
  assert.equal(r.status,0,r.error?.message||r.stderr||r.stdout);
  assert.match(r.stdout,/ATSPI_EXECUTABLE_INODE_PROVENANCE_PASS/);
});
