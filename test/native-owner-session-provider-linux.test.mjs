import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createLinuxNativeOwnerSessionProvider} from '../src/native-owner-session-provider-linux.mjs';
import {createNativeOwnerAdministrationAuthorizer,compactNativeOwnerGrantPrompt} from '../src/native-owner-administration-authorizer.mjs';
import {createLinuxV101OwnerSecurityStack} from '../src/v101-linux-owner-security-bootstrap.mjs';

const LOGINCTL='/usr/bin/loginctl';
const SYSTEMCTL='/usr/bin/systemctl';
const PYTHON='/usr/bin/python3';
const ZENITY='/usr/bin/zenity';
const HASH='a'.repeat(64);
const BINDING='b'.repeat(64);
const route=()=>({
  hostId:'host-1',profileId:'profile-1',principalId:'owner-1',
  conversationId:'chat-1',operationId:'step-1',
  target:{kind:'workflow-root',id:'root-1'}
});
const env=()=>({
  PATH:'/usr/bin:/bin',HOME:'/home/owner',USER:'owner',LOGNAME:'owner',
  XDG_SESSION_ID:'4',XDG_SESSION_TYPE:'x11',XDG_CURRENT_DESKTOP:'KDE',
  DISPLAY:':0',DBUS_SESSION_BUS_ADDRESS:'unix:path=/run/user/1000/bus',
  XDG_RUNTIME_DIR:'/run/user/1000'
});
function logind(overrides={}){
  const values={
    Id:'4',User:'1000',Seat:'seat0',Active:'yes',Remote:'no',
    Type:'x11',Class:'user',Display:':0',Leader:'3519',State:'active',
    ...overrides
  };
  return Object.entries(values).map(([k,v])=>k+'='+v).join('\n')+'\n';
}
function providerOptions({
  execFileImpl=(file,args,options,callback)=>callback(null,logind(), ''),
  envValue=env(),uid=()=>1000,readFileImpl=()=>'/user.slice/user-1000.slice/user@1000.service/app.slice/commander.service',
  readlinkImpl=()=> 'user:[4026531837]',verifyExecutable=()=>{}
}={}){
  return {
    platform:'linux',execFileImpl,env:envValue,getuid:uid,readFileImpl,
    readlinkImpl,verifyExecutable,commandTimeoutMs:1000,dialogTimeoutMs:10000
  };
}
function ownerContext(overrides={}){
  return Object.freeze({
    source:'native-owner-attested',hostId:'host-1',profileId:'profile-1',
    principalId:'owner-1',conversationId:'chat-1',bindingId:BINDING,
    ownerSidHash:HASH,expiresAtMs:Date.now()+60_000,...overrides
  });
}
function workerContext(overrides={}){
  return Object.freeze({
    hostId:'host-1',profileId:'profile-1',principalId:'owner-1',
    conversationId:'chat-1',bindingId:BINDING,workerId:'cw_'+'c'.repeat(64),
    keyId:'d'.repeat(64),ownerSidHash:HASH,deviceProvider:'native-key-store',
    deviceIdHash:'e'.repeat(64),tunnelProvider:'openai-secure-mcp-tunnel',
    tunnelIdHash:'f'.repeat(64),capabilityPolicyDigest:'1'.repeat(64),
    ...overrides
  });
}
function adminRequest(context=workerContext(),overrides={}){
  return {
    kind:'worker-enrollment-grant',action:'ACTIVE',status:'ACTIVE',actor:'owner-1',
    workerContext:context,reason:'owner approved this worker',
    expiresAtMs:Date.now()+30_000,...overrides
  };
}

test('Linux provider hashes the current OS UID and resolves an active local logind seat',async()=>{
  const calls=[];
  const provider=createLinuxNativeOwnerSessionProvider(providerOptions({
    execFileImpl:(file,args,options,callback)=>{
      calls.push({file,args,options});
      callback(null,logind(),'');
    },
    verifyExecutable:file=>assert.ok([LOGINCTL,ZENITY].includes(file))
  }));
  const expected=createHash('sha256')
    .update('commander.os-owner.sid.v1\0linux\0uid=1000\0userns=user:[4026531837]')
    .digest('hex');
  assert.equal(await provider.resolveOwnerSidHash(),expected);
  const snapshot=await provider.getOwnerSessionSnapshot();
  assert.deepEqual(snapshot,{
    source:'native-linux-owner-session',ownerSidHash:expected,
    osSessionId:'linux-logind-4',seatId:'seat0',displayId:':0',
    sessionType:'x11',leaderPid:3519
  });
  assert.equal(calls.length,1);
  assert.equal(calls[0].file,LOGINCTL);
  assert.ok(calls[0].args.includes('show-session'));
  assert.equal(calls[0].options.timeout,1000);
});

test('Linux systemd owner service without XDG_SESSION_ID resolves only an active local logind auto seat',async()=>{
  const calls=[];
  const environment=env();delete environment.XDG_SESSION_ID;
  const provider=createLinuxNativeOwnerSessionProvider(providerOptions({
    envValue:environment,
    execFileImpl:(file,args,opts,callback)=>{
      calls.push({file,args});callback(null,logind(),'');
    }
  }));
  const snapshot=await provider.getOwnerSessionSnapshot();
  assert.equal(snapshot.osSessionId,'linux-logind-4');
  assert.equal(snapshot.seatId,'seat0');
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].args.slice(0,3),['show-session','auto','--no-pager']);
  assert.match(snapshot.ownerSidHash,/^[0-9a-f]{64}$/);
});

