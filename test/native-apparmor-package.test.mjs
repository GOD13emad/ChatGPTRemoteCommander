import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const merge=fs.readFileSync(path.join(root,'packaging/unified/merge-native-deb.sh'),'utf8');
const start=merge.indexOf("profile_source=gui/'opt/Remote Commander/resources/apparmor-profile'");
const end=merge.indexOf('# The only generated executable control',start);
assert.ok(start>0&&end>start);
const block=merge.slice(start,end);
const profile='abi <abi/4.0>,\ninclude <tunables/global>\n\nprofile "remote-commander-unified" "/opt/Remote Commander/remote-commander-unified" flags=(unconfined) {\n  userns,\n\n  # Site-specific additions and overrides. See local/README for details.\n  include if exists <local/remote-commander-unified>\n}';
const sha='855c0a71685d3cb4cee174f0c103491672af9eb712cfc7e99cbdee3ba594ff72';
const shaOf=b=>createHash('sha256').update(b).digest('hex');
test('AppArmor packaging admits only the qualified exact application policy and no vendor maintainer hooks',()=>{
 assert.equal(shaOf(profile),sha);
 assert.ok(block.includes(sha));
 assert.match(merge,/conffiles\\ncontrol\\nmd5sums\\npostinst/);
 assert.match(merge,/RC012_GUI_MAINTAINER_SCRIPT_OMITTED/);
 assert.match(merge,/RC012_MERGED_APPARMOR_PROFILE_DRIFT/);
 assert.doesNotMatch(block,/subprocess|os\.system|apparmor_parser|sysctl/);
 assert.doesNotMatch(profile,/\*|\/home\/|\/tmp\//);
});
function fixture(fn){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'rc-apparmor-package-'));
 try{
  const native=path.join(tmp,'native'),gui=path.join(tmp,'gui');
  fs.mkdirSync(path.join(native,'DEBIAN'),{recursive:true,mode:0o755});
  fs.chmodSync(native,0o755);fs.chmodSync(path.join(native,'DEBIAN'),0o755);
  const resource=path.join(gui,'opt/Remote Commander/resources/apparmor-profile');
  fs.mkdirSync(path.dirname(resource),{recursive:true});fs.writeFileSync(resource,profile);
  const stage=()=>spawnSync('python3',['-c',
    'import pathlib,hashlib,os,sys\nnative=pathlib.Path(sys.argv[1])\ngui=pathlib.Path(sys.argv[2])\n'+block,
    native,gui],{encoding:'utf8',timeout:10000});
  return fn({tmp,native,resource,stage});
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
test('real conffile-only DEB fixture declares the exact AppArmor profile',
 {skip:process.platform!=='linux'},()=>fixture(({tmp,native,stage})=>{
 const result=stage();assert.equal(result.status,0,result.stderr);
 const destination=path.join(native,'etc/apparmor.d/remote-commander-unified');
 assert.equal(shaOf(fs.readFileSync(destination)),sha);
 assert.equal(fs.statSync(destination).mode&0o777,0o644);
 fs.writeFileSync(path.join(native,'DEBIAN/control'),
  'Package: rc-apparmor-qa-fixture\nVersion: 1\nArchitecture: all\nMaintainer: QA <qa@example.invalid>\nDescription: No-install conffile fixture\n');
 fs.writeFileSync(path.join(native,'DEBIAN/md5sums'),
  createHash('md5').update(profile).digest('hex')+'  etc/apparmor.d/remote-commander-unified\n');
 const deb=path.join(tmp,'fixture.deb');
 const build=spawnSync('dpkg-deb',['--root-owner-group','--build',native,deb],{encoding:'utf8'});
 assert.equal(build.status,0,build.stderr);
 const control=path.join(tmp,'control'),payload=path.join(tmp,'payload');
 for(const [flag,dest] of [['-e',control],['-x',payload]]){
  const r=spawnSync('dpkg-deb',[flag,deb,dest],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);
 }
 assert.deepEqual(fs.readdirSync(control).sort(),['conffiles','control','md5sums']);
 assert.equal(fs.readFileSync(path.join(control,'conffiles'),'utf8'),'/etc/apparmor.d/remote-commander-unified\n');
 assert.equal(shaOf(fs.readFileSync(path.join(payload,'etc/apparmor.d/remote-commander-unified'))),sha);
}));
test('unqualified policy, aliases and preexisting configuration cannot be staged',
 {skip:process.platform!=='linux'},()=>{
 fixture(({resource,stage})=>{fs.appendFileSync(resource,'\n# change\n');const r=stage();assert.notEqual(r.status,0);assert.match(r.stderr,/PROFILE_UNQUALIFIED/);});
 fixture(({tmp,resource,stage})=>{const other=path.join(tmp,'other');fs.renameSync(resource,other);fs.symlinkSync(other,resource);const r=stage();assert.notEqual(r.status,0);assert.match(r.stderr,/PROFILE_UNQUALIFIED/);});
 fixture(({native,stage})=>{const p=path.join(native,'etc/apparmor.d/remote-commander-unified');fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,'site policy');const r=stage();assert.notEqual(r.status,0);assert.match(r.stderr,/DESTINATION_CONFLICT/);assert.equal(fs.readFileSync(p,'utf8'),'site policy');});
 fixture(({tmp,native,stage})=>{const other=path.join(tmp,'other');fs.mkdirSync(other);fs.symlinkSync(other,path.join(native,'etc'));const r=stage();assert.notEqual(r.status,0);assert.match(r.stderr,/DIRECTORY_UNSAFE/);assert.deepEqual(fs.readdirSync(other),[]);});
});


