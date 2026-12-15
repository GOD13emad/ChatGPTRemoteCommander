// Cross-platform fixed-purpose process bridge to OS-owned owner verification.
// No shell, no user-selected executables, no automatic grants or elevation.
// Windows Hello helper is a prebuilt project artifact; Linux helper/policy
// must be root-installed and pkexec must obtain authorization from polkit.
import fs from 'node:fs';
import path from 'node:path';
import {spawn as spawnDefault} from 'node:child_process';
import {createHash,timingSafeEqual} from 'node:crypto';
import {isProxy} from 'node:util/types';
import {WINDOWS_SYSTEM_ROOT} from './platform.mjs';
import {assertTrustedLinuxMappedRootExecutable} from './native-linux-host-owner-identity.mjs';

const HEX=/^[a-f0-9]{64}$/;
const RUN_MS=120000;
const LINUX_HELPER='/usr/lib/chatgpt-remote-commander/bin/owner-polkit-consent';
const PKEXEC='/usr/bin/pkexec';
function deny(code){throw Object.assign(new Error(code),{code});}
function allowedFile(file,{root=false}={}){
  // Root files can appear owned by the kernel overflowuid inside a hardened
  // systemd user namespace. Verify the OS uid_map, execute bit, and every
  // root-owned, non-writable ancestor instead of assuming stat.uid === 0.
  if(root)return assertTrustedLinuxMappedRootExecutable(file);
  const st=fs.lstatSync(file);
  if(!st.isFile()||st.isSymbolicLink())
    deny('NATIVE_OWNER_HELPER_UNTRUSTED');
}
function standardRecord(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||isProxy(value)
    ||![Object.prototype,null].includes(Object.getPrototypeOf(value))
    ||Reflect.ownKeys(value).length!==5)
    deny('NATIVE_OWNER_REQUEST_INVALID');
  const keys=['message','digest','expectedOwnerUid','expectedOwnerSidHash','expectedOsSessionId'];
  const r={};
  for(const key of keys){
    const d=Object.getOwnPropertyDescriptor(value,key);
    if(!d||!d.enumerable||!Object.hasOwn(d,'value'))
      deny('NATIVE_OWNER_REQUEST_INVALID');
    r[key]=d.value;
  }
  if(typeof r.message!=='string'||r.message.length<1
    ||Buffer.byteLength(r.message,'utf8')>5000
    ||typeof r.digest!=='string'||!HEX.test(r.digest)
    ||typeof r.expectedOwnerSidHash!=='string'||!HEX.test(r.expectedOwnerSidHash)
    ||typeof r.expectedOsSessionId!=='string'||!/^([a-z0-9-]){1,128}$/.test(r.expectedOsSessionId)
    ||!(r.expectedOwnerUid===null||(Number.isSafeInteger(r.expectedOwnerUid)
      &&r.expectedOwnerUid>=1000)))deny('NATIVE_OWNER_REQUEST_INVALID');
  const actual=createHash('sha256').update(r.message,'utf8').digest('hex');
  if(!timingSafeEqual(Buffer.from(actual,'hex'),Buffer.from(r.digest,'hex')))
    deny('NATIVE_OWNER_DIGEST_MISMATCH');
  return r;
}
async function run(spawn,exe,args,input,timeoutMs,platform){
  return new Promise(resolve=>{
    let child,ended=false,stdout='',stderr='';
    const done=value=>{
      if(ended)return;
      ended=true;clearTimeout(timer);
      try{child?.stdin?.destroy();}catch{}
      resolve(value);
    };
    const timer=setTimeout(()=>{
      try{child?.kill();}catch{}
      done(null);
    },timeoutMs);
    try{
      child=spawn(exe,args,{
        shell:false,windowsHide:false,detached:false,
        stdio:['pipe','pipe','pipe'],
        env:platform==='win32'
          ?{SystemRoot:WINDOWS_SYSTEM_ROOT,
            WINDIR:WINDOWS_SYSTEM_ROOT}
          :{PATH:'/usr/bin:/bin',LANG:'C'}
      });
      child.once('error',()=>done(null));
      child.stdout.on('data',b=>{
        stdout+=b.toString('utf8');
        if(Buffer.byteLength(stdout)>1024){
          try{child.kill();}catch{}
          done(null);
        }
      });
      child.stderr.on('data',b=>{
        stderr+=b.toString('utf8');
        if(Buffer.byteLength(stderr)>2048){
          try{child.kill();}catch{}
          done(null);
        }
      });
      child.once('close',code=>done(code===0&&stderr.trim()===''?stdout:null));
      child.stdin.once('error',()=>done(null));
      child.stdin.end(input+'\n');
    }catch{done(null);}
  });
}
function parse(result,expectedUid,expectedOsSessionId){
  if(typeof result!=='string'||result.length>1024)return null;
  let p;
  try{p=JSON.parse(result);}catch{return null;}
  if(!p||typeof p!=='object'||Array.isArray(p)||isProxy(p)
    ||![Object.prototype,null].includes(Object.getPrototypeOf(p)))return null;
  const keys=Object.keys(p).sort();
  const want=expectedUid===null?['approved','digest']:
    ['approved','digest','ownerUid','osSessionId'];
  if(keys.join(',')!==want.slice().sort().join(','))return null;
  if(p.approved!==true||typeof p.digest!=='string'||!HEX.test(p.digest)
    ||(expectedUid!==null&&(p.ownerUid!==expectedUid
      ||p.osSessionId!==expectedOsSessionId)))return null;
  return p;
}
export function createNativeProtectedProcess({
  platform=process.platform,
  windowsHelperPath,
  windowsHelperSha256,
  linuxHelperPath=LINUX_HELPER,
  pkexecPath=PKEXEC,
  spawn=spawnDefault,
  verifyFile=allowedFile,
  timeoutMs=RUN_MS
}={}){
  if(!['win32','linux'].includes(platform)||typeof spawn!=='function'
    ||typeof verifyFile!=='function'||!Number.isSafeInteger(timeoutMs)
    ||timeoutMs<5000||timeoutMs>RUN_MS)
    deny('NATIVE_OWNER_RUNNER_INVALID');
  if(platform==='win32'&&(
    typeof windowsHelperPath!=='string'||!path.win32.isAbsolute(windowsHelperPath)
    ||typeof windowsHelperSha256!=='string'||!HEX.test(windowsHelperSha256)))
    deny('NATIVE_OWNER_WINDOWS_HELPER_UNPINNED');
  if(platform==='linux'&&(
    linuxHelperPath!==LINUX_HELPER||pkexecPath!==PKEXEC))
    deny('NATIVE_OWNER_LINUX_HELPER_UNPINNED');
  return async function runNative(value){
    try{
      const r=standardRecord(value);
      const win=platform==='win32';
      if(win&&r.expectedOwnerUid!==null)return null;
      if(!win&&(r.expectedOwnerUid===null
        ||!/^linux-logind-[A-Za-z0-9]{1,32}$/.test(r.expectedOsSessionId)))return null;
      const helper=win?windowsHelperPath:linuxHelperPath;
      verifyFile(helper,{root:!win});
      if(!win)verifyFile(pkexecPath,{root:true});
      if(win){
        const bytes=fs.readFileSync(helper);
        const sha=createHash('sha256').update(bytes).digest('hex');
        if(!timingSafeEqual(Buffer.from(sha,'hex'),
          Buffer.from(windowsHelperSha256,'hex')))return null;
      }
      const result=await run(spawn,win?helper:pkexecPath,
        win?['--consent',r.digest]:[linuxHelperPath,'--consent',r.digest,
          r.expectedOsSessionId],
        r.message,timeoutMs,platform);
      const receipt=parse(result,r.expectedOwnerUid,r.expectedOsSessionId);
      if(!receipt)return null;
      return receipt;
    }catch{return null;}
  };
}