function pinnedWaylandFixture(c={}){
  const environment=env();
  delete environment.XDG_SESSION_ID;
  delete environment.XDG_SESSION_TYPE;
  delete environment.WAYLAND_DISPLAY;
  if(c.explicitDisplay)environment.WAYLAND_DISPLAY=c.explicitDisplay;
  if(c.explicitType)environment.XDG_SESSION_TYPE='wayland';
  if(c.directSession){environment.XDG_SESSION_ID='4';environment.XDG_SESSION_TYPE='wayland';}
  const calls=[],watchers=[];
  let displayWatcher=null,socketChangedDuringDialog=false;
  const expectedGroup='/user.slice/user-1000.slice/user@1000.service/session.slice/org.gnome.Shell@ubuntu.service';
  const unit='MainPID='+(c.shellPid||'3909')+'\nActiveState='+
    (c.shellState||'active')+'\nControlGroup='+(c.shellGroup||expectedGroup)+'\n';
  const manager=c.manager??'XDG_SESSION_TYPE=wayland\nWAYLAND_DISPLAY=wayland-0\n';
  const listener=c.listener??'0000000000000000: 00000002 00000000 00010000 0001 01 1051878 /run/user/1000/wayland-0\n';
  const provider=createLinuxNativeOwnerSessionProvider({
    ...providerOptions({
      envValue:environment,
      readFileImpl:file=>{
        if(file==='/proc/self/cgroup')
          return '0::/user.slice/user-1000.slice/user@1000.service/app.slice/commander.service';
        if(file==='/proc/3909/comm')return (c.shellComm||'gnome-shell')+'\n';
        if(file==='/proc/3909/cgroup')return '0::'+(c.procGroup||expectedGroup)+'\n';
        if(file==='/proc/3909/stat'){
          const parts=Array.from({length:20},(_,i)=>i===0?'S':i===19?
            (c.rotateStart&&socketChangedDuringDialog?'3392':'3391'):'1');
          return '3909 (gnome-shell) '+parts.join(' ')+'\n';
        }
        if(file==='/proc/net/unix')return 'Num RefCount Protocol Flags Type St Inode Path\n'+listener;
        throw Error('unexpected read '+file);
      },
      readlinkImpl:file=>{
        if(file==='/proc/self/ns/user')return 'user:[4026531837]';
        if(file==='/proc/3909/fd/44')return c.fdLink??'socket:[1051878]';
        if(file==='/proc/3909/exe')return c.executable??'/usr/bin/gnome-shell';
        return 'socket:[other]';
      },
      verifyExecutable:file=>{
        if(c.untrustedSystemctl&&file===SYSTEMCTL)
          throw Object.assign(Error('untrusted'),{code:'NATIVE_OWNER_EXECUTABLE_UNTRUSTED'});
        assert.ok([LOGINCTL,SYSTEMCTL,ZENITY,PYTHON].includes(file));
      },
      execFileImpl:(file,args,options,callback)=>{
        calls.push({file,args,options});
        if(file===LOGINCTL&&args[0]==='show-session'&&args.includes('Id'))
          return callback(null,logind({Type:'wayland',Display:'',...(c.logindOverride||{})}),'');
        if(file===LOGINCTL&&args[0]==='show-session')
          return callback(null,'Service='+(c.sessionService||'gdm-password')+'\n','');
        if(file===LOGINCTL&&args[0]==='show-user')
          return callback(null,'Display='+(c.nativeDisplay||'4')+'\n','');
        if(file===SYSTEMCTL&&args[1]==='show-environment')
          return c.managerFailed?callback(Error('manager unavailable'),'','')
            :callback(null,manager,'');
        if(file===SYSTEMCTL&&args[1]==='show'&&args[2]==='gnome-session@ubuntu.target')
          return callback(null,'ActiveState='+(c.targetState||'active')+'\n','');
        if(file===SYSTEMCTL&&args[1]==='show'&&args[2]==='org.gnome.Shell@ubuntu.service')
          return callback(null,args.includes('FragmentPath')
            ?'FragmentPath='+(c.fragmentPath??'/usr/lib/systemd/user/org.gnome.Shell@.service')+'\nDropInPaths='+(c.dropins??'')+'\n'
            :unit,'');
        if(file===PYTHON){
          return callback(null,(c.peerPid??3909)+' '+(c.peerUid??1000)+'\n','');
        }
        if(file===ZENITY){
          if(c.rotateSocket||c.rotateStart)socketChangedDuringDialog=true;
          if(c.signalSocketChange)displayWatcher?.('rename','wayland-0');
          return callback(null,'','');
        }
        throw Error('unexpected executable');
      }
    }),
    lstatImpl:file=>{
      if(file==='/run/user/1000')return {
        isDirectory:()=>true,isSymbolicLink:()=>c.runtimeSymlink===true,
        uid:c.runtimeUid??1000,mode:c.runtimeMode??0o40700
      };
      if(file==='/run/user/1000/wayland-0'||file==='/run/user/1000/wayland-1'){
        return {isSocket:()=>c.socketType!==false,
          isSymbolicLink:()=>false,uid:c.socketUid??1000,
          ino:socketChangedDuringDialog?2324:2323,dev:1};
      }
      if(file==='/proc/3909')return {
        isDirectory:()=>true,isSymbolicLink:()=>false,uid:c.procUid??1000
      };
      if(file==='/usr/bin/gnome-shell'||file==='/usr/lib/systemd/user/org.gnome.Shell@.service')
        return {isFile:()=>true,isSymbolicLink:()=>false,
          uid:file==='/usr/bin/gnome-shell'?(c.binUid??0):(c.unitUid??0),
          mode:c.binMode??0o100755};
      throw Error('unexpected lstat '+file);
    },
    realpathImpl:file=>c.runtimeRealpath??file,
    readdirImpl:file=>{
      if(file==='/proc/3909/fd')return ['43','44'];
      throw Error('unexpected readdir '+file);
    },
    watchImpl:(dir,options,onChange)=>{
      assert.equal(dir,'/run/user/1000');
      displayWatcher=onChange;
      const watcher={closed:false,on:()=>watcher,close:()=>{watcher.closed=true}};
      watchers.push(watcher);return watcher;
    }
  });
  return {provider,calls,watchers};
}

