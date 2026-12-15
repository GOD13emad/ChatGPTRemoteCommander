// Owner-approved, non-secret trust pins for the ONE existing Linux Tunnel.
// No tunnel ID, API key, private key, service mutation or grant is stored.
// This is an input to the existing native-tunnel-attestor, not authorization
// by itself. The caller must supply real OS owner consent and a live recheck.
import fs from 'node:fs';
import {readPinnedFileSync} from './pinned-file-read-sync.mjs';
import path from 'node:path';
import {isProxy} from 'node:util/types';
import {createHash,randomBytes} from 'node:crypto';
import {createLinuxTunnelClientObserver}
  from './native-tunnel-client-observer-linux.mjs';
import {createNativeTunnelAttestor}
  from './native-tunnel-attestor.mjs';

const ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const HASH=/^[a-f0-9]{64}$/;
const FILE='owner-tunnel-trust.json';
const KEYS=Object.freeze(['schema','kind','hostId','profileId','ownerSidHash',
  'expectedExecutablePath','expectedExecutableSha256','healthPort',
  'expectedClientLeafDerSha256','enrolledAtMs']);
const fail=code=>{throw Object.assign(new Error(code),{code});};

function safeDirectory(dir,uid,expected){
  if(process.platform!=='linux'||typeof dir!=='string'||!path.isAbsolute(dir)
    ||dir.includes('\0')||dir.length>4096)fail('RC012_LINUX_OWNER_TRUST_DIRECTORY_REQUIRED');
  const stat=fs.lstatSync(dir);
  if(!stat.isDirectory()||stat.isSymbolicLink()||stat.uid!==uid
    ||(stat.mode&0o077)!==0||fs.realpathSync.native(dir)!==dir)
    fail('RC012_LINUX_OWNER_TRUST_DIRECTORY_UNSAFE');
  if(expected&&(stat.dev!==expected.dev||stat.ino!==expected.ino))
    fail('RC012_LINUX_OWNER_TRUST_DIRECTORY_CHANGED');
  return Object.freeze({dev:stat.dev,ino:stat.ino});
}

// Shared, exact existing OS-account Tunnel YAML inventory. The caller's
// requested profile is only a comparison selector; never concatenate it
// directly into a private file or workspace path.
export function selectOwnerEnrollmentProfile({home,requested,ownerUid}={}){
  if(process.platform!=='linux'||typeof requested!=='string'
    ||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(requested)
    ||requested==='.'||requested==='..'
    ||typeof home!=='string'||!path.isAbsolute(home))
    fail('RC012_SELECTED_OWNER_TUNNEL_PROFILE_REQUIRED');
  const dir=path.join(home,'.config','tunnel-client');
  try{safeDirectory(dir,ownerUid);}
  catch(error){
    if(error?.code==='RC012_LINUX_OWNER_TRUST_DIRECTORY_UNSAFE')
      fail('RC012_OWNER_PAIR_DIRECTORY_NOT_PRIVATE');
    throw error;
  }
  const known=fs.readdirSync(dir,{withFileTypes:true})
    .filter(entry=>entry.isFile()
      &&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}\.yaml$/.test(entry.name))
    .map(entry=>entry.name.slice(0,-5))
    .find(candidate=>candidate===requested);
  if(!known)fail('RC012_SELECTED_OWNER_TUNNEL_PROFILE_REQUIRED');
  const record=path.join(dir,known+'.yaml');
  const st=fs.lstatSync(record);
  if(!st.isFile()||st.isSymbolicLink()||st.uid!==ownerUid||st.nlink!==1
    ||(st.mode&0o077)!==0||st.size<1||st.size>16384)
    fail('RC012_OWNER_PAIR_FILE_NOT_PRIVATE');
  return known;
}

