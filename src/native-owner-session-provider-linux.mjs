import {createHash,randomInt} from 'node:crypto';
import {isProxy} from 'node:util/types';
import {execFile as execFileDefault,spawn as spawnDefault} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {assertTrustedLinuxMappedRootExecutable} from './native-linux-host-owner-identity.mjs';
import {normalizeV2Route} from './v2-routing-contract.mjs';
import {compactNativeOwnerBindingMessage} from './native-owner-consent-summary.mjs';
import {readLinuxHostOwnerSidHash} from './native-linux-host-owner-identity.mjs';

const LOGINCTL='/usr/bin/loginctl';
const SYSTEMCTL='/usr/bin/systemctl';
const PYTHON='/usr/bin/python3';
// Fixed, literal read-only Linux SO_PEERCRED probe. No shell, user code,
// Wayland messages, authorization, daemon or filesystem write.
const PEERCRED_PROBE=String.raw`import socket,struct,sys
s=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM)
s.settimeout(1.0)
try:
 s.connect(sys.argv[1])
 p,u,_=struct.unpack("3i",s.getsockopt(socket.SOL_SOCKET,socket.SO_PEERCRED,12))
 print(str(p)+" "+str(u))
finally:
 s.close()
`;
const ZENITY='/usr/bin/zenity';
const KDIALOG='/usr/bin/kdialog';
const SESSION_ID=/^[0-9]{1,12}$/;
const HASH=/^[a-f0-9]{64}$/;
const BINDING=/^[a-f0-9]{32,64}$/;
const SAFE_ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const PROPERTIES=Object.freeze([
  'Id','User','Seat','Active','Remote','Type','Class','Display','Leader','State'
]);
const fail=code=>{throw Object.assign(new Error(code),{code});};
const clean=(value,max=256)=>typeof value==='string'&&value.length>0
  &&value.length<=max&&!/[\u0000-\u001f\u007f]/.test(value);
const cleanMultiline=(value,max=5000)=>typeof value==='string'&&value.length>0
  &&value.length<=max&&!/[\u0000-\u0009\u000b-\u001f\u007f]/.test(value);

function exactRecord(value,fields,code){
  if(!value||typeof value!=='object'||Array.isArray(value)||isProxy(value)
    ||![Object.prototype,null].includes(Object.getPrototypeOf(value)))
    fail(code);
  const keys=Reflect.ownKeys(value);
  if(keys.length!==fields.length||keys.some(k=>typeof k!=='string'||!fields.includes(k)))
    fail(code);
  const out=Object.create(null);
  for(const key of fields){
    const d=Object.getOwnPropertyDescriptor(value,key);
    if(!d||!Object.hasOwn(d,'value')||d.enumerable!==true)fail(code);
    out[key]=d.value;
  }
  return out;
}

function assertTrustedExecutable(file){
  let st;
  try{st=fs.lstatSync(file);}catch{fail('NATIVE_OWNER_EXECUTABLE_UNAVAILABLE');}
  if(!st.isFile()||st.isSymbolicLink()||st.uid!==0
    ||(st.mode&0o022)!==0||(st.mode&0o111)===0)
    fail('NATIVE_OWNER_EXECUTABLE_UNTRUSTED');
}

function assertTrustedNamespaceSystemExecutable(file){
  try{assertTrustedLinuxMappedRootExecutable(file);}
  catch(error){
    if(error?.code==='RC012_STABLE_OWNER_EXECUTABLE_UNAVAILABLE')
      fail('NATIVE_OWNER_EXECUTABLE_UNAVAILABLE');
    fail('NATIVE_OWNER_EXECUTABLE_UNTRUSTED');
  }
}

function parseLogindProperties(stdout){
  if(typeof stdout!=='string'||stdout.length>8192)fail('NATIVE_OWNER_LOGIND_RESPONSE_INVALID');
  const values=Object.create(null);
  for(const line of stdout.trim().split(/\r?\n/)){
    const index=line.indexOf('=');
    if(index<1)fail('NATIVE_OWNER_LOGIND_RESPONSE_INVALID');
    const key=line.slice(0,index),value=line.slice(index+1);
    if(!PROPERTIES.includes(key)||Object.hasOwn(values,key))
      fail('NATIVE_OWNER_LOGIND_RESPONSE_INVALID');
    values[key]=value;
  }
  if(Object.keys(values).length!==PROPERTIES.length
    ||PROPERTIES.some(key=>!Object.hasOwn(values,key)))
    fail('NATIVE_OWNER_LOGIND_RESPONSE_INCOMPLETE');
  return values;
}

