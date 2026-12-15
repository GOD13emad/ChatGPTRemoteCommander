// System-polkit-backed owner presence without setuid or pkexec inside Core.
// Native OS authorization is not an MCP grant. Policy is root-owned and
// SHA-256 pinned to the exact reviewed policy source. The original source
// file is not present in the installed Core artifact; verifying its path
// would falsely reject every legitimate owner. CI proves the fixed digest
// matches that source and the dpkg-owned OS policy bytes.
import fs from 'node:fs';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {createHash,timingSafeEqual} from 'node:crypto';
import {isProxy} from 'node:util/types';
import {readLinuxMappedRootStatUid,assertTrustedLinuxMappedRootExecutable}
  from './native-linux-host-owner-identity.mjs';

const ACTION='org.chatgpt.remotecommander.owner.enableOnce';
const POLICY='/usr/share/polkit-1/actions/org.chatgpt.remotecommander.owner.policy';
// SHA-256 of native/linux-owner-polkit/org.chatgpt.remotecommander.owner.policy
// This literal is tested against source and the actual unified-DEB payload.
const PINNED_POLICY_SHA256='8f59fc97d1890ca8e6d3afb174874d4821fd1d50c24af036b3bf2b363785be6f';
const PKCHECK='/usr/bin/pkcheck',LOGINCTL='/usr/bin/loginctl';
const HASH=/^[a-f0-9]{64}$/,SEAT=/^linux-logind-([A-Za-z0-9]{1,32})$/;
const deny=code=>{throw Object.assign(new Error(code),{code});};
function osFile(file,{executable=false}={}){
  if(executable)return assertTrustedLinuxMappedRootExecutable(file);
  const uid=readLinuxMappedRootStatUid(),s=fs.lstatSync(file);
  if(!s.isFile()||s.isSymbolicLink()||s.uid!==uid||(s.mode&0o022)!==0
    ||s.size<64||s.size>8192)deny('RC012_POLKIT_POLICY_UNTRUSTED');
  let current=path.dirname(file);
  while(true){
    const d=fs.lstatSync(current);
    if(!d.isDirectory()||d.isSymbolicLink()||d.uid!==uid
      ||(d.mode&0o022)!==0)deny('RC012_POLKIT_POLICY_DIRECTORY_UNTRUSTED');
    const parent=path.dirname(current);
    if(parent===current)break;
    current=parent;
  }
}
export function verifyPinnedLinuxPolkitPolicyBytes(bytes){
  if(!Buffer.isBuffer(bytes)||bytes.length<64||bytes.length>8192
    ||createHash('sha256').update(bytes).digest('hex')!==PINNED_POLICY_SHA256)
    deny('RC012_POLKIT_POLICY_SOURCE_MISMATCH');
  return true;
}
function verifyPolicy(){
  osFile(POLICY);
  const installed=fs.readFileSync(POLICY);
  verifyPinnedLinuxPolkitPolicyBytes(installed);
  const xml=installed.toString('utf8');
  if(!xml.includes('<action id="'+ACTION+'">')
    ||!xml.includes('<allow_any>no</allow_any>')
    ||!xml.includes('<allow_inactive>no</allow_inactive>')
    ||!xml.includes('<allow_active>auth_admin</allow_active>'))
    deny('RC012_POLKIT_POLICY_INVALID');
  return true;
}
function exactRecord(value){
  const keys=['message','digest','expectedOwnerUid','expectedOwnerSidHash','expectedOsSessionId'];
  if(!value||typeof value!=='object'||Array.isArray(value)||isProxy(value)
    ||![Object.prototype,null].includes(Object.getPrototypeOf(value))
    ||Reflect.ownKeys(value).length!==keys.length)return null;
  const r={};
  for(const key of keys){
    const d=Object.getOwnPropertyDescriptor(value,key);
    if(!d||!d.enumerable||!Object.hasOwn(d,'value'))return null;
    r[key]=d.value;
  }
  if(typeof r.message!=='string'||r.message.length<1
    ||Buffer.byteLength(r.message,'utf8')>5000
    ||typeof r.digest!=='string'||!HASH.test(r.digest)
    ||typeof r.expectedOwnerSidHash!=='string'||!HASH.test(r.expectedOwnerSidHash)
    ||!Number.isSafeInteger(r.expectedOwnerUid)||r.expectedOwnerUid<1000
    ||typeof r.expectedOsSessionId!=='string'
    ||!SEAT.test(r.expectedOsSessionId))return null;
  const actual=createHash('sha256').update(r.message,'utf8').digest('hex');
  if(!timingSafeEqual(Buffer.from(actual,'hex'),Buffer.from(r.digest,'hex')))
    return null;
  return r;
}
function invoke(executable,args,timeoutMs){
  return new Promise(resolve=>{
    try{execFile(executable,args,{
      timeout:timeoutMs,maxBuffer:4096,encoding:'utf8',windowsHide:true,
      shell:false,env:{PATH:'/usr/bin:/bin',LANG:'C'}
    },(error,stdout,stderr)=>resolve(Object.freeze({
      code:error?.code??(error?1:0),
      stdout:typeof stdout==='string'?stdout:'',
      stderr:typeof stderr==='string'?stderr:''
    })));}catch{resolve(null);}
  });
}
function sessionFacts(sessionId){
  const id=SEAT.exec(sessionId)?.[1];
  if(!id)deny('RC012_POLKIT_OWNER_SESSION_INVALID');
  // Only the kernel and root-owned logind query can identify the active seat.
  // Never rely on inherited DISPLAY or XDG_SESSION_ID for authorization.
  return id;
}
async function readSessionDefault(id){
  const result=await invoke(LOGINCTL,['show-session',id,'--no-pager',
    '-p','Id','-p','User','-p','Active','-p','Remote',
    '-p','Class','-p','State','-p','Type','-p','Leader','-p','Scope'],5000);
  if(!result||result.code!==0||result.stderr.trim()!==''
    ||result.stdout.length>4096)deny('RC012_POLKIT_LOGIND_UNAVAILABLE');
  const attrs=Object.create(null);
  for(const line of result.stdout.trim().split('\n')){
    const match=/^([A-Za-z]+)=(.*)$/.exec(line);
    if(!match||Object.hasOwn(attrs,match[1]))deny('RC012_POLKIT_LOGIND_INVALID');
    attrs[match[1]]=match[2];
  }
  return Object.freeze({
    id:attrs.Id,uid:Number(attrs.User),leader:Number(attrs.Leader),
    active:attrs.Active,remote:attrs.Remote,klass:attrs.Class,
    state:attrs.State,type:attrs.Type,scope:attrs.Scope
  });
}
function processStartDefault(pid,uid,fsOps=fs){
  const dir='/proc/'+pid,st=fsOps.statSync(dir);
  if(st.uid!==uid)deny('RC012_POLKIT_OWNER_PROCESS_UNTRUSTED');
  const raw=fsOps.readFileSync(dir+'/stat','utf8');
  if(raw.length>32768)deny('RC012_POLKIT_OWNER_PROCESS_UNTRUSTED');
  const close=raw.lastIndexOf(')');
  if(close<3||raw[close+1]!==' ')deny('RC012_POLKIT_OWNER_PROCESS_UNTRUSTED');
  const fields=raw.slice(close+2).trim().split(/\s+/);
  const start=fields[19];
  if(!/^[1-9][0-9]{0,20}$/.test(start??''))
    deny('RC012_POLKIT_OWNER_PROCESS_UNTRUSTED');
  return start;
}
/**
 * A display-manager logind Leader may be root-owned (GDM/SDDM), so it MUST
 * NEVER be passed to Polkit as the user owner. Select a real same-UID process
 * from the kernel-managed exact session cgroup instead. No /proc-wide scan,
 * untrusted XDG session value, or user-chosen process is accepted.
 */