export function normalizeLinuxOwnerTunnelPin(value,{nowMs=Date.now()}={}){
  if(!value||typeof value!=='object'||Array.isArray(value)||isProxy(value)
    ||![Object.prototype,null].includes(Object.getPrototypeOf(value)))
    fail('RC012_LINUX_OWNER_TRUST_RECORD_INVALID');
  const keys=Reflect.ownKeys(value);
  if(keys.length!==KEYS.length||keys.some(k=>typeof k!=='string'||!KEYS.includes(k)))
    fail('RC012_LINUX_OWNER_TRUST_RECORD_INVALID');
  const out=Object.create(null);
  for(const k of KEYS){
    const d=Object.getOwnPropertyDescriptor(value,k);
    if(!d||!d.enumerable||!Object.hasOwn(d,'value'))
      fail('RC012_LINUX_OWNER_TRUST_RECORD_INVALID');
    out[k]=d.value;
  }
  if(out.schema!==1||out.kind!=='linux-owner-private-one-tunnel'
    ||![out.hostId,out.profileId].every(v=>typeof v==='string'
      &&ID.test(v)&&v!=='.'&&v!=='..')
    ||![out.ownerSidHash,out.expectedExecutableSha256,
      out.expectedClientLeafDerSha256].every(v=>typeof v==='string'&&HASH.test(v))
    ||typeof out.expectedExecutablePath!=='string'
    ||!path.posix.isAbsolute(out.expectedExecutablePath)
    ||out.expectedExecutablePath.includes('\0')
    ||out.expectedExecutablePath.length>4096
    ||!Number.isSafeInteger(out.healthPort)||out.healthPort<1024
    ||out.healthPort>65535
    ||!Number.isSafeInteger(out.enrolledAtMs)
    ||out.enrolledAtMs<=0||out.enrolledAtMs>nowMs+1000
    ||nowMs-out.enrolledAtMs>10*365*24*60*60*1000)
    fail('RC012_LINUX_OWNER_TRUST_RECORD_INVALID');
  return Object.freeze({...out});
}

function readPinSnapshot({
  directory,ownerUid=process.getuid?.(),nowMs=Date.now(),expectedDirectory
}={}){
  if(!Number.isSafeInteger(ownerUid)||ownerUid<0)
    fail('RC012_LINUX_OWNER_TRUST_OWNER_INVALID');
  const directoryIdentity=safeDirectory(directory,ownerUid,expectedDirectory);
  const filename=path.join(directory,FILE);
  const before=fs.lstatSync(filename,{bigint:true});
  if(!before.isFile()||before.isSymbolicLink()||before.uid!==BigInt(ownerUid)
    ||before.nlink!==1n||(before.mode&0o077n)!==0n
    ||before.size<10n||before.size>4096n)
    fail('RC012_LINUX_OWNER_TRUST_FILE_UNSAFE');
  const contents=readPinnedFileSync(filename,4096,before,'RC012_LINUX_OWNER_TRUST_FILE_CHANGED');
  let parsed;try{parsed=JSON.parse(contents.toString('utf8'));}
  catch{fail('RC012_LINUX_OWNER_TRUST_JSON_INVALID');}
  safeDirectory(directory,ownerUid,directoryIdentity);
  return {record:normalizeLinuxOwnerTunnelPin(parsed,{nowMs}),bytes:contents,directoryIdentity};
}

export function readLinuxOwnerTunnelPin(options={}){
  return readPinSnapshot(options).record;
}

