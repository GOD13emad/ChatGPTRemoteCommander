'use strict';
// Read-only diagnostic for a disconnected Native Owner; never authorizes grants,
// modifies owner profiles, or manufactures a source-pinned recovery transaction.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const HEAD=/^[a-f0-9]{40}$/;
const SCHEMA='rc012-owner-native-recovery-readiness-v1';
const MAX_FILE_BYTES=65536;
function response(codes){
 const blocked=[...new Set(codes)];
 return Object.freeze({schema:SCHEMA,status:'NOT_READY',readOnly:true,
  blockers:Object.freeze(blocked),nativeOwnerBound:false,workerActive:false,
  canaryAllowed:false,ownerApprovalGranted:false,releaseProvenanceVerified:false,
  rollbackQualified:false,autoInstallAuthorized:false,configurationModified:false,
  nativeTaskStarted:false,mainChatCutover:false});
}
function classifyOwnerNativeRecovery({manifestHead,configText,pilotLauncherText,canaryRollbackText}={}){
 if(!HEAD.test(manifestHead??''))return response(['INSTALLED_SOURCE_UNVERIFIED']);
 let native;
 try{
  const config=JSON.parse(configText);
  native=config?.nativeOwnerService;
 }catch{return response(['OWNER_CONFIG_UNVERIFIED']);}
 const issues=[];
 if(native?.schema!=='rc012-windows-owner-canary-v1'||
    !HEAD.test(native.sourceHead??''))issues.push('OWNER_CONFIG_UNVERIFIED');
 else if(native.sourceHead!==manifestHead)issues.push('CANARY_SOURCE_PIN_MISMATCH');
 // A retained File.Replace backup is unresolved effect evidence, not a baseline.
 if(canaryRollbackText!==undefined){
  let older;
  try{older=JSON.parse(canaryRollbackText)?.nativeOwnerService?.sourceHead;}
  catch{}
  if(!HEAD.test(older??'')||!HEAD.test(native?.sourceHead??'')
    ||older===native.sourceHead
    ||configText.replace(native.sourceHead,older)!==canaryRollbackText)
    issues.push('CANARY_ROLLBACK_PREIMAGE_UNVERIFIED');
  else issues.push('CANARY_ROLLBACK_PREIMAGE_UNRESOLVED');
 }
 if(typeof pilotLauncherText!=='string'||pilotLauncherText.length>MAX_FILE_BYTES)
  issues.push('PRODUCTION_PILOT_LAUNCHER_UNVERIFIED');
 else{
  const match=/^\s*\$wantHead='([a-f0-9]{40})'\s*$/m.exec(pilotLauncherText);
  if(!match)issues.push('PRODUCTION_PILOT_LAUNCHER_UNVERIFIED');
  else if(match[1]!==manifestHead)issues.push('PRODUCTION_PILOT_SOURCE_PIN_MISMATCH');
 }
 issues.push('NATIVE_OWNER_CHANNEL_UNAVAILABLE');
 return response(issues);
}
const sameSnapshot=(a,b)=>a&&b&&a.dev===b.dev&&a.ino===b.ino
 &&a.uid===b.uid&&a.gid===b.gid&&a.mode===b.mode
 &&a.nlink===b.nlink&&a.size===b.size
 &&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs;
const sameDirectoryIdentity=(a,b)=>a&&b&&a.dev===b.dev&&a.ino===b.ino
 &&a.uid===b.uid&&a.gid===b.gid&&a.mode===b.mode&&a.nlink===b.nlink;