test('Wayland fallback binds logind display to official GNOME kernel listener and native dialog',async()=>{
  const {provider,calls,watchers}=pinnedWaylandFixture();
  const snapshot=await provider.getOwnerSessionSnapshot();
  assert.equal(snapshot.sessionType,'wayland');
  assert.equal(snapshot.displayId,'wayland-0');
  assert.equal(snapshot.osSessionId,'linux-logind-4');
  assert.match(snapshot.waylandSeatBinding,/^[a-f0-9]{64}$/);
  assert.ok(calls.some(x=>x.file===LOGINCTL&&x.args[0]==='show-user'));
  assert.ok(calls.some(x=>x.file===SYSTEMCTL
    &&x.args.includes('org.gnome.Shell@ubuntu.service')));
  const accepted=await provider.requestConsent({
    title:'QA local owner dialog',message:'Mock dialog, no OS grant',
    expectedOwnerSidHash:snapshot.ownerSidHash,
    expectedOsSessionId:snapshot.osSessionId
  });
  assert.equal(accepted,true,'only the mocked dialog succeeds');
  const dialog=calls.find(x=>x.file===ZENITY);
  assert.equal(dialog.options.env.WAYLAND_DISPLAY,'wayland-0');
  assert.equal(dialog.options.env.XDG_SESSION_TYPE,'wayland');
  assert.equal(watchers.length,1);
  assert.equal(watchers[0].closed,true);
});

test('explicit user-service Wayland type cannot skip kernel-bound native seat attestation',async()=>{
  const valid=pinnedWaylandFixture({explicitType:true,explicitDisplay:'wayland-0'});
  const snapshot=await valid.provider.getOwnerSessionSnapshot();
  assert.equal(snapshot.sessionType,'wayland');
  assert.match(snapshot.waylandSeatBinding,/^[a-f0-9]{64}$/);
  assert.ok(valid.calls.some(x=>x.file===LOGINCTL&&x.args[0]==='show-user'));
  assert.ok(valid.calls.some(x=>x.file===SYSTEMCTL
    &&x.args.includes('org.gnome.Shell@ubuntu.service')));
  for(const [label,c] of [
    ['manager redirects to nested compositor',{explicitType:true,
      manager:'XDG_SESSION_TYPE=wayland\nWAYLAND_DISPLAY=wayland-1\n'}],
    ['shell listener FD belongs to another process',{explicitType:true,
      fdLink:'socket:[1051999]'}],
    ['attested session does not match logind display',{explicitType:true,
      nativeDisplay:'9'}],
    ['explicit display mismatches attested compositor',{explicitType:true,
      explicitDisplay:'wayland-1'}]
  ]){
    const fixture=pinnedWaylandFixture(c);
    await assert.rejects(fixture.provider.getOwnerSessionSnapshot(),label);
  }
});

test('direct Wayland session cannot bypass kernel compositor binding by supplying XDG_SESSION_ID',async()=>{
  const approved=pinnedWaylandFixture({directSession:true,explicitDisplay:'wayland-0'});
  const s=await approved.provider.getOwnerSessionSnapshot();
  assert.equal(s.osSessionId,'linux-logind-4');
  assert.match(s.waylandSeatBinding,/^[a-f0-9]{64}$/);
  assert.ok(approved.calls.some(x=>x.file===PYTHON),'SO_PEERCRED must run in direct-session path');
  for(const [label,c] of [
    ['explicit nested compositor',{directSession:true,explicitDisplay:'wayland-7'}],
    ['same-UID but malicious nested socket',{directSession:true,peerPid:5555}],
    ['user-renamed compositor binary',{directSession:true,executable:'/usr/bin/python3.14'}],
    ['logind direct seat no longer selected',{directSession:true,nativeDisplay:'9'}]
  ]){
    const fixture=pinnedWaylandFixture(c);
    await assert.rejects(fixture.provider.getOwnerSessionSnapshot(),label);
    assert.equal(fixture.calls.some(x=>x.file===ZENITY),false);
  }
});