// Explicit relocation only, never an implicit enrollment or binary upgrade.
// Production caller must attest the new live native process and obtain
// visible owner approval. All account, host, cert and binary hashes stay fixed.
export const LINUX_PACKAGED_TUNNEL_EXECUTABLE='/usr/lib/chatgpt-remote-commander/tunnel/tunnel-client';
export function planLinuxPackagedTunnelPinMigration({old,observed,nowMs=Date.now()}={}){
  const before=normalizeLinuxOwnerTunnelPin(old,{nowMs});
  const after=normalizeLinuxOwnerTunnelPin(observed,{nowMs});
  if(before.expectedExecutablePath===LINUX_PACKAGED_TUNNEL_EXECUTABLE
    ||after.expectedExecutablePath!==LINUX_PACKAGED_TUNNEL_EXECUTABLE
    ||KEYS.some(k=>!['expectedExecutablePath','enrolledAtMs'].includes(k)
      &&before[k]!==after[k])
    ||after.enrolledAtMs<before.enrolledAtMs)
    fail('RC012_LINUX_PACKAGED_TUNNEL_PIN_MIGRATION_SCOPE');
  return after;
}
// Separate, explicit same-profile binary upgrade. Never use this for a
// profile rename, arbitrary executable relocation, or a Worker grant.
function officialLinuxTunnelRelease(){
  const arch={x64:'amd64',arm64:'arm64'}[process.arch];
  if(!arch)fail('RC012_LINUX_TUNNEL_UPGRADE_ARCH');
  const pin=JSON.parse(fs.readFileSync(new URL('../tools/tunnel-client-pin.json',import.meta.url),'utf8'));
  const asset=pin.assets?.['linux-'+arch];
  if(pin.schema!==1||typeof pin.version!=='string'||!/^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$/.test(pin.version)
    ||pin.releaseTag!=='v'+pin.version||!/^[a-f0-9]{40}$/.test(pin.upstreamCommit)
    ||!HASH.test(pin.sha256sumsSha256)||!asset
    ||asset.file!=='tunnel-client-v'+pin.version+'-linux-'+arch+'.zip'
    ||asset.binary!=='tunnel-client'||![asset.sha256,asset.binarySha256,asset.cloudflaredSha256].every(v=>typeof v==='string'&&HASH.test(v)))
    fail('RC012_LINUX_TUNNEL_UPGRADE_RELEASE_PIN_INVALID');
  return Object.freeze({arch,version:pin.version,binarySha256:asset.binarySha256,cloudflaredSha256:asset.cloudflaredSha256});
}
function versionBefore(a,b){
  const x=a.split('.').map(Number),y=b.split('.').map(Number);
  for(let i=0;i<3;i++){if(x[i]!==y[i])return x[i]<y[i];}
  return false;
}
export function planLinuxOfficialTunnelPinUpgrade({old,observed,nowMs=Date.now()}={}){
  const before=normalizeLinuxOwnerTunnelPin(old,{nowMs});
  const after=normalizeLinuxOwnerTunnelPin(observed,{nowMs});
  const release=officialLinuxTunnelRelease();
  const oldPath=before.expectedExecutablePath,newPath=after.expectedExecutablePath;
  const oldDir=path.dirname(oldPath),newDir=path.dirname(newPath);
  const oldVersion=/^tunnel-client-v([0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3})-linux-(amd64|arm64)$/.exec(path.basename(oldDir));
  if(path.resolve(oldPath)!==oldPath||path.resolve(newPath)!==newPath
    ||path.basename(oldPath)!=='tunnel-client'||path.basename(newPath)!=='tunnel-client'
    ||!oldVersion||oldVersion[2]!==release.arch||!versionBefore(oldVersion[1],release.version)
    ||path.dirname(oldDir)!==path.dirname(newDir)||path.basename(path.dirname(newDir))!=='tools'
    ||path.basename(newDir)!=='tunnel-client-v'+release.version+'-linux-'+release.arch
    ||before.expectedExecutableSha256===after.expectedExecutableSha256
    ||after.expectedExecutableSha256!==release.binarySha256
    ||KEYS.some(k=>!['expectedExecutablePath','expectedExecutableSha256','enrolledAtMs'].includes(k)&&before[k]!==after[k])
    ||after.enrolledAtMs<before.enrolledAtMs)
    fail('RC012_LINUX_TUNNEL_UPGRADE_SCOPE');
  return after;
}
// Exact historical default-pair rebind for the existing Emad owner Tunnel.
// Only its old 0.0.15 source-verified binary may advance to the upstream-
// pinned 0.0.23 sibling while the real profile label becomes Emad. This
// operation does not migrate other accounts, grant Worker, or switch a route.
export function planLinuxLegacyEmadProfileRebind({old,observed,nowMs=Date.now()}={}){
  const before=normalizeLinuxOwnerTunnelPin(old,{nowMs});
  const after=normalizeLinuxOwnerTunnelPin(observed,{nowMs});
  const release=officialLinuxTunnelRelease();
  if(before.profileId!=='chatgpt-remote-commander'||after.profileId!=='Emad'
    ||path.basename(path.dirname(before.expectedExecutablePath))!==
      'tunnel-client-v0.0.15-linux-'+release.arch)
    fail('RC012_LINUX_LEGACY_EMAD_PROFILE_SCOPE');
  const withOriginalProfile={...after,profileId:before.profileId};
  try{
    planLinuxOfficialTunnelPinUpgrade({old:before,observed:withOriginalProfile,nowMs});
  }catch{fail('RC012_LINUX_LEGACY_EMAD_PROFILE_SCOPE');}
  return after;
}