const hookPath=path.join(root,'packaging/unified/debian-apparmor-postinst.sh');
const hook=fs.readFileSync(hookPath,'utf8');
test('only the exact committed configure hook is included and verified',()=>{
 assert.match(merge,/show HEAD:packaging\/unified\/debian-apparmor-postinst\.sh/);
 assert.match(merge,/RC012_MERGED_APPARMOR_HOOK_DRIFT/);
 assert.match(hook,/^#!\/bin\/sh/);
 assert.match(hook,/DPKG_MAINTSCRIPT_PACKAGE/);
 assert.match(hook,/DPKG_ROOT/);
 assert.ok(hook.includes('/usr/sbin/apparmor_parser -r -T -K "$profile"'));
 assert.doesNotMatch(hook,/\b(?:sysctl|systemctl|pkexec|sudo|eval)\b/);
 assert.equal((hook.match(/\/usr\/sbin\/apparmor_parser -r/g)||[]).length,1);
});
test('native configure lifecycle respects admin policy and reports parser failure (synthetic only)',
 {skip:process.platform!=='linux'},()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'rc-apparmor-hook-'));
 try{
  const bin=path.join(tmp,'bin'),etc=path.join(tmp,'etc'),opt=path.join(tmp,'opt');
  const conf=path.join(etc,'apparmor.d/remote-commander-unified');
  const exe=path.join(opt,'Remote Commander/remote-commander-unified');
  const log=path.join(tmp,'parser.log'),script=path.join(tmp,'postinst');
  for(const d of [bin,path.dirname(conf),path.dirname(exe),path.join(etc,'apparmor.d/disable'),
    path.join(etc,'apparmor.d/force-complain'),path.join(etc,'apparmor.d/local')])
    fs.mkdirSync(d,{recursive:true,mode:0o755});
  for(const d of [etc,path.dirname(conf),opt,path.dirname(exe),path.join(etc,'apparmor.d/local')])fs.chmodSync(d,0o755);
  fs.writeFileSync(conf,profile,{mode:0o644});fs.chmodSync(conf,0o644);
  fs.writeFileSync(exe,'fixture',{mode:0o755});fs.chmodSync(exe,0o755);
  const stub=(name,text)=>{const f=path.join(bin,name);fs.writeFileSync(f,'#!/bin/sh\n'+text+'\n',{mode:0o755});return f;};
  const id=stub('id','printf "%s\\n" "${QA_UID:-0}"');
  const stat=stub('stat','if [ "$2" = "%u:%g" ]; then printf "%s\\n" "${QA_OWNER:-0:0}"; else exec /usr/bin/stat "$@"; fi');
  const aa=stub('aa-enabled','exit "${QA_AA_EXIT:-0}"');
  const parser=stub('apparmor_parser','printf "%s\\n" "$@" > "$QA_LOG"; exit "${QA_PARSER_EXIT:-0}"');
  // All privileged operations are substituted only in a disposable test copy.
  const synthetic=hook.replaceAll('/usr/bin/id',id).replaceAll('/usr/bin/stat',stat)
    .replaceAll('/usr/bin/aa-enabled',aa).replaceAll('/usr/sbin/apparmor_parser',parser)
    .replaceAll('/etc',etc).replaceAll('/opt',opt);
  fs.writeFileSync(script,synthetic);
  const run=(overrides={},action='configure')=>{
    fs.rmSync(log,{force:true});
    const r=spawnSync('/bin/sh',[script,action],{encoding:'utf8',
      env:{PATH:'/usr/bin:/bin',DPKG_MAINTSCRIPT_PACKAGE:'chatgpt-remote-commander',QA_LOG:log,...overrides},timeout:5000});
    return {status:r.status,out:r.stdout,err:r.stderr,called:fs.existsSync(log),
      args:fs.existsSync(log)?fs.readFileSync(log,'utf8').trimEnd().split('\n'):[]};
  };
  let r=run();assert.equal(r.status,0,r.err);assert.match(r.out,/PROFILE_CONFIGURED/);
  assert.deepEqual(r.args,['-r','-T','-K',conf]);
  for(const [env,action,status] of [[{},'abort-upgrade',0],[{DPKG_ROOT:'/fixture'},'configure',0],
    [{DPKG_MAINTSCRIPT_PACKAGE:'other'},'configure',1],[{QA_UID:'1000'},'configure',1],
    [{QA_AA_EXIT:'1'},'configure',0],[{QA_OWNER:'1000:1000'},'configure',0]]){
    r=run(env,action);assert.equal(r.status,status,r.err);assert.equal(r.called,false);
  }
  for(const dir of ['disable','force-complain']){
    const marker=path.join(etc,'apparmor.d',dir,'remote-commander-unified');
    fs.symlinkSync('/nonexistent-fixture',marker);r=run();assert.equal(r.called,false);
    assert.match(r.out,/ADMIN_POLICY/);fs.unlinkSync(marker);
  }
  fs.chmodSync(conf,0o664);r=run();assert.equal(r.called,false);assert.match(r.out,/PATH_WRITABLE/);
  fs.chmodSync(conf,0o644);fs.appendFileSync(conf,'\\n# site config');r=run();assert.equal(r.called,false);
  assert.match(r.out,/ADMIN_CONFFILE/);fs.writeFileSync(conf,profile);
  const local=path.join(etc,'apparmor.d/local/remote-commander-unified');
  fs.writeFileSync(local,'# administrator policy');r=run();assert.equal(r.called,false);assert.match(r.out,/ADMIN_LOCAL_POLICY/);
  fs.writeFileSync(local,'');fs.chmodSync(local,0o644);r=run();assert.equal(r.called,true);assert.equal(r.status,0);
  fs.unlinkSync(local);fs.symlinkSync('/nonexistent-fixture',local);r=run();assert.equal(r.called,false);
  fs.unlinkSync(local);
  r=run({QA_PARSER_EXIT:'7'});assert.equal(r.status,7);assert.equal(r.called,true);
  assert.doesNotMatch(r.out,/PROFILE_CONFIGURED/);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