test('Wayland fallback denies spoofed manager, alternate compositor, wrong session and rotating socket',async t=>{
  const cases=[
    ['manager type mismatch',{manager:'XDG_SESSION_TYPE=x11\nWAYLAND_DISPLAY=wayland-0\n'}],
    ['missing manager socket',{manager:'XDG_SESSION_TYPE=wayland\n'}],
    ['manager path injection',{manager:'XDG_SESSION_TYPE=wayland\nWAYLAND_DISPLAY=../../other\n'}],
    ['manager keys duplicated',{manager:'XDG_SESSION_TYPE=wayland\nXDG_SESSION_TYPE=wayland\nWAYLAND_DISPLAY=wayland-0\n'}],
    ['manager failed',{managerFailed:true}],
    ['foreign socket UID',{socketUid:1001}],
    ['not a socket',{socketType:false}],
    ['runtime group writable',{runtimeMode:0o40770}],
    ['runtime foreign UID',{runtimeUid:1001}],
    ['runtime symlink',{runtimeSymlink:true}],
    ['runtime realpath mismatch',{runtimeRealpath:'/tmp/user'}],
    ['untrusted systemctl',{untrustedSystemctl:true}],
    ['logind foreign user',{logindOverride:{User:'1001'}}],
    ['logind remote',{logindOverride:{Remote:'yes'}}],
    ['logind wrong type',{logindOverride:{Type:'x11'}}],
    ['logind display session mismatch',{nativeDisplay:'9'}],
    ['not a GDM owner seat',{sessionService:'ssh'}],
    ['GNOME target inactive',{targetState:'inactive'}],
    ['GNOME shell inactive',{shellState:'inactive'}],
    ['spoofed shell pid',{shellPid:'3908'}],
    ['shell wrong cgroup',{shellGroup:'/user.slice/user-1000.slice/untrusted.service'}],
    ['wrong shell process name',{shellComm:'nested-shell'}],
    ['mutated comm but foreign executable',{executable:'/usr/bin/python3.14'}],
    ['binary not root-owned',{binUid:1000}],
    ['binary group writable',{binMode:0o100775}],
    ['user replacement unit',{fragmentPath:'/home/owner/.config/systemd/user/org.gnome.Shell@ubuntu.service'}],
    ['service user drop-in',{dropins:'/home/owner/.config/systemd/user/org.gnome.Shell@ubuntu.service.d/custom.conf'}],
    ['unit not root-owned',{unitUid:1000}],
    ['foreign shell process UID',{procUid:1001}],
    ['wrong proc cgroup',{procGroup:'/user.slice/user-1000.slice/untrusted.service'}],
    ['manager redirected to headless compositor',{manager:'XDG_SESSION_TYPE=wayland\nWAYLAND_DISPLAY=wayland-1\n'}],
    ['missing kernel listener',{listener:''}],
    ['duplicate kernel listener',{listener:'0000000000000000: 00000002 00000000 00010000 0001 01 1051878 /run/user/1000/wayland-0\n0000000000000001: 00000002 00000000 00010000 0001 01 1051888 /run/user/1000/wayland-0\n'}],
    ['listener fd owned by another process',{fdLink:'socket:[1051999]'}],
    ['renamed nested compositor owns pathname endpoint',{peerPid:5555}],
    ['connected endpoint belongs to foreign UID',{peerUid:1001}],
    ['explicit display mismatch',{explicitDisplay:'wayland-9'}]
  ];
  for(const [label,c] of cases){
    await t.test(label,async()=>{
      const {provider,calls}=pinnedWaylandFixture(c);
      await assert.rejects(provider.getOwnerSessionSnapshot());
      assert.equal(calls.filter(x=>x.file===ZENITY).length,0);
    });
  }
  for(const [label,c] of [
    ['kernel socket replaced while dialog open',{rotateSocket:true}],
    ['GNOME process lifetime changed during dialog',{rotateStart:true}],
    ['runtime directory signals socket rename',{signalSocketChange:true}]
  ]){
    await t.test(label,async()=>{
      const {provider,watchers}=pinnedWaylandFixture(c);
      const before=await provider.getOwnerSessionSnapshot();
      const accepted=await provider.requestConsent({
        title:'QA',message:'Mock dialog, no actual grant',
        expectedOwnerSidHash:before.ownerSidHash,
        expectedOsSessionId:before.osSessionId
      });
      assert.equal(accepted,false);
      assert.equal(watchers.every(x=>x.closed),true);
    });
  }
});

test('Linux systemd logind auto fallback cannot select a foreign, remote or spoofed seat',async t=>{
  const invalid=[
    ['wrong-owner',{User:'1001'}],
    ['remote',{Remote:'yes'}],
    ['inactive',{Active:'no'}],
    ['greeter',{Class:'greeter'}],
    ['non-graphical',{Type:'tty'}],
    ['invalid-session-id',{Id:'evil'}],
    ['wrong-display',{Display:':7'}]
  ];
  for(const [label,overrides] of invalid){
    await t.test(label,async()=>{
      const environment=env();delete environment.XDG_SESSION_ID;
      const provider=createLinuxNativeOwnerSessionProvider(providerOptions({
        envValue:environment,
        execFileImpl:(file,args,options,callback)=>callback(null,logind(overrides),'')
      }));
      await assert.rejects(provider.getOwnerSessionSnapshot());
    });
  }
  for(const [label,mutate] of [
    ['missing-user-bus',e=>delete e.DBUS_SESSION_BUS_ADDRESS],
    ['foreign-user-bus',e=>e.DBUS_SESSION_BUS_ADDRESS='unix:path=/run/user/1001/bus'],
    ['wrong-runtime-directory',e=>e.XDG_RUNTIME_DIR='/run/user/1001'],    ['spoofed-session-id',e=>e.XDG_SESSION_ID='not-numeric']
  ]){
    await t.test(label,async()=>{
      const environment=env();delete environment.XDG_SESSION_ID;mutate(environment);
      let executed=0;
      const provider=createLinuxNativeOwnerSessionProvider(providerOptions({
        envValue:environment,
        execFileImpl:(file,args,options,callback)=>{executed++;callback(null,logind(),'');}
      }));
      await assert.rejects(provider.getOwnerSessionSnapshot());
      assert.equal(executed,0,'must deny before calling loginctl');
    });
  }
  await t.test('foreign cgroup user service cannot resolve another owner session',async()=>{
    const environment=env();delete environment.XDG_SESSION_ID;
    const provider=createLinuxNativeOwnerSessionProvider(providerOptions({
      envValue:environment,
      readFileImpl:()=>'/user.slice/user-1000.slice/session-4.scope'
    }));
    await assert.rejects(provider.getOwnerSessionSnapshot(),
      e=>e?.code==='NATIVE_OWNER_LOGIND_SESSION_REQUIRED');
  });
});