export function verifyLinuxLegacyEmadProfileRebindFiles({
  old,observed,ownerUid=process.getuid?.(),nowMs=Date.now()
}={}){
  const next=planLinuxLegacyEmadProfileRebind({old,observed,nowMs});
  // Missing or replaced binary paths fail as one fixed trust rejection
  // before an owner prompt. Do not expose raw ENOENT or filesystem details.
  try{
    verifyLinuxOfficialTunnelPinUpgradeFiles({
      old,observed:{...next,profileId:old.profileId},ownerUid,nowMs
    });
  }catch{
    fail('RC012_LINUX_TUNNEL_UPGRADE_BINARY_UNTRUSTED');
  }
  return next;
}

function verifiedUpgradeDigest(file,uid){
  const code='RC012_LINUX_TUNNEL_UPGRADE_BINARY_UNTRUSTED';
  const chain=()=>{
    if(path.resolve(file)!==file||fs.realpathSync.native(file)!==file)fail(code);
    const result=[];
    for(let dir=path.dirname(file);;dir=path.dirname(dir)){
      const st=fs.lstatSync(dir,{bigint:true});
      const sticky=st.uid===0n&&(dir==='/tmp'||dir==='/var/tmp')&&(st.mode&0o1000n)!==0n;
      if(!st.isDirectory()||st.isSymbolicLink()||![0n,BigInt(uid)].includes(st.uid)
        ||((st.mode&0o022n)!==0n&&!sticky))fail(code);
      result.push([dir,st.dev,st.ino,st.uid,st.mode]);
      if(dir==='/')break;
    }
    return result;
  };
  const before=chain(),st=fs.lstatSync(file,{bigint:true});
  if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1n
    ||![0n,BigInt(uid)].includes(st.uid)||(st.mode&0o022n)!==0n
    ||(st.mode&0o111n)===0n||st.size<10000n||st.size>128n*1024n*1024n)fail(code);
  const sha=createHash('sha256').update(readPinnedFileSync(file,128*1024*1024,st,code)).digest('hex');
  const after=chain();
  if(before.length!==after.length||before.some((row,i)=>row.some((v,j)=>v!==after[i][j])))fail(code);
  return sha;
}
export function verifyLinuxOfficialTunnelPinUpgradeFiles({old,observed,ownerUid=process.getuid?.(),nowMs=Date.now()}={}){
  const next=planLinuxOfficialTunnelPinUpgrade({old,observed,nowMs});
  if(process.platform!=='linux'||!Number.isSafeInteger(ownerUid)||ownerUid!==process.getuid())
    fail('RC012_LINUX_TUNNEL_UPGRADE_OWNER_REQUIRED');
  const release=officialLinuxTunnelRelease();
  if(verifiedUpgradeDigest(old.expectedExecutablePath,ownerUid)!==old.expectedExecutableSha256
    ||verifiedUpgradeDigest(next.expectedExecutablePath,ownerUid)!==release.binarySha256
    ||verifiedUpgradeDigest(path.join(path.dirname(next.expectedExecutablePath),'cloudflared'),ownerUid)!==release.cloudflaredSha256)
    fail('RC012_LINUX_TUNNEL_UPGRADE_BINARY_UNTRUSTED');
  return next;
}