function execute(executeFile,file,args,options){
  return new Promise(resolve=>{
    try{
      executeFile(file,args,options,(error,stdout,stderr)=>{
        const code=!error?0:Number.isInteger(error?.code)?error.code:null;
        resolve({
          code,stdout:typeof stdout==='string'?stdout:'',
          stderr:typeof stderr==='string'?stderr:'',error
        });
      });
    }catch(error){
      resolve({code:null,stdout:'',stderr:'',error});
    }
  });
}

// Stream native GTK/KDE diagnostics instead of letting execFile's 4 KiB
// maxBuffer kill a real owner-consent dialog before the owner can respond.
// Only a genuine, zero-exit native dialog can report success. No token,
// secret, or diagnostic output is persisted or rendered.
export function execNativeOwnerDialogStreamed(file,args,options,callback){
  let stdout='',overflow=false,childError=null;
  const child=spawnDefault(file,args,{
    env:options.env,timeout:options.timeout,windowsHide:options.windowsHide,
    stdio:['ignore','pipe','pipe']
  });
  child.stdout.setEncoding('utf8');
  child.stdout.on('data',chunk=>{
    if(stdout.length+chunk.length>256){
      overflow=true;
      child.kill('SIGTERM');
    }else stdout+=chunk;
  });
  child.stderr.on('data',()=>{}); // Drain GTK warnings; never buffer them.
  child.once('error',error=>{childError=error;});
  child.once('close',(code,signal)=>{
    let error=childError;
    if(!error&&overflow)
      error=Object.assign(new Error('NATIVE_DIALOG_STDOUT_LIMIT'),
        {code:'NATIVE_DIALOG_STDOUT_LIMIT'});
    if(!error&&(code!==0||signal!==null))
      error=Object.assign(new Error('NATIVE_DIALOG_NO_APPROVAL'),
        {code:Number.isInteger(code)?code:null,signal:signal??null});
    callback(error,stdout,'');
  });
  return child;
}

function dialogEnvironment(env){
  const out={PATH:'/usr/bin:/bin',LANG:clean(env.LANG,128)?env.LANG:'C.UTF-8'};
  for(const key of [
    'HOME','USER','LOGNAME','DISPLAY','XAUTHORITY','DBUS_SESSION_BUS_ADDRESS',
    'XDG_RUNTIME_DIR','XDG_SESSION_ID','XDG_SESSION_TYPE','XDG_CURRENT_DESKTOP',
    'WAYLAND_DISPLAY','LC_ALL'
  ])if(clean(env[key],2048))out[key]=env[key];
  return out;
}

function sameSnapshot(a,b){
  return a.ownerSidHash===b.ownerSidHash&&a.osSessionId===b.osSessionId
    &&a.seatId===b.seatId&&a.displayId===b.displayId
    &&a.sessionType===b.sessionType&&a.leaderPid===b.leaderPid
    &&(a.waylandSeatBinding??null)===(b.waylandSeatBinding??null);
}

/**
 * Linux owner/session provider for V1-01.
 *
 * OS identity is derived from the current process UID and user-namespace
 * identity, never from OAuth, a profile label, MCP arguments or Tailscale.
 * The interactive seat is independently checked through logind before a
 * visible, default-deny Zenity approval. No privilege elevation is attempted.
 */