test('Linux provider rejects inactive, remote, foreign-user and mismatched-display sessions',async t=>{
  const cases=[
    ['inactive',{Active:'no'}],
    ['remote',{Remote:'yes'}],
    ['foreign user',{User:'1001'}],
    ['wrong display',{Display:':1'}],
    ['greeter session',{Class:'greeter'}],
    ['wrong session state',{State:'closing'}]
  ];
  for(const [name,overrides] of cases){
    await t.test(name,async()=>{
      const provider=createLinuxNativeOwnerSessionProvider(providerOptions({
        execFileImpl:(file,args,options,callback)=>callback(null,logind(overrides),'')
      }));
      await assert.rejects(provider.getOwnerSessionSnapshot());
    });
  }
});

test('Linux provider fails closed when the current process is outside its owner user slice or loginctl is untrusted',async()=>{
  const wrongCgroup=createLinuxNativeOwnerSessionProvider(providerOptions({
    readFileImpl:()=>'/system.slice/commander.service'
  }));
  await assert.rejects(wrongCgroup.getOwnerSessionSnapshot(),/NATIVE_OWNER_PROCESS_USER_SCOPE_MISMATCH/);
  const untrusted=createLinuxNativeOwnerSessionProvider(providerOptions({
    verifyExecutable:file=>{
      if(file===LOGINCTL)throw Object.assign(new Error('untrusted'),{code:'NATIVE_OWNER_EXECUTABLE_UNTRUSTED'});
    }
  }));
  await assert.rejects(untrusted.getOwnerSessionSnapshot(),
    error=>error?.code==='NATIVE_OWNER_EXECUTABLE_UNTRUSTED');
});

test('owner binding requires explicit Zenity approval and never displays the OAuth bearer digest',async()=>{
  const calls=[];
  const provider=createLinuxNativeOwnerSessionProvider(providerOptions({
    execFileImpl:(file,args,options,callback)=>{
      calls.push({file,args,options});
      if(file===LOGINCTL)return callback(null,logind(),'');
      callback(null,'','');
    }
  }));
  const ownerSidHash=await provider.resolveOwnerSidHash();
  const snapshot=await provider.getOwnerSessionSnapshot();
  const approved=await provider.authorizeBinding({
    sessionHandle:'chat-1',tokenSha256:'9'.repeat(64),route:route(),
    osSessionId:snapshot.osSessionId,ownerSidHash,bindingId:BINDING
  });
  assert.equal(approved,true);
  const beforeMismatch=calls.length;
  assert.equal(await provider.authorizeBinding({
    sessionHandle:'different-chat',tokenSha256:'9'.repeat(64),route:route(),
    osSessionId:snapshot.osSessionId,ownerSidHash,bindingId:BINDING
  }),false);
  assert.equal(calls.length,beforeMismatch);
  const dialog=calls.find(x=>x.file===ZENITY);
  assert.ok(dialog);
  assert.ok(dialog.args.includes('--default-cancel'));
  assert.ok(dialog.args.includes('--no-markup'));
  const text=dialog.args.at(dialog.args.indexOf('--text')+1);
  assert.match(text,/chat-1/);
  assert.doesNotMatch(text,/9{64}/);
  assert.equal(dialog.options.env.PATH,'/usr/bin:/bin');
});

test('KDE KDialog fallback requires an explicitly typed one-time code and retains native session checks',async()=>{
  const calls=[], KDIALOG='/usr/bin/kdialog';
  let challenge='';
  const provider=createLinuxNativeOwnerSessionProvider(providerOptions({
    verifyExecutable:file=>{
      if(file===ZENITY)throw Object.assign(new Error('missing'),{code:'NATIVE_OWNER_EXECUTABLE_UNAVAILABLE'});
      assert.ok([LOGINCTL,KDIALOG].includes(file));
    },
    execFileImpl:(file,args,options,callback)=>{
      calls.push({file,args,options});
      if(file===LOGINCTL)return callback(null,logind(),'');
      assert.equal(file,KDIALOG);
      assert.ok(args.includes('--inputbox'));
      assert.equal(args.at(-1),'','approval input must initially be blank');
      const display=args.at(-2);
      const match=/Type this one-time code to approve:\n(\d{8})$/.exec(display);
      assert.ok(match,'fresh confirmation code must be shown');
      challenge=match[1];
      callback(null,challenge+'\n','');
    }
  }));
  const before=await provider.getOwnerSessionSnapshot();
  const accepted=await provider.requestConsent({
    title:'Owner approval QA',message:'Consent for exact local UI QA; no access grant.',
    expectedOwnerSidHash:before.ownerSidHash,expectedOsSessionId:before.osSessionId
  });
  assert.equal(accepted,true);
  assert.match(challenge,/^\d{8}$/);
  assert.equal(calls.filter(x=>x.file===KDIALOG).length,1);
  assert.equal(calls.filter(x=>x.file===LOGINCTL).length,3);
  assert.equal(calls.find(x=>x.file===KDIALOG).options.env.PATH,'/usr/bin:/bin');
});