function replacePinBytes({directory,ownerUid,expected,bytes,nowMs,expectedDirectory}){
  const dest=path.join(directory,FILE);
  const check=()=>readPinSnapshot({directory,ownerUid,nowMs,expectedDirectory}).bytes.equals(expected);
  if(!check())fail('RC012_LINUX_PACKAGED_TUNNEL_PIN_CHANGED');
  const temp=path.join(directory,'.rc012-packaged-pin-'+randomBytes(12).toString('hex'));
  let fd;
  try{
    fd=fs.openSync(temp,fs.constants.O_WRONLY|fs.constants.O_CREAT
      |fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);
    fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
    if(!check())fail('RC012_LINUX_PACKAGED_TUNNEL_PIN_CHANGED');
    safeDirectory(directory,ownerUid,expectedDirectory);
    fs.renameSync(temp,dest);
    const parent=fs.openSync(directory,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);
    try{
      const st=fs.fstatSync(parent);
      if(st.dev!==expectedDirectory.dev||st.ino!==expectedDirectory.ino)
        fail('RC012_LINUX_OWNER_TRUST_DIRECTORY_CHANGED');
      fs.fsyncSync(parent);
    }finally{fs.closeSync(parent);}
    if(!readPinSnapshot({directory,ownerUid,nowMs,expectedDirectory}).bytes.equals(bytes))
      fail('RC012_LINUX_OWNER_TRUST_READBACK_MISMATCH');
  }finally{
    if(fd!==undefined)fs.closeSync(fd);
    // Never remove a temporary pathname from a substituted directory.
    safeDirectory(directory,ownerUid,expectedDirectory);
    if(fs.existsSync(temp))fs.unlinkSync(temp);
  }
}
export async function migrateLinuxPackagedTunnelPin(options={}){
  return migrateLinuxTunnelPinWithPlan(options,planLinuxPackagedTunnelPinMigration,
    'owner-tunnel-trust.before-packaged-executable.json');
}
export async function migrateLinuxLegacyEmadProfileRebind(options={}){
  const expected=normalizeLinuxOwnerTunnelPin(
    options.expectedOld,{nowMs:options.nowMs??Date.now()});
  const plan=args=>{
    if(JSON.stringify(args.old)!==JSON.stringify(expected))
      fail('RC012_LINUX_LEGACY_EMAD_PREVIOUS_PIN_CHANGED');
    return planLinuxLegacyEmadProfileRebind(args);
  };
  return migrateLinuxTunnelPinWithPlan(options,plan,
    'owner-tunnel-trust.before-legacy-emad-profile-rebind.json',
    verifyLinuxLegacyEmadProfileRebindFiles);
}
export async function migrateLinuxOfficialTunnelPinUpgrade(options={}){
  const expected=normalizeLinuxOwnerTunnelPin(options.expectedOld,{nowMs:options.nowMs??Date.now()});
  const plan=args=>{
    if(JSON.stringify(args.old)!==JSON.stringify(expected))
      fail('RC012_LINUX_TUNNEL_UPGRADE_PREVIOUS_PIN_CHANGED');
    return planLinuxOfficialTunnelPinUpgrade(args);
  };
  return migrateLinuxTunnelPinWithPlan(options,plan,
    'owner-tunnel-trust.before-official-binary-upgrade.json',verifyLinuxOfficialTunnelPinUpgradeFiles);
}
async function migrateLinuxTunnelPinWithPlan({
  directory,record,authorizeOwner,verifyCurrent,ownerUid=process.getuid?.(),nowMs=Date.now()
}={},plan,backupName,verifyFiles){
  if(typeof authorizeOwner!=='function'||typeof verifyCurrent!=='function')
    fail('RC012_LINUX_OWNER_TRUST_ENROLLMENT_REQUIRED');
  const original=readPinSnapshot({directory,ownerUid,nowMs});
  const expectedDirectory=original.directoryIdentity;
  const snapshot=()=>readPinSnapshot({directory,ownerUid,nowMs,expectedDirectory});
  const next=plan({old:original.record,observed:record,nowMs});
  const verifyBinaryFiles=()=>{if(verifyFiles)verifyFiles({old:original.record,observed:next,ownerUid,nowMs});};
  verifyBinaryFiles();
  const unchanged=()=>snapshot().bytes.equals(original.bytes);
  if(await authorizeOwner(next)!==true)fail('RC012_LINUX_OWNER_TRUST_CONSENT_REQUIRED');
  if(!unchanged()||await verifyCurrent(next)!==true||!unchanged())
    fail('RC012_LINUX_OWNER_TRUST_CHANGED_DURING_CONSENT');
  verifyBinaryFiles();
  safeDirectory(directory,ownerUid,expectedDirectory);
  const backup=path.join(directory,backupName);
  let fd;
  try{
    fd=fs.openSync(backup,fs.constants.O_WRONLY|fs.constants.O_CREAT
      |fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);
    fs.writeFileSync(fd,original.bytes);fs.fsyncSync(fd);
  }catch(error){
    if(error.code!=='EEXIST')throw error;
    const st=fs.lstatSync(backup,{bigint:true});
    if(!st.isFile()||st.isSymbolicLink()||st.uid!==BigInt(ownerUid)||st.nlink!==1n
      ||(st.mode&0o077n)!==0n||st.size!==BigInt(original.bytes.length))
      fail('RC012_LINUX_PACKAGED_TUNNEL_PIN_BACKUP_CONFLICT');
    const previous=readPinnedFileSync(backup,original.bytes.length,st,
      'RC012_LINUX_PACKAGED_TUNNEL_PIN_BACKUP_CONFLICT');
    if(!previous.equals(original.bytes))
      fail('RC012_LINUX_PACKAGED_TUNNEL_PIN_BACKUP_CONFLICT');
  }finally{if(fd!==undefined)fs.closeSync(fd);}
  safeDirectory(directory,ownerUid,expectedDirectory);
  const parent=fs.openSync(directory,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);
  try{
    const st=fs.fstatSync(parent);
    if(st.dev!==expectedDirectory.dev||st.ino!==expectedDirectory.ino)
      fail('RC012_LINUX_OWNER_TRUST_DIRECTORY_CHANGED');
    fs.fsyncSync(parent);
  }finally{fs.closeSync(parent);}
  const bytes=Buffer.from(JSON.stringify(next)+'\n');
  try{
    replacePinBytes({directory,ownerUid,expected:original.bytes,bytes,nowMs,expectedDirectory});
    if(await verifyCurrent(next)!==true
      ||!snapshot().bytes.equals(bytes))
      fail('RC012_LINUX_OWNER_TRUST_CHANGED_DURING_CONSENT');
    verifyBinaryFiles();
    if(!snapshot().bytes.equals(bytes))fail('RC012_LINUX_OWNER_TRUST_CHANGED_DURING_CONSENT');
  }catch(error){
    const current=snapshot().bytes;
    if(current.equals(bytes))
      replacePinBytes({directory,ownerUid,expected:bytes,bytes:original.bytes,nowMs,expectedDirectory});
    else if(!current.equals(original.bytes))fail('RC012_LINUX_PACKAGED_TUNNEL_PIN_ROLLBACK_CONFLICT');
    throw error;
  }
  return Object.freeze({record:next,reused:false,ownerConsentRequested:true,backupCreated:true});
}

