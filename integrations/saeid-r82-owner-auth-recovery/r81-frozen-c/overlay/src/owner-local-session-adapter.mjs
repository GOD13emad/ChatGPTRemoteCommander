import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import cp from 'node:child_process';

// Owner-local readiness is not the interactive UI's RAM-only authentication.
// Fixed default-Windows paths only; an unsupported layout fails closed.
function localUnavailable(code) {
  return {schema:'RC_LOCAL_OWNER_READINESS_V1',state:'UNAVAILABLE',code,
    accountAuthenticationKnown:false,projectAuthorization:false,
    interactiveNativeUiRequired:true,automaticRetryAllowed:false};
}
function localStrictJson(text,max) {
  if(Buffer.byteLength(text,'utf8')>max)throw new Error('LOCAL_READINESS_BYTE_BOUND');
  let compact='',quoted=false,escape=false;
  for(const c of text.trim()){
    if(quoted){compact+=c;if(escape)escape=false;else if(c==='\\')escape=true;else if(c==='"')quoted=false;}
    else if(c==='"'){quoted=true;compact+=c;}else if(!/\s/u.test(c))compact+=c;
  }
  const value=JSON.parse(text);
  // Native/public policy uses canonical primitive JSON; duplicate keys cannot
  // survive this exact round trip. Noncanonical encodings fail closed too.
  if(JSON.stringify(value)!==compact)throw new Error('LOCAL_READINESS_DUPLICATE_OR_NONCANONICAL_JSON');
  return value;
}
function localNoLinks(file) {
  let here=file;
  for(;;){const s=fs.lstatSync(here);if(s.isSymbolicLink())throw new Error('LOCAL_READINESS_REPARSE');const parent=path.win32.dirname(here);if(parent===here)break;here=parent;}
}
export async function readOwnerLocalReadiness() {
  if(process.platform!=='win32')return localUnavailable('WINDOWS_NATIVE_UI_REQUIRED');
  if((process.env.SystemRoot??'').toLowerCase()!=='c:\\windows'||(process.env.ProgramFiles??'').toLowerCase()!=='c:\\program files')return localUnavailable('NATIVE_KNOWN_FOLDER_LAYOUT_UNAVAILABLE');
  const exe='C:\\Program Files\\ChatGPTRemoteCommander\\owner-auth\\CommanderOwnerLocalSession.exe';
  const policy='C:\\ProgramData\\ChatGPTRemoteCommander\\owner-auth\\local-owner-session-policy.json';
  try{
    localNoLinks(exe);localNoLinks(policy);
    const p=localStrictJson(fs.readFileSync(policy,'utf8'),32768);
    if(p.schema!=='RC_LOCAL_OWNER_PROVIDER_POLICY_V1'||p.scope!=='no-project-selftest-only'||!/^[a-f0-9]{64}$/u.test(p.providerSha256??''))throw new Error('LOCAL_READINESS_POLICY');
    const stat=fs.statSync(exe);if(!stat.isFile()||stat.size>64*1024*1024)throw new Error('LOCAL_READINESS_IMAGE_BOUND');
    if(crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex')!==p.providerSha256)throw new Error('LOCAL_READINESS_IMAGE_PIN');
    const child=cp.spawn(exe,['--readiness'],{shell:false,windowsHide:true,cwd:'C:\\Windows\\System32',env:{SystemRoot:'C:\\Windows',WINDIR:'C:\\Windows',SystemDrive:'C:',PATH:'C:\\Windows\\System32'},stdio:['ignore','pipe','pipe']});
    let output='',error='',done=false;
    return await new Promise(resolve=>{
      const finish=value=>{if(done)return;done=true;clearTimeout(timer);child.stdout.destroy();child.stderr.destroy();child.unref();resolve(value);};
      // A readiness timeout is observation uncertainty, never a new consent,
      // retry, project action or PID-based/process-tree termination.
      const timer=setTimeout(()=>{child.unref();finish(localUnavailable('NATIVE_READINESS_OUTCOME_UNCERTAIN'));},8000);
      child.stdout.on('data',b=>{output+=b.toString('utf8');if(Buffer.byteLength(output)>8192){child.stdout.destroy();finish(localUnavailable('NATIVE_READINESS_OUTPUT_BOUND'));}});
      child.stderr.on('data',b=>{error+=b.toString('utf8');if(Buffer.byteLength(error)>8192){child.stderr.destroy();finish(localUnavailable('NATIVE_READINESS_ERROR_BOUND'));}});
      child.on('error',()=>finish(localUnavailable('NATIVE_READINESS_START_UNCERTAIN')));
      child.on('close',code=>{
        if(code!==0||error.length!==0)return finish(localUnavailable('NATIVE_READINESS_UNAVAILABLE'));
        try{const s=localStrictJson(output.trim(),8192);const fields=['schema','state','ownerSessionMatched','nativeProviderImagePin','enrollmentPolicyFingerprint','accountAuthenticationKnown','projectAuthorization','consentStarted'];if(Object.keys(s).sort().join('|')!==fields.sort().join('|')||s.schema!=='RC_LOCAL_OWNER_READINESS_V1'||s.state!=='ENROLLED_LOCKED'||s.ownerSessionMatched!==true||s.nativeProviderImagePin!==p.providerSha256||s.enrollmentPolicyFingerprint!==crypto.createHash('sha256').update(fs.readFileSync(policy)).digest('hex')||s.accountAuthenticationKnown!==false||s.projectAuthorization!==false||s.consentStarted!==false)throw new Error('LOCAL_READINESS_RESPONSE');finish({...s,interactiveNativeUiRequired:true,automaticRetryAllowed:false});}catch{finish(localUnavailable('NATIVE_READINESS_RESPONSE_INVALID'));}
      });
    });
  }catch{return localUnavailable('NATIVE_READINESS_NOT_ADMITTED');}
}