test('KDialog fallback never authorizes empty/wrong/cancelled input or an untrusted Zenity executable',async t=>{
  for(const [caseName,dialogResult] of [
    ['blank',{code:0,stdout:'\n'}],['incorrect',{code:0,stdout:'00000000\n'}],
    ['cancelled',{code:1,stdout:''}],['timed out',{code:null,stdout:''}]
  ]){
    await t.test(caseName,async()=>{
      let calls=0;
      const provider=createLinuxNativeOwnerSessionProvider(providerOptions({
        verifyExecutable:file=>{
          if(file===ZENITY)throw Object.assign(new Error('missing'),{code:'NATIVE_OWNER_EXECUTABLE_UNAVAILABLE'});
          assert.ok([LOGINCTL,'/usr/bin/kdialog'].includes(file));
        },
        execFileImpl:(file,args,options,callback)=>{
          if(file===LOGINCTL)return callback(null,logind(),'');
          calls++;
          const error=dialogResult.code===0?null:Object.assign(new Error('not approved'),{code:dialogResult.code});
          callback(error,dialogResult.stdout,'');
        }
      }));
      const before=await provider.getOwnerSessionSnapshot();
      const ok=await provider.requestConsent({title:'QA',message:'Exact QA only',
        expectedOwnerSidHash:before.ownerSidHash,expectedOsSessionId:before.osSessionId});
      assert.equal(ok,false);assert.equal(calls,1);
    });
  }
  await t.test('owner desktop seat changes after valid KDialog input',async()=>{
    let loginCalls=0;
    const provider=createLinuxNativeOwnerSessionProvider(providerOptions({
      verifyExecutable:file=>{
        if(file===ZENITY)throw Object.assign(new Error('missing'),{code:'NATIVE_OWNER_EXECUTABLE_UNAVAILABLE'});
      },
      execFileImpl:(file,args,options,callback)=>{
        if(file===LOGINCTL){
          loginCalls++;
          return callback(null,logind(loginCalls>=3?{Leader:'3520'}:{}),'');
        }
        const match=/Type this one-time code to approve:\n(\d{8})$/.exec(args.at(-2));
        assert.ok(match);
        callback(null,match[1]+'\n','');
      }
    }));
    const snap=await provider.getOwnerSessionSnapshot();
    assert.equal(await provider.requestConsent({title:'QA',message:'No owner grant',
      expectedOwnerSidHash:snap.ownerSidHash,expectedOsSessionId:snap.osSessionId}),false);
  });
  await t.test('untrusted Zenity cannot fall back to KDialog',async()=>{
    let dialogCalls=0;
    const provider=createLinuxNativeOwnerSessionProvider(providerOptions({
      verifyExecutable:file=>{
        if(file===ZENITY)throw Object.assign(new Error('untrusted'),{code:'NATIVE_OWNER_EXECUTABLE_UNTRUSTED'});
      },
      execFileImpl:(file,args,options,callback)=>{
        if(file!==LOGINCTL)dialogCalls++;
        callback(null,logind(),'');
      }
    }));
    const snap=await provider.getOwnerSessionSnapshot();
    assert.equal(await provider.requestConsent({title:'QA',message:'No owner grant',
      expectedOwnerSidHash:snap.ownerSidHash,expectedOsSessionId:snap.osSessionId}),false);
    assert.equal(dialogCalls,0);
  });
});

test('denial, display loss and session rotation never authorize owner binding',async t=>{
  await t.test('explicit deny',async()=>{
    const provider=createLinuxNativeOwnerSessionProvider(providerOptions({
      execFileImpl:(file,args,options,callback)=>{
        if(file===LOGINCTL)return callback(null,logind(),'');
        callback(Object.assign(new Error('denied'),{code:1}),'','');
      }
    }));
    const snapshot=await provider.getOwnerSessionSnapshot();
    assert.equal(await provider.authorizeBinding({
      sessionHandle:'chat-1',tokenSha256:'9'.repeat(64),route:route(),
      osSessionId:snapshot.osSessionId,ownerSidHash:snapshot.ownerSidHash,bindingId:BINDING
    }),false);
  });
  await t.test('seat changes while prompt is open',async()=>{
    let loginCalls=0;
    const provider=createLinuxNativeOwnerSessionProvider(providerOptions({
      execFileImpl:(file,args,options,callback)=>{
        if(file===LOGINCTL){
          loginCalls++;
          return callback(null,logind(loginCalls>=3?{Leader:'3520'}:{}),'');
        }
        callback(null,'','');
      }
    }));
    const snapshot=await provider.getOwnerSessionSnapshot();
    assert.equal(await provider.requestConsent({
      title:'Test owner approval',message:'Approve exact test action?',
      expectedOwnerSidHash:snapshot.ownerSidHash,
      expectedOsSessionId:snapshot.osSessionId
    }),false);
  });
});

test('native administration authorizer binds grant approval to the live owner epoch and exact worker tuple',async t=>{
  let owner=ownerContext();
  let prompt=null;
  const provider={
    getOwnerSessionSnapshot:async()=>({
      ownerSidHash:owner.ownerSidHash,osSessionId:'linux-logind-4',
      seatId:'seat0',displayId:':0',sessionType:'x11',leaderPid:3519
    }),
    requestConsent:async request=>{prompt=request;return true;}
  };
  const bindings={resolveNativeOwnerContext:async()=>owner};
  const authorize=createNativeOwnerAdministrationAuthorizer({
    ownerSessionProvider:provider,nativeSessionBindings:bindings
  });
  const context=workerContext();
  assert.equal(await authorize(adminRequest(context)),true);
  assert.match(prompt.message,/Signed Worker: cw_c{12}/);
  assert.match(prompt.message,/Action: ACTIVE \/ worker-enrollment-grant/);
  assert.match(prompt.message,/does not grant OS administrator privileges/);
  await t.test('rejects a different owner epoch',async()=>{
    owner=ownerContext({bindingId:'2'.repeat(64)});
    assert.equal(await authorize(adminRequest(context)),false);
  });
  await t.test('rejects a grant that outlives the owner binding',async()=>{
    owner=ownerContext({expiresAtMs:Date.now()+1000});
    assert.equal(await authorize(adminRequest(context,{
      expiresAtMs:Date.now()+5000
    })),false);
  });
  await t.test('rejects actor/principal mismatch',async()=>{
    owner=ownerContext();
    assert.equal(await authorize(adminRequest(context,{actor:'other-owner'})),false);
  });
});