// Native profile-to-private-pair directory selection shared by provisioning,
// the opt-in Core bootstrap and isolated QA. The historical "default" pair
// is usable for a named owner profile ONLY when its verified owner-private
// enrollment PIN binds exactly that profile. Never follow a dangling alias.
const OWNER_PROFILE=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
export function resolvePinnedOwnerTunnelDirectory({
  home,profile,ownerUid=process.getuid?.()
}={}){
  if(process.platform!=='linux'||typeof home!=='string'||!path.isAbsolute(home)
    ||typeof profile!=='string'||!OWNER_PROFILE.test(profile)
    ||profile==='.'||profile==='..'
    ||!Number.isSafeInteger(ownerUid)||ownerUid<1)
    fail('RC012_WORKER_KEY_OWNER_ARGS_REQUIRED');
  const root=path.resolve(home,'.config','chatgpt-remote-commander','private-pair');
  const component=profile==='chatgpt-remote-commander'?'default':profile;
  const named=path.resolve(root,component);
  if(!named.startsWith(root+path.sep))
    fail('RC012_WORKER_KEY_OWNER_ARGS_REQUIRED');
  let namedPresent=false;
  try{fs.lstatSync(named);namedPresent=true;}
  catch(error){if(error.code!=='ENOENT')throw error;}
  if(namedPresent)return named;
  const fallback=path.join(root,'default');
  let fallbackPresent=false;
  try{fs.lstatSync(fallback);fallbackPresent=true;}
  catch(error){if(error.code!=='ENOENT')throw error;}
  if(!fallbackPresent)return named;
  const pin=readLinuxOwnerTunnelPin({directory:fallback,ownerUid});
  if(pin.profileId!==profile)
    fail('RC012_WORKER_KEY_PINNED_TUNNEL_REQUIRED');
  return fallback;
}