export function selectLinuxPolkitSeatSubject(seat,uid,{
  fsOps=fs,mappedRootUid=readLinuxMappedRootStatUid
}={}){
  const id=seat?.id;
  if(typeof id!=='string'||!/^[A-Za-z0-9]{1,32}$/.test(id)
    ||!Number.isSafeInteger(uid)||uid<1000
    ||seat.scope!=='session-'+id+'.scope')
    deny('RC012_POLKIT_OWNER_SCOPE_INVALID');
  const rootUid=mappedRootUid();
  const base='/sys/fs/cgroup/user.slice/user-'+uid+'.slice/'+seat.scope;
  const file=base+'/cgroup.procs';
  for(const name of [base,file]){
    const stat=fsOps.lstatSync(name);
    if(stat.uid!==rootUid||(stat.mode&0o022)!==0||stat.isSymbolicLink()
      ||(name===base?!stat.isDirectory():!stat.isFile()))
      deny('RC012_POLKIT_OWNER_CGROUP_UNTRUSTED');
  }
  const lines=fsOps.readFileSync(file,'utf8');
  if(lines.length>4096||!/^([1-9][0-9]{0,9}\n)*$/.test(lines))
    deny('RC012_POLKIT_OWNER_CGROUP_INVALID');
  const pids=[...new Set(lines.trim().split('\n').filter(Boolean).map(Number))]
    .sort((a,b)=>a-b);
  if(pids.length<1||pids.length>64)return null;
  for(const pid of pids){
    try{
      const proc='/proc/'+pid;
      const st=fsOps.statSync(proc);
      if(st.uid!==uid)continue;
      if(fsOps.readFileSync(proc+'/loginuid','utf8').trim()!==String(uid))continue;
      const cg=fsOps.readFileSync(proc+'/cgroup','utf8').trim();
      if(cg!=='0::/user.slice/user-'+uid+'.slice/'+seat.scope)continue;
      const start=processStartDefault(pid,uid,fsOps);
      return Object.freeze({pid,start});
    }catch{continue;}
  }
  return null;
}
function sameSeat(a,b){
  return a.id===b.id&&a.uid===b.uid&&a.leader===b.leader
    &&a.active===b.active&&a.remote===b.remote
    &&a.klass===b.klass&&a.state===b.state&&a.type===b.type
    &&a.scope===b.scope;
}
function verifiedSeat(s,id,uid){
  return s?.id===id&&s.uid===uid&&Number.isSafeInteger(s.leader)
    &&s.leader>1&&s.active==='yes'&&s.remote==='no'
    &&s.klass==='user'&&s.state==='active'
    &&['x11','wayland'].includes(s.type)
    &&s.scope==='session-'+id+'.scope';
}
export function createLinuxPolkitProtectedRunner({
  platform=process.platform,ownerUid=process.getuid?.(),
  checkPolicy=verifyPolicy,trustExecutable=assertTrustedLinuxMappedRootExecutable,
  readSeat=readSessionDefault,selectSeatSubject=selectLinuxPolkitSeatSubject,
  execute=invoke,timeoutMs=120000
}={}){
  if(platform!=='linux'||!Number.isSafeInteger(ownerUid)||ownerUid<1000
    ||typeof checkPolicy!=='function'||typeof trustExecutable!=='function'
    ||typeof readSeat!=='function'||typeof selectSeatSubject!=='function'
    ||typeof execute!=='function'||!Number.isSafeInteger(timeoutMs)
    ||timeoutMs<5000||timeoutMs>120000)
    deny('RC012_POLKIT_RUNNER_BOOTSTRAP_INVALID');
  return async function verifyNativeOwner(value){
    try{
      const r=exactRecord(value);
      if(!r||r.expectedOwnerUid!==ownerUid)return null;
      const id=sessionFacts(r.expectedOsSessionId);
      if(checkPolicy()!==true)return null;
      trustExecutable(PKCHECK);trustExecutable(LOGINCTL);
      const before=await readSeat(id);
      if(!verifiedSeat(before,id,ownerUid))return null;
      const subject=selectSeatSubject(before,ownerUid);
      if(!subject||!Number.isSafeInteger(subject.pid)||subject.pid<2
        ||typeof subject.start!=='string'
        ||!/^[1-9][0-9]{0,20}$/.test(subject.start))return null;
      const processSubject=subject.pid+','+subject.start+','+ownerUid;
      const result=await execute(PKCHECK,[
        '--action-id',ACTION,'--process',processSubject,
        // Polkit 127 refuses unprivileged CheckAuthorization with arbitrary
        // --detail values (NotAuthorized: only trusted callers). The trusted
        // root-owned .policy action supplies a fixed owner-pairing message.
        // Challenge digest and exact seat remain validated by Core/J01, not
        // transported as spoofable Polkit details.
        '--allow-user-interaction'
      ],timeoutMs);
      // polkit 127 prints this one canonical escaped status on stdout even
      // when the OS authorization succeeded. Exit status 0 is essential;
      // the line alone can NEVER authorize. Unrecognized output still denies.
      const nativeStatus='polkit\\56result=auth_admin\n';
      if(!result||result.code!==0
        ||![ '',nativeStatus ].includes(result.stdout)||result.stderr!=='')
        return null;
      const after=await readSeat(id);
      if(!verifiedSeat(after,id,ownerUid)||!sameSeat(before,after)
        ||JSON.stringify(selectSeatSubject(after,ownerUid))
          !==JSON.stringify(subject))return null;
      return Object.freeze({approved:true,digest:r.digest,
        ownerUid,osSessionId:r.expectedOsSessionId});
    }catch{return null;}
  };
}
