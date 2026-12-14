// One-shot local NSIS IPC mechanism. This is NOT an authorization source:
// native-transaction must authenticate the owner, independent package pair,
// exact journal and protected Task preimages BEFORE calling this adapter.
// A standalone NSIS installer gets no pipe and remains fail-closed.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import {randomBytes} from 'node:crypto';
import {hashBoundNativeCandidate} from './signed-native-provenance.mjs';

const SHA=/^[a-f0-9]{64}$/;
const fail=code=>{throw Object.assign(new Error(code),{code});};
const SAME_SNAPSHOT=(a,b)=>a.dev===b.dev&&a.ino===b.ino&&
  a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs;

export async function withWindowsOwnerNsisHandoff({
  artifact,plan,ownerApproval,launch
}={}){
  if(process.platform!=='win32')
    fail('RC012_NSIS_OWNER_HANDOFF_WINDOWS_REQUIRED');
  if(!artifact||!path.win32.isAbsolute(artifact.path)
    ||typeof artifact.sha256!=='string'||!SHA.test(artifact.sha256)
    ||!plan||!SHA.test(plan.transactionId)
    ||plan.installationKind!=='upgrade'
    ||!['apply','rollback'].includes(plan.ownerApprovedAction)
    ||ownerApproval?.kind!=='native-owner-install-approval'
    ||ownerApproval.transactionId!==plan.transactionId
    ||ownerApproval.approved!==true
    ||typeof launch!=='function')
    fail('RC012_NSIS_OWNER_HANDOFF_APPROVAL_REQUIRED');

  const initial=hashBoundNativeCandidate(artifact.path);
  if(initial.sha256!==artifact.sha256)
    fail('RC012_NSIS_OWNER_HANDOFF_CANDIDATE_MISMATCH');
  const pipeName='rc012-native-nsis-'+randomBytes(24).toString('hex');
  const nonce=randomBytes(32).toString('hex');
  const pathName='\\\\.\\pipe\\'+pipeName;
  let used=false,admitted=false,active=null;
  const server=net.createServer(socket=>{
    if(used){socket.destroy();return;}
    used=true;active=socket;
    let data='';
    socket.setTimeout(15000,()=>socket.destroy());
    socket.on('data',bytes=>{
      if(admitted)return;
      data+=bytes.toString('utf8');
      if(data.length>256){socket.destroy();return;}
      const end=data.indexOf('\n');
      if(end<0)return;
      // PowerShell 5.1 StreamWriter emits CRLF; Node clients emit LF.
      // Accept those exact two spellings only, never arbitrary suffixes.
      const requested='RC012_NATIVE_NSIS_REQUEST_V1 '+nonce;
      if(data!==requested+'\n'&&data!==requested+'\r\n'){
        socket.destroy();return;
      }
      try{
        const fresh=hashBoundNativeCandidate(artifact.path,initial.snapshot);
        if(fresh.sha256!==artifact.sha256
          ||!SAME_SNAPSHOT(initial.snapshot,fresh.snapshot))
          fail('RC012_NSIS_OWNER_HANDOFF_CANDIDATE_DRIFT');
        admitted=true;
        socket.end('RC012_NATIVE_NSIS_ADMIT_V1 '+nonce+'\n');
      }catch{socket.destroy();}
    });
    socket.on('error',()=>{});
  });
  let listening=false;
  try{
    await new Promise((resolve,reject)=>{
      server.once('error',reject);
      server.listen({path:pathName,readableAll:false,writableAll:false},()=>{
        server.removeListener('error',reject);resolve();
      });
    });
    listening=true;
    // These two values are process-local, unpredictable and short-lived.
    // Do not write them to a registry, journal, log, or installer argument.
    const env=Object.freeze({
      RC012_NATIVE_NSIS_PIPE:pipeName,
      RC012_NATIVE_NSIS_NONCE:nonce
    });
    const result=await launch(env);
    if(result!=='NATIVE_NSIS_EXIT_ZERO'||!admitted)
      fail('RC012_NSIS_OWNER_HANDOFF_UNVERIFIED');
    return Object.freeze({packageHandoffVerified:true,ownerTaskMutated:false,
      standaloneInstallerAuthorized:false,receiptPersisted:false});
  }finally{
    if(active)active.destroy();
    if(listening)server.close();
  }
}