test('native approval display accepts only literal identity fields and a single-line reason',async t=>{
  const owner=ownerContext();
  let prompts=0,coercions=0;
  const authorize=createNativeOwnerAdministrationAuthorizer({
    ownerSessionProvider:{
      getOwnerSessionSnapshot:async()=>({
        ownerSidHash:owner.ownerSidHash,osSessionId:'linux-logind-4',
        seatId:'seat0',displayId:':0',sessionType:'x11',leaderPid:3519
      }),
      requestConsent:async()=>{prompts++;return true;}
    },
    nativeSessionBindings:{resolveNativeOwnerContext:async()=>owner}
  });
  const malicious=[
    ['line breaks',adminRequest(workerContext(),{reason:'valid reason\nAction: REVOKED'})],
    ['bidi override',adminRequest(workerContext(),{reason:'valid reason\u202e'} )],
    ['invisible control',adminRequest(workerContext(),{reason:'valid reason\u200b'})],
    ['non-string worker id',adminRequest(workerContext({workerId:{toString(){coercions++;return 'cw_'+'c'.repeat(64);}}}))],
    ['non-string key hash',adminRequest(workerContext({keyId:new String('d'.repeat(64))}))],
    ['kind getter',Object.defineProperty(adminRequest(),'kind',{enumerable:true,get(){coercions++;return 'worker-enrollment-grant';}})]
  ];
  for(const [name,request] of malicious)await t.test(name,async()=>{
    assert.equal(await authorize(request),false);
  });
  assert.equal(prompts,0);
  assert.equal(coercions,0);
  assert.equal(await authorize(adminRequest(workerContext(),{reason:'تأیید مالک برای این Worker'})),true);
  assert.equal(prompts,1);
});

test('owner administration rejects an approval returned after the requested grant or owner binding expires',async t=>{
  for(const [label,grantExpiry,ownerExpiry,after] of [
    ['grant expires',2000,3000,2000],['owner expires',3000,3000,3000],
    ['clock regresses',2000,3000,999]
  ]) await t.test(label,async()=>{
    let time=1000;
    const owner=ownerContext({expiresAtMs:ownerExpiry});
    const snapshot={
      ownerSidHash:owner.ownerSidHash,osSessionId:'linux-logind-4',
      seatId:'seat0',displayId:':0',sessionType:'x11',leaderPid:3519
    };
    const authorize=createNativeOwnerAdministrationAuthorizer({
      now:()=>time,
      ownerSessionProvider:{
        getOwnerSessionSnapshot:async()=>snapshot,
        requestConsent:async()=>{time=after;return true;}
      },
      nativeSessionBindings:{resolveNativeOwnerContext:async()=>owner}
    });
    assert.equal(await authorize(adminRequest(workerContext(),{expiresAtMs:grantExpiry})),false);
  });
});

test('Linux V1-01 bootstrap composes native session binding and async owner-admin grant approval',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'v101-linux-owner-stack-'));
  let prompts=0;
  const stack=createLinuxV101OwnerSecurityStack({
    directory:path.join(root,'grants'),
    attestPlatformSession:async proof=>{
      assert.equal(proof,'trusted-mtls-proof');
      return {
        source:'native-platform-session',sessionHandle:'chat-1',
        tokenSha256:'9'.repeat(64)
      };
    },
    resolveOwnerRoute:async session=>{
      assert.equal(session,'chat-1');
      return route();
    },
    ownerSessionOptions:providerOptions({
      execFileImpl:(file,args,options,callback)=>{
        if(file===LOGINCTL)return callback(null,logind(),'');
        if(file===ZENITY){prompts++;return callback(null,'','');}
        callback(new Error('unexpected command'),'','');
      }
    })
  });
  try{
    const binding=await stack.nativeSessionBindings.bindTrusted('trusted-mtls-proof');
    assert.equal(binding.sessionHandle,'chat-1');
    assert.equal(binding.ownerSidHash,await stack.ownerSession.resolveOwnerSidHash());
    assert.equal(prompts,1);
    const context=workerContext({
      bindingId:binding.bindingId,ownerSidHash:binding.ownerSidHash
    });
    const grant=await stack.grantRegistry.changeWorkerGrant({
      workerContext:context,status:'ACTIVE',expectedRevision:0,
      actor:'owner-1',reason:'owner approved this worker',
      expiresAtMs:binding.expiresAtMs-1000
    });
    assert.equal(grant.status,'ACTIVE');
    assert.equal(grant.bindingId,binding.bindingId);
    assert.equal(stack.grantRegistry.readWorkerGrant(context).revision,1);
    assert.equal(prompts,2);
  }finally{
    stack.close();
    fs.rmSync(root,{recursive:true,force:true});
  }
});

test('native owner consent approves one explicit policy with exact tools and targets, rejects broad mismatches',async()=>{
 let owner=ownerContext();
 const prompts=[];
 let approved=true;
 const provider={
  getOwnerSessionSnapshot:async()=>({
   ownerSidHash:owner.ownerSidHash,osSessionId:'linux-logind-4',
   seatId:'seat0',displayId:':0',sessionType:'x11',leaderPid:3519
  }),
  requestConsent:async request=>{prompts.push(request);return approved;}
 };
 const authorize=createNativeOwnerAdministrationAuthorizer({
  ownerSessionProvider:provider,
  nativeSessionBindings:{resolveNativeOwnerContext:async()=>owner}
 });
 const scopes=[
  {tool:'system_status',target:{kind:'host-shell',id:'core-direct'}},
  {tool:'run_shell',target:{kind:'host-shell',id:'core-direct'}}
 ];
 const req=()=>({
  kind:'worker-policy-grant',action:'ENABLED',status:'ENABLED',
  actor:'owner-1',workerContext:workerContext(),scopes,
  reason:'Owner explicitly approves scoped tools',expiresAtMs:Date.now()+20000
 });
 assert.equal(await authorize(req()),true);
 assert.equal(prompts.length,1);
 assert.match(prompts[0].message,/Exact allowed operations: 2/);
 assert.match(prompts[0].message,/Scope fingerprint: [a-f0-9]{16}/);
 assert.doesNotMatch(prompts[0].message,/host-shell\/core-direct: system_status, run_shell/);
 assert.match(prompts[0].message,/does not grant OS administrator privileges/);
 approved=false;
 assert.equal(await authorize(req()),false);
 owner=ownerContext({bindingId:'9'.repeat(64)});
 assert.equal(await authorize(req()),false);
 owner=ownerContext();
 assert.equal(await authorize({...req(),scopes:[...scopes,scopes[0]]}),false);
 assert.equal(await authorize({...req(),scopes:[{
  tool:'worker.register',target:{kind:'host-shell',id:'core-direct'}
 }]}),false);
 assert.equal(await authorize({...req(),expiresAtMs:owner.expiresAtMs+1}),false);
});