export async function enrollLinuxOwnerTunnelPin({
  directory,record,authorizeOwner,verifyCurrent,
  ownerUid=process.getuid?.(),nowMs=Date.now()
}={}){
  if(!Number.isSafeInteger(ownerUid)||ownerUid<0
    ||typeof authorizeOwner!=='function'||typeof verifyCurrent!=='function')
    fail('RC012_LINUX_OWNER_TRUST_ENROLLMENT_REQUIRED');
  const normalized=normalizeLinuxOwnerTunnelPin(record,{nowMs});
  const expectedDirectory=safeDirectory(directory,ownerUid);
  const dest=path.join(directory,FILE);
  if(fs.existsSync(dest)){
    const existing=readLinuxOwnerTunnelPin({directory,ownerUid,nowMs,expectedDirectory});
    if(JSON.stringify(existing)!==JSON.stringify(normalized))
      fail('RC012_LINUX_OWNER_TRUST_ALREADY_ENROLLED');
    return Object.freeze({record:existing,reused:true,ownerConsentRequested:false});
  }
  // Consent must be a visible, real native owner authorization in production,
  // not a command-line flag. Caller enforces unchanged owner/pid/health epoch.
  if(await authorizeOwner(normalized)!==true)
    fail('RC012_LINUX_OWNER_TRUST_CONSENT_REQUIRED');
  safeDirectory(directory,ownerUid,expectedDirectory);
  if(await verifyCurrent(normalized)!==true)
    fail('RC012_LINUX_OWNER_TRUST_CHANGED_DURING_CONSENT');
  safeDirectory(directory,ownerUid,expectedDirectory);
  const blob=JSON.stringify(normalized)+'\n';
  if(Buffer.byteLength(blob)>4096)fail('RC012_LINUX_OWNER_TRUST_FILE_BOUNDS');
  // Hold the consent-checked directory inode through creation, readback
  // and any failure cleanup. A replaced pathname cannot redirect this write.
  let parent,fd,createdIdentity,pinnedDest;
  try{
    parent=fs.openSync(directory,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY
      |fs.constants.O_NOFOLLOW|(fs.constants.O_NONBLOCK??0));
    const pinned=fs.fstatSync(parent);
    if(!pinned.isDirectory()||pinned.uid!==ownerUid||(pinned.mode&0o077)!==0
      ||pinned.dev!==expectedDirectory.dev||pinned.ino!==expectedDirectory.ino)
      fail('RC012_LINUX_OWNER_TRUST_DIRECTORY_CHANGED');
    safeDirectory(directory,ownerUid,expectedDirectory);
    pinnedDest=path.join('/proc/self/fd',String(parent),FILE);
    fd=fs.openSync(pinnedDest,fs.constants.O_WRONLY|fs.constants.O_CREAT
      |fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);
    createdIdentity=fs.fstatSync(fd);
    fs.writeFileSync(fd,blob,{encoding:'utf8'});
    fs.fsyncSync(fd);
    fs.closeSync(fd);fd=undefined;
    fs.fsyncSync(parent);
    const reread=readLinuxOwnerTunnelPin({directory,ownerUid,nowMs,expectedDirectory});
    if(JSON.stringify(reread)!==JSON.stringify(normalized))
      fail('RC012_LINUX_OWNER_TRUST_READBACK_MISMATCH');
    return Object.freeze({record:reread,reused:false,ownerConsentRequested:true});
  }catch(error){
    if(fd!==undefined){try{fs.closeSync(fd);}catch{}fd=undefined;}
    if(createdIdentity&&pinnedDest){
      try{
        const current=fs.lstatSync(pinnedDest);
        if(current.dev===createdIdentity.dev&&current.ino===createdIdentity.ino){
          fs.unlinkSync(pinnedDest);
          fs.fsyncSync(parent);
        }
      }catch{}
    }
    throw error;
  }finally{if(parent!==undefined)fs.closeSync(parent);}
}