function trustedOwnerText(file){
 const deny=()=>{throw Error('READ_ONLY_OWNER_FILE_UNTRUSTED');};
 const parents=[];
 for(let parent=path.win32.dirname(file);parent&&parent!==path.win32.dirname(parent);
     parent=path.win32.dirname(parent)){
  const st=fs.lstatSync(parent,{bigint:true,throwIfNoEntry:false});
  if(!st?.isDirectory()||st.isSymbolicLink())deny();
  parents.push({parent,st});
 }
 const flags=fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0)
   |(fs.constants.O_NONBLOCK??0);
 let fd,bytes;
 try{
  fd=fs.openSync(file,flags);
  const opened=fs.fstatSync(fd,{bigint:true});
  if(!opened.isFile()||opened.nlink!==1n||opened.size<2n
    ||opened.size>BigInt(MAX_FILE_BYTES)
    ||!sameSnapshot(opened,fs.lstatSync(file,{bigint:true})))deny();
  for(const entry of parents){
    const st=fs.lstatSync(entry.parent,{bigint:true,throwIfNoEntry:false});
    if(!st?.isDirectory()||st.isSymbolicLink()||!sameDirectoryIdentity(entry.st,st))deny();
  }
  bytes=Buffer.alloc(Number(opened.size));
  for(let offset=0;offset<bytes.length;){
    const count=fs.readSync(fd,bytes,offset,bytes.length-offset,offset);
    if(count===0)deny();
    offset+=count;
  }
  if(!sameSnapshot(opened,fs.fstatSync(fd,{bigint:true}))
    ||!sameSnapshot(opened,fs.lstatSync(file,{bigint:true})))deny();
  for(const entry of parents){
    const st=fs.lstatSync(entry.parent,{bigint:true});
    if(!st.isDirectory()||st.isSymbolicLink()
      ||!sameDirectoryIdentity(entry.st,st))deny();
  }
  return bytes.toString('utf8');
 }finally{
  bytes?.fill(0);
  if(fd!==undefined)fs.closeSync(fd);
 }
}
function inspectOwnerNativeRecoveryReadOnly({platform=process.platform,packaged=false,
 coreRoot,validateCore}={}){
 if(platform!=='win32'||packaged!==true)return response(['PACKAGED_WINDOWS_REQUIRED']);
 if(typeof coreRoot!=='string'||!path.win32.isAbsolute(coreRoot)||
    typeof validateCore!=='function')return response(['INSTALLED_SOURCE_UNVERIFIED']);
 let manifest;
 try{manifest=validateCore(coreRoot)}catch{return response(['INSTALLED_SOURCE_UNVERIFIED'])}
 if(!HEAD.test(manifest?.head??''))return response(['INSTALLED_SOURCE_UNVERIFIED']);
 let home;
 try{home=os.userInfo().homedir}catch{return response(['OWNER_HOME_UNVERIFIED'])}
 if(typeof home!=='string'||!path.win32.isAbsolute(home))
  return response(['OWNER_HOME_UNVERIFIED']);
 const configFile=path.win32.join(home,'AppData','Roaming','ChatGPTRemoteCommander',
  'unified-profiles','default','config.json');
 const pilotFile=path.win32.join(home,'AppData','Roaming','ChatGPTRemoteCommander',
  'private-pair','default','production-launch','owner-production-launch.ps1');
 let configText,pilotLauncherText;
 try{configText=trustedOwnerText(configFile)}
 catch{return response(['OWNER_CONFIG_UNVERIFIED'])}
 try{pilotLauncherText=trustedOwnerText(pilotFile)}
 catch{return response(['PRODUCTION_PILOT_LAUNCHER_UNVERIFIED',
  'NATIVE_OWNER_CHANNEL_UNAVAILABLE'])}
 const backup=path.win32.join(path.win32.dirname(configFile),
  '.native-owner-source-pin.rollback');
 let canaryRollbackText;
 try{
  const present=fs.lstatSync(backup,{throwIfNoEntry:false});
  if(present)canaryRollbackText=trustedOwnerText(backup);
 }catch{return response(['CANARY_ROLLBACK_PREIMAGE_UNVERIFIED',
   'NATIVE_OWNER_CHANNEL_UNAVAILABLE'])}
 return classifyOwnerNativeRecovery({manifestHead:manifest.head,
   configText,pilotLauncherText,canaryRollbackText});
}
module.exports={classifyOwnerNativeRecovery,inspectOwnerNativeRecoveryReadOnly,trustedOwnerText};