export function createLinuxNativeOwnerSessionProvider({
  platform=process.platform,execFileImpl=execFileDefault,env=process.env,
  getuid=process.getuid,readFileImpl=fs.readFileSync,
  readlinkImpl=fs.readlinkSync,lstatImpl=fs.lstatSync,
  realpathImpl=fs.realpathSync.native,readdirImpl=fs.readdirSync,
  watchImpl=fs.watch,verifyExecutable=assertTrustedExecutable,
  commandTimeoutMs=4000,dialogTimeoutMs=120000,
  ownerIdentityMode='namespace-v1'
}={}){
  if(platform!=='linux'||typeof execFileImpl!=='function'
    ||typeof getuid!=='function'||typeof readFileImpl!=='function'
    ||typeof readlinkImpl!=='function'||typeof lstatImpl!=='function'
    ||typeof realpathImpl!=='function'||typeof readdirImpl!=='function'
    ||typeof watchImpl!=='function'||typeof verifyExecutable!=='function'
    ||!env||typeof env!=='object'
    ||!Number.isSafeInteger(commandTimeoutMs)||commandTimeoutMs<250
    ||commandTimeoutMs>10000||!Number.isSafeInteger(dialogTimeoutMs)
    ||dialogTimeoutMs<5000||dialogTimeoutMs>120000
    ||!['namespace-v1','host-uid-v2'].includes(ownerIdentityMode))
    fail('NATIVE_OWNER_LINUX_BOOTSTRAP_REQUIRED');

  const verifyNativeExecutable=ownerIdentityMode==='host-uid-v2'
    &&verifyExecutable===assertTrustedExecutable
      ?assertTrustedNamespaceSystemExecutable:verifyExecutable;

  function ownerSidHash(){
    // Explicit opt-in keeps the existing namespace-bound v1 identity intact
    // until a native owner separately approves a host-UID v2 re-enrollment.
    // v2 is only an identifier; J01/Worker and native seat checks still apply.
    if(ownerIdentityMode==='host-uid-v2')
      return readLinuxHostOwnerSidHash();
    const uid=getuid();
    if(!Number.isSafeInteger(uid)||uid<0)fail('NATIVE_OWNER_UID_UNAVAILABLE');
    let namespace;
    try{namespace=readlinkImpl('/proc/self/ns/user');}
    catch{fail('NATIVE_OWNER_USER_NAMESPACE_UNAVAILABLE');}
    if(typeof namespace!=='string'||!/^user:\[[0-9]+\]$/.test(namespace))
      fail('NATIVE_OWNER_USER_NAMESPACE_INVALID');
    return createHash('sha256').update(
      'commander.os-owner.sid.v1\0linux\0uid='+uid+'\0userns='+namespace
    ).digest('hex');
  }

  // A mutable user-manager environment is not seat attestation. Allow only
  // a local GDM/Ubuntu GNOME display when kernel logind and the actual
  // gnome-shell listening socket independently identify the selected seat.
  async function resolveManagerWaylandSeat(uid,logindId){
    verifyNativeExecutable(SYSTEMCTL);
    const runtime='/run/user/'+uid;
    const ownerDir=lstatImpl(runtime);
    if(!ownerDir.isDirectory()||ownerDir.isSymbolicLink()
      ||ownerDir.uid!==uid||(ownerDir.mode&0o077)!==0
      ||realpathImpl(runtime)!==runtime)
      fail('NATIVE_OWNER_WAYLAND_RUNTIME_NOT_PRIVATE');
    const scopedEnv={PATH:'/usr/bin:/bin',LANG:'C',XDG_RUNTIME_DIR:runtime,
      DBUS_SESSION_BUS_ADDRESS:'unix:path='+runtime+'/bus'};
    const opts={encoding:'utf8',timeout:commandTimeoutMs,maxBuffer:16384,env:scopedEnv};
    const result=await execute(execFileImpl,SYSTEMCTL,['--user','show-environment'],opts);
    if(result.code!==0||result.stderr.trim()!==''||result.stdout.length>16384)
      fail('NATIVE_OWNER_WAYLAND_MANAGER_ENV_UNAVAILABLE');
    const values=new Map();
    for(const line of result.stdout.split(/\r?\n/)){
      if(line==='')continue;
      const eq=line.indexOf('=');
      if(eq<1)continue;
      const name=line.slice(0,eq),value=line.slice(eq+1);
      if(name!=='XDG_SESSION_TYPE'&&name!=='WAYLAND_DISPLAY')continue;
      if(values.has(name))fail('NATIVE_OWNER_WAYLAND_MANAGER_ENV_DUPLICATE');
      values.set(name,value);
    }
    const display=values.get('WAYLAND_DISPLAY');
    if(values.get('XDG_SESSION_TYPE')!=='wayland'
      ||typeof display!=='string'||!/^wayland-[0-9]{1,3}$/.test(display))
      fail('NATIVE_OWNER_WAYLAND_MANAGER_SEAT_UNVERIFIED');
    const file=path.posix.join(runtime,display);
    const socket=lstatImpl(file);
    if(!socket.isSocket()||socket.isSymbolicLink()||socket.uid!==uid
      ||!Number.isSafeInteger(socket.ino)||!Number.isSafeInteger(socket.dev))
      fail('NATIVE_OWNER_WAYLAND_SOCKET_UNVERIFIED');

    // Kernel logind, not the manager's writable variables, chooses the
    // display session that may receive an owner dialog.
    const user=await execute(execFileImpl,LOGINCTL,
      ['show-user',String(uid),'-p','Display','--no-pager'],opts);
    if(user.code!==0||user.stderr.trim()!==''||user.stdout.trim()!=='Display='+logindId)
      fail('NATIVE_OWNER_WAYLAND_LOGIND_DISPLAY_MISMATCH');
    const session=await execute(execFileImpl,LOGINCTL,
      ['show-session',logindId,'-p','Service','--no-pager'],opts);
    if(session.code!==0||session.stderr.trim()!==''||session.stdout.trim()!=='Service=gdm-password')
      fail('NATIVE_OWNER_WAYLAND_SESSION_SERVICE_UNVERIFIED');
    const target=await execute(execFileImpl,SYSTEMCTL,
      ['--user','show','gnome-session@ubuntu.target','-p','ActiveState','--no-pager'],opts);
    if(target.code!==0||target.stderr.trim()!==''||target.stdout.trim()!=='ActiveState=active')
      fail('NATIVE_OWNER_WAYLAND_GNOME_SESSION_UNAVAILABLE');
    const unit='org.gnome.Shell@ubuntu.service';
    const shell=await execute(execFileImpl,SYSTEMCTL,
      ['--user','show',unit,'-p','MainPID','-p','ActiveState',
        '-p','ControlGroup','--no-pager'],opts);
    if(shell.code!==0||shell.stderr.trim()!==''||shell.stdout.length>4096)
      fail('NATIVE_OWNER_WAYLAND_SHELL_UNVERIFIED');
    const props=new Map();
    for(const line of shell.stdout.trim().split(/\r?\n/)){
      const eq=line.indexOf('=');
      if(eq<1)fail('NATIVE_OWNER_WAYLAND_SHELL_UNVERIFIED');
      const key=line.slice(0,eq);
      if(!['MainPID','ActiveState','ControlGroup'].includes(key)||props.has(key))
        fail('NATIVE_OWNER_WAYLAND_SHELL_UNVERIFIED');
      props.set(key,line.slice(eq+1));
    }
    const pidString=props.get('MainPID');
    const expectedGroup='/user.slice/user-'+uid+'.slice/user@'+uid+
      '.service/session.slice/'+unit;
    if(typeof pidString!=='string'||!/^[1-9][0-9]{1,9}$/.test(pidString)
      ||props.get('ActiveState')!=='active'||props.size!==3
      ||props.get('ControlGroup')!==expectedGroup)
      fail('NATIVE_OWNER_WAYLAND_SHELL_UNVERIFIED');
    // The user can override its own systemd service. Require the exact
    // unmodified, root-owned distro unit (no drop-ins), not a mutable wrapper.
    const fragments=await execute(execFileImpl,SYSTEMCTL,
      ['--user','show',unit,'-p','FragmentPath','-p','DropInPaths','--no-pager'],opts);
    if(fragments.code!==0||fragments.stderr.trim()!==''
      ||fragments.stdout.trim()!=='FragmentPath=/usr/lib/systemd/user/org.gnome.Shell@.service\nDropInPaths='
        .replace('\\n','\n'))
      fail('NATIVE_OWNER_WAYLAND_USER_UNIT_OVERRIDDEN');
    const fragment='/usr/lib/systemd/user/org.gnome.Shell@.service';
    const unitFile=lstatImpl(fragment);
    if(!unitFile.isFile()||unitFile.isSymbolicLink()||unitFile.uid!==0
      ||(unitFile.mode&0o022)!==0||realpathImpl(fragment)!==fragment)
      fail('NATIVE_OWNER_WAYLAND_DISTRIBUTION_UNIT_UNTRUSTED');
    const pid=Number(pidString),proc='/proc/'+pid;
    const owner=lstatImpl(proc);
    if(!owner.isDirectory()||owner.isSymbolicLink()||owner.uid!==uid
      ||readFileImpl(proc+'/comm','utf8').trim()!=='gnome-shell'
      ||readFileImpl(proc+'/cgroup','utf8').trim()!=='0::'+expectedGroup)
      fail('NATIVE_OWNER_WAYLAND_SHELL_PROCESS_UNVERIFIED');
    // /proc/PID/comm is freely mutable by the same UID. Bind the real
    // executable to a root-owned, non-writable system GNOME Shell binary.
    const executable='/usr/bin/gnome-shell';
    const trusted=lstatImpl(executable);
    if(!trusted.isFile()||trusted.isSymbolicLink()||trusted.uid!==0
      ||(trusted.mode&0o022)!==0||(trusted.mode&0o111)===0
      ||realpathImpl(executable)!==executable
      ||readlinkImpl(proc+'/exe')!==executable)
      fail('NATIVE_OWNER_WAYLAND_COMPOSITOR_EXECUTABLE_UNTRUSTED');
    // A pid may be recycled after a compositor restart. Hash kernel start
    // ticks into the pre/post owner consent snapshot.
    const stat=readFileImpl(proc+'/stat','utf8');
    if(typeof stat!=='string'||stat.length>4096)
      fail('NATIVE_OWNER_WAYLAND_PROCESS_START_UNVERIFIED');
    const close=stat.lastIndexOf(')');
    const fields=close<0?[]:stat.slice(close+2).trim().split(/\s+/);
    const startTicks=fields[19];
    if(!stat.startsWith(pid+' (')||!/^[1-9][0-9]{0,20}$/.test(startTicks??''))
      fail('NATIVE_OWNER_WAYLAND_PROCESS_START_UNVERIFIED');

    // Only the kernel LISTEN inode held by the pinned GNOME service can
    // authorize this display. Same-UID nested/headless compositors fail.
    const table=readFileImpl('/proc/net/unix','utf8');
    if(typeof table!=='string'||table.length>2097152)
      fail('NATIVE_OWNER_WAYLAND_KERNEL_TABLE_INVALID');
    const listeners=table.split(/\r?\n/).map(line=>line.trim().split(/\s+/))
      .filter(columns=>columns.length===8&&columns[7]===file
        &&columns[3]==='00010000'&&columns[4]==='0001'&&columns[5]==='01'
        &&/^[1-9][0-9]{0,19}$/.test(columns[6]));
    if(listeners.length!==1)fail('NATIVE_OWNER_WAYLAND_LISTENER_UNVERIFIED');
    const kernelInode=listeners[0][6];
    const fds=readdirImpl(proc+'/fd');
    if(!Array.isArray(fds)||fds.length>4096
      ||!fds.some(fd=>{
        if(!/^[0-9]{1,6}$/.test(fd))return false;
        try{return readlinkImpl(proc+'/fd/'+fd)==='socket:['+kernelInode+']';}
        catch{return false;}
      }))
      fail('NATIVE_OWNER_WAYLAND_SHELL_SOCKET_NOT_OWNED');
    // A listener's /proc/net/unix pathname can be stale if a different
    // same-user compositor renamed its socket over the path. Connect to
    // the actual pathname and ask the kernel for the connected peer's PID.
    // The pinned GNOME MainPID and UID, never the socket name, must match.
    const python=realpathImpl(PYTHON);
    if(typeof python!=='string'||!/^\/usr\/bin\/python3(?:\.[0-9]+)?$/.test(python))
      fail('NATIVE_OWNER_WAYLAND_PEERCRED_EXECUTABLE_INVALID');
    verifyNativeExecutable(python);
    const peer=await execute(execFileImpl,python,
      ['-I','-S','-c',PEERCRED_PROBE,file],{
        encoding:'utf8',timeout:commandTimeoutMs,maxBuffer:128,
        env:{PATH:'/usr/bin:/bin',LANG:'C',PYTHONNOUSERSITE:'1'}
      });
    if(peer.code!==0||peer.stderr.trim()!==''
      ||peer.stdout.trim()!==pid+' '+uid)
      fail('NATIVE_OWNER_WAYLAND_PEER_CREDENTIALS_MISMATCH');
    const identity=createHash('sha256').update(
      ['rc012.logind.gnome.wayland.listener.v1',uid,logindId,display,
        pid,startTicks,kernelInode,socket.dev,socket.ino].join('|')).digest('hex');
    return Object.freeze({display,identity});
  }

  async function getOwnerSessionSnapshot(){
    const uid=getuid();
    if(!Number.isSafeInteger(uid)||uid<0)fail('NATIVE_OWNER_UID_UNAVAILABLE');
    // A persistent *same-user* systemd service usually has no
    // XDG_SESSION_ID, even when that owner is logged in at the local desktop.
    // systemd loginctl 'auto' safely selects that user's graphical session.
    // Only use this for the verified user manager and its exact user bus;
    // never infer a remote session, another UID, or an arbitrary desktop.
    const envSession=env.XDG_SESSION_ID;
    const hasDirectSession=typeof envSession==='string'&&SESSION_ID.test(envSession);
    if(envSession!==undefined&&envSession!==''&&!hasDirectSession)
      fail('NATIVE_OWNER_LOGIND_SESSION_REQUIRED');
    if(!clean(env.DBUS_SESSION_BUS_ADDRESS,2048))
      fail('NATIVE_OWNER_SESSION_BUS_REQUIRED');
    let cgroup;
    try{cgroup=readFileImpl('/proc/self/cgroup','utf8');}
    catch{fail('NATIVE_OWNER_PROCESS_CGROUP_UNAVAILABLE');}
    if(typeof cgroup!=='string'||!cgroup.includes('/user.slice/user-'+uid+'.slice/'))
      fail('NATIVE_OWNER_PROCESS_USER_SCOPE_MISMATCH');
    const serviceSessionFallback=!hasDirectSession
      &&cgroup.includes('/user@'+uid+'.service/')
      &&env.XDG_RUNTIME_DIR==='/run/user/'+uid
      &&env.DBUS_SESSION_BUS_ADDRESS==='unix:path=/run/user/'+uid+'/bus'
      // User managers omit the graphical type on some real owner desktops.
      // Only a verified local logind X11 seat may supply a missing type.
      // Explicit types still have to match the native seat exactly.
      &&(env.XDG_SESSION_TYPE===undefined
        ||['wayland','x11'].includes(env.XDG_SESSION_TYPE));
    if(!hasDirectSession&&!serviceSessionFallback)
      fail('NATIVE_OWNER_LOGIND_SESSION_REQUIRED');
    const sessionSelector=hasDirectSession?envSession:'auto';

    verifyNativeExecutable(LOGINCTL);
    const args=['show-session',sessionSelector,'--no-pager'];
    for(const property of PROPERTIES)args.push('-p',property);
    const result=await execute(execFileImpl,LOGINCTL,args,{
      encoding:'utf8',timeout:commandTimeoutMs,maxBuffer:8192,
      env:{PATH:'/usr/bin:/bin',LANG:'C'}
    });
    if(result.code!==0||result.stderr.trim()!=='')
      fail('NATIVE_OWNER_LOGIND_UNAVAILABLE');
    const p=parseLogindProperties(result.stdout);
    if(!SESSION_ID.test(p.Id)||(hasDirectSession&&p.Id!==envSession)
      ||p.User!==String(uid)||!SAFE_ID.test(p.Seat)
      ||p.Active!=='yes'||p.Remote!=='no'||p.Class!=='user'||p.State!=='active'
      ||!['x11','wayland'].includes(p.Type)
      ||!/^\d{1,12}$/.test(p.Leader)||Number(p.Leader)<1)
      fail('NATIVE_OWNER_SESSION_NOT_ACTIVE');
    if(env.XDG_SESSION_TYPE!==undefined&&env.XDG_SESSION_TYPE!==p.Type)
      fail('NATIVE_OWNER_SESSION_TYPE_MISMATCH');
    // For a Wayland seat, require the manager's owner-private socket and
    // exact logind type, not a guessed display or a spoofed process variable.
    // Also re-attest the same-owner Wayland seat when a user-scoped launcher
    // supplies XDG_SESSION_TYPE explicitly (e.g. systemd-run -E). Its
    // environment is not proof of compositor ownership or owner consent.
    // Every Wayland consent path, including a direct XDG_SESSION_ID, needs
    // independent kernel compositor/socket binding. Process environment alone
    // can redirect a native dialog to a nested same-UID compositor.
    const managerSeat=(serviceSessionFallback||hasDirectSession)&&p.Type==='wayland'
      ?await resolveManagerWaylandSeat(uid,p.Id):null;
    if(managerSeat!==null&&env.WAYLAND_DISPLAY!==undefined
      &&env.WAYLAND_DISPLAY!==managerSeat.display)
      fail('NATIVE_OWNER_WAYLAND_DISPLAY_MISMATCH');

    let displayId;
    if(p.Type==='x11'){
      // The same-owner systemd user manager can omit DISPLAY even when
      // logind independently proves its active, local X11 seat. Only that
      // strictly-verified service fallback may use logind's exact display;
      // an explicitly supplied but wrong/empty DISPLAY still fails closed.
      if(!clean(p.Display,128)
        ||(env.DISPLAY===undefined? !serviceSessionFallback
          : !clean(env.DISPLAY,128)||env.DISPLAY!==p.Display))
        fail('NATIVE_OWNER_DISPLAY_MISMATCH');
      displayId=p.Display;
    }else{
      const verifiedDisplay=managerSeat?.display??env.WAYLAND_DISPLAY;
      if(!clean(verifiedDisplay,128))fail('NATIVE_OWNER_WAYLAND_DISPLAY_REQUIRED');
      displayId=verifiedDisplay;
    }
    const ownerHash=ownerSidHash();
    return Object.freeze({
      source:'native-linux-owner-session',ownerSidHash:ownerHash,
      osSessionId:'linux-logind-'+p.Id,seatId:p.Seat,displayId,
      sessionType:p.Type,leaderPid:Number(p.Leader),
      ...(managerSeat?{waylandSeatBinding:managerSeat.identity}:{})
    });
  }

  async function requestConsent(value){
    let request,watcher=null,displayChanged=false;
    try{
      request=exactRecord(value,[
        'title','message','expectedOwnerSidHash','expectedOsSessionId'
      ],'NATIVE_OWNER_CONSENT_REQUEST_INVALID');
      if(!clean(request.title,120)||!cleanMultiline(request.message,5000)
        ||!HASH.test(request.expectedOwnerSidHash)
        ||typeof request.expectedOsSessionId!=='string'
        ||!SAFE_ID.test(request.expectedOsSessionId))return false;
      const before=await getOwnerSessionSnapshot();
      if(before.ownerSidHash!==request.expectedOwnerSidHash
        ||before.osSessionId!==request.expectedOsSessionId)return false;
      if(before.waylandSeatBinding){
        watcher=watchImpl('/run/user/'+getuid(),{persistent:false},(_event,name)=>{
          if(name==null||String(name)===before.displayId)displayChanged=true;
        });
        if(!watcher||typeof watcher.on!=='function'
          ||typeof watcher.close!=='function')return false;
        watcher.on('error',()=>{displayChanged=true;});
      }
      let dialog=ZENITY;
      try{verifyNativeExecutable(ZENITY);}
      catch(error){
        // Missing Zenity on KDE is not a reason to relax native owner checks.
        // An untrusted or replaced Zenity binary must fail closed, not fall back.
        if(error?.code!=='NATIVE_OWNER_EXECUTABLE_UNAVAILABLE')return false;
        verifyNativeExecutable(KDIALOG);
        dialog=KDIALOG;
      }
      let challenge=null;
      const args=dialog===ZENITY?[
        '--question','--title',request.title,'--text',request.message,
        '--ok-label=Approve','--cancel-label=Deny','--default-cancel',
        '--no-markup','--width=480','--height=300'
      ]:(()=>{
        // KDialog does not provide Zenity's default-cancel contract.
        // Require deliberate typing of a fresh code in an initially empty input.
        challenge=String(randomInt(10_000_000,100_000_000));
        return ['--title',request.title,'--inputbox',
          request.message+'\n\nType this one-time code to approve:\n'+challenge,
          ''];
      })();
      const result=await execute(execFileImpl===execFileDefault
        ?execNativeOwnerDialogStreamed:execFileImpl,dialog,args,{
        encoding:'utf8',timeout:dialogTimeoutMs,maxBuffer:4096,
        windowsHide:true,env:dialogEnvironment({
          ...env,...(before.sessionType==='x11'
            ?{DISPLAY:before.displayId}
            :{WAYLAND_DISPLAY:before.displayId,XDG_SESSION_TYPE:'wayland'})
        })
      });
      // Deny, close, timeout, absent display and wrong or empty code all deny.
      if(result.code!==0||(challenge!==null&&result.stdout.trim()!==challenge)
        ||displayChanged)return false;
      const after=await getOwnerSessionSnapshot();
      return !displayChanged&&sameSnapshot(before,after);
    }catch{return false;}
    finally{try{watcher?.close();}catch{}}
  }

  async function observedNativeSession(route){
    normalizeV2Route(route);
    return (await getOwnerSessionSnapshot()).osSessionId;
  }

  async function authorizeBinding(value){
    try{
      const r=exactRecord(value,[
        'sessionHandle','tokenSha256','route','osSessionId','ownerSidHash','bindingId'
      ],'NATIVE_OWNER_BINDING_REQUEST_INVALID');
      if(typeof r.sessionHandle!=='string'||!SAFE_ID.test(r.sessionHandle)
        ||!HASH.test(r.tokenSha256)||!HASH.test(r.ownerSidHash)
        ||!BINDING.test(r.bindingId))return false;
      const route=normalizeV2Route(r.route);
      if(route.conversationId!==r.sessionHandle)return false;
      const snapshot=await getOwnerSessionSnapshot();
      if(snapshot.ownerSidHash!==r.ownerSidHash||snapshot.osSessionId!==r.osSessionId)
        return false;
      const pairScope=/^pair-[a-f0-9]{32}$/.test(route.conversationId);
      const message=compactNativeOwnerBindingMessage({
        route,seatId:snapshot.seatId,bindingId:r.bindingId,pairScope,action:'bind'
      });
      return requestConsent({
        title:'Commander — Bind ChatGPT owner session',message,
        expectedOwnerSidHash:r.ownerSidHash,expectedOsSessionId:r.osSessionId
      });
    }catch{return false;}
  }

  async function authorizeRevocation(value){
    try{
      const r=exactRecord(value,[
        'sessionHandle','route','osSessionId','ownerSidHash','bindingId','adminProof'
      ],'NATIVE_OWNER_REVOCATION_REQUEST_INVALID');
      if(typeof r.sessionHandle!=='string'||!SAFE_ID.test(r.sessionHandle)
        ||!HASH.test(r.ownerSidHash)||!BINDING.test(r.bindingId))return false;
      const route=normalizeV2Route(r.route);
      if(route.conversationId!==r.sessionHandle)return false;
      const snapshot=await getOwnerSessionSnapshot();
      if(snapshot.ownerSidHash!==r.ownerSidHash||snapshot.osSessionId!==r.osSessionId)
        return false;
      const message=compactNativeOwnerBindingMessage({
        route,seatId:snapshot.seatId,bindingId:r.bindingId,
        pairScope:/^pair-[a-f0-9]{32}$/.test(route.conversationId),action:'revoke'
      });
      return requestConsent({
        title:'Commander — Revoke owner binding',message,
        expectedOwnerSidHash:r.ownerSidHash,expectedOsSessionId:r.osSessionId
      });
    }catch{return false;}
  }

  return Object.freeze({
    resolveOwnerSidHash:async()=>ownerSidHash(),
    observedNativeSession,
    getOwnerSessionSnapshot,
    requestConsent,
    authorizeBinding,
    authorizeRevocation
  });
}