/**
 * Actual production-bootstrap identity source for an already owner-enrolled
 * private Linux Tunnel. An approved static file pins binary/profile/owner,
 * while the current OS process, PID epoch, health socket and control-plane
 * poll authenticate the one *current* Tunnel instance at runtime.
 *
 * Does not enroll or authorize a tool. A Tunnel restart invalidates the
 * instance epoch until a trusted Core bootstrap reinitializes J01 bindings.
 */
export async function createPinnedLinuxPrivateTunnelIdentity({
  directory,resolveOwnerSidHash,now=Date.now
}={}){
  if(typeof resolveOwnerSidHash!=='function'||typeof now!=='function')
    fail('RC012_LINUX_OWNER_TRUST_BOOTSTRAP_REQUIRED');
  const initial=readPinSnapshot({directory,nowMs:now()});
  const pin=initial.record,expectedDirectory=initial.directoryIdentity;
  const requireSamePin=()=>{
    const current=readPinSnapshot({directory,nowMs:now(),expectedDirectory});
    if(!current.bytes.equals(initial.bytes))
      fail('RC012_LINUX_OWNER_TRUST_PIN_CHANGED');
  };
  const ownerBefore=await resolveOwnerSidHash();
  if(ownerBefore!==pin.ownerSidHash)
    fail('RC012_LINUX_OWNER_TRUST_CURRENT_OWNER_MISMATCH');
  requireSamePin();
  const params={
    profileId:pin.profileId,
    expectedExecutablePath:pin.expectedExecutablePath,
    expectedExecutableSha256:pin.expectedExecutableSha256,
    resolveOwnerSidHash,now
  };
  const observer=createLinuxTunnelClientObserver({
    ...params,healthPort:pin.healthPort
  });
  const native=createNativeTunnelAttestor({
    hostId:pin.hostId,...params,
    resolveOwnedTunnelProcess:observer.resolveOwnedTunnelProcess,
    probeTunnelHealth:observer.probeTunnelHealth
  });
  const first=await native.resolveTransportIdentity();
  if(first.ownerSidHash!==pin.ownerSidHash||first.authenticated!==true)
    fail('RC012_LINUX_OWNER_TRUST_NATIVE_TUNNEL_MISMATCH');
  requireSamePin();
  const expectedTunnelIdHash=first.tunnelIdHash;
  return Object.freeze({
    source:'owner-enrolled-linux-private-tunnel',
    hostId:pin.hostId,profileId:pin.profileId,
    expectedOwnerSidHash:pin.ownerSidHash,
    expectedClientLeafDerSha256:pin.expectedClientLeafDerSha256,
    expectedTunnelIdHash,
    async resolveTransportIdentity(){
      requireSamePin();
      if(await resolveOwnerSidHash()!==pin.ownerSidHash)
        fail('RC012_LINUX_OWNER_TRUST_CURRENT_OWNER_MISMATCH');
      requireSamePin();
      const observed=await native.resolveTransportIdentity();
      requireSamePin();
      if(observed.tunnelIdHash!==expectedTunnelIdHash
        ||observed.ownerSidHash!==pin.ownerSidHash)
        fail('RC012_LINUX_OWNER_TRUST_TUNNEL_INSTANCE_CHANGED');
      return observed;
    }
  });
}