test('single native consent dialog keeps a broad 125-tool profile readable and bounded',async()=>{
 const owner=ownerContext();
 let shown='';
 const authorize=createNativeOwnerAdministrationAuthorizer({
  ownerSessionProvider:{
   getOwnerSessionSnapshot:async()=>({
    ownerSidHash:owner.ownerSidHash,osSessionId:'linux-logind-4',
    seatId:'seat0',displayId:':0',sessionType:'x11',leaderPid:3519
   }),
   requestConsent:async request=>{shown=request.message;return true;}
  },
  nativeSessionBindings:{resolveNativeOwnerContext:async()=>owner}
 });
 const scopes=Array.from({length:125},(_,i)=>({
  tool:'commander_tool_'+String(i).padStart(3,'0'),
  target:{kind:'host-shell',id:'core-direct'}
 }));
 assert.equal(await authorize({
  kind:'worker-policy-grant',action:'ENABLED',status:'ENABLED',
  actor:'owner-1',workerContext:workerContext(),
  scopes,reason:'Owner approves named tool capability profile',
  expiresAtMs:Date.now()+10000
 }),true);
 assert.ok(shown.length<550,shown.length);
 assert.match(shown,/Exact allowed operations: 125/);
 assert.doesNotMatch(shown,/commander_tool_124/);
});

test('native grant dialog remains compact for 125 owner-approved scopes while retaining exact authorization',()=>{
 const context=ownerContext();
 const scopes=Array.from({length:125},(_,i)=>({tool:`operation_${i}`,target:{kind:'workflow-root',id:'owner-configured-workflow-roots'}}));
 const request={kind:'worker-policy-grant',status:'ENABLED',scopes,route:null,tool:null,workerContext:workerContext(),expiresAtMs:Date.now()+300000};
 const text=compactNativeOwnerGrantPrompt(request,context,{seatId:'seat0'});
 assert.ok(text.length<550,'native approval must fit a compact screen');
 assert.match(text,/Exact allowed operations: 125/);
 assert.match(text,/Scope fingerprint: [a-f0-9]{16}/);
 assert.doesNotMatch(text,/operation_124/);
 assert.doesNotMatch(text,/a{64}|b{64}|c{64}/);
 assert.match(text,/Deny if you did not request/);
});

test('Zenity approval uses bounded dialog layout and explicit default denial',async()=>{
 const calls=[];
 const p=createLinuxNativeOwnerSessionProvider(providerOptions({execFileImpl:(file,args,options,callback)=>{
   calls.push({file,args});callback(null,file===LOGINCTL?logind():'','');
 }}));
 const snapshot=await p.getOwnerSessionSnapshot();
 assert.equal(await p.requestConsent({title:'Scoped grant',message:'Approve this bounded operation?',expectedOwnerSidHash:snapshot.ownerSidHash,expectedOsSessionId:snapshot.osSessionId}),true);
 const dialog=calls.find(x=>x.file===ZENITY);
 assert.ok(dialog.args.includes('--width=480'));
 assert.ok(dialog.args.includes('--height=300'));
 assert.ok(dialog.args.includes('--default-cancel'));
 assert.ok(!dialog.args.includes('--no-wrap'));
});

test('owner pair binding and revocation fit a bounded native dialog even with long IDs',async()=>{
  const seen=[];
  const provider=createLinuxNativeOwnerSessionProvider(providerOptions({
    execFileImpl:(file,args,options,callback)=>{
      if(file===LOGINCTL)return callback(null,logind(),'');
      seen.push(args.at(args.indexOf('--text')+1));
      callback(null,'','');
    }
  }));
  const snap=await provider.getOwnerSessionSnapshot();
  const scope='pair-'+'1'.repeat(32);
  const r={...route(),hostId:'h'.repeat(105),profileId:'p'.repeat(80),
    principalId:'o'.repeat(105),conversationId:scope};
  const binding='b'.repeat(64);
  assert.equal(await provider.authorizeBinding({
    sessionHandle:scope,tokenSha256:'9'.repeat(64),route:r,
    osSessionId:snap.osSessionId,ownerSidHash:snap.ownerSidHash,bindingId:binding
  }),true);
  assert.equal(await provider.authorizeRevocation({
    sessionHandle:scope,route:r,osSessionId:snap.osSessionId,
    ownerSidHash:snap.ownerSidHash,bindingId:binding,adminProof:'authenticated-owner'
  }),true);
  assert.equal(seen.length,2);
  for(const message of seen){
    assert.ok(message.length<600,`oversized owner message: ${message.length}`);
    assert.ok(message.split('\n').length<=11);
    assert.doesNotMatch(message,/h{105}|o{105}|p{80}|b{64}|9{64}/);
    assert.match(message,/Device: h{25}… #[a-f0-9]{8}/);
    assert.match(message,/Binding: b{12}/);
  }
  assert.match(seen[0],/Individual chats are not independently verified/);
  assert.match(seen[1],/Revocation is immediate/);
});
