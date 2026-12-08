import fs from 'node:fs';
import os from 'node:os';

// Leave room for Chromium's native private socket directory and SingletonSocket.
// A conservative byte budget, not a platform-wide filesystem path limit.
const SOCKET_TEMP_BUDGET=60;
export function prepareOwnedChromiumTemp({platform=process.platform,isolated,headless,
 tmpdir=os.tmpdir(),env=process.env}={}){
 if(platform!=='linux'||isolated!==true||headless!==true||
    Buffer.byteLength(tmpdir)<=SOCKET_TEMP_BUDGET)
   return {env,policy:'INHERITED',release(){}};
 // This is a new per-launch private directory, not the owner's browser or
 // temp directory. Keep the parent process environment and browser sandbox.
 const root=fs.lstatSync('/tmp');
 if(!root.isDirectory()||root.uid!==0||(root.mode&0o1000)!==0o1000)
   throw Error('BROWSER_PRIVATE_TEMP_UNAVAILABLE');
 const dir=fs.mkdtempSync('/tmp/rcb-');
 const identity=fs.lstatSync(dir);
 if(!identity.isDirectory()||identity.uid!==process.getuid()||(identity.mode&0o777)!==0o700)
   throw Error('BROWSER_PRIVATE_TEMP_UNAVAILABLE');
 let released=false;
 const release=()=>{
  if(released)return;
  let current;
  try{current=fs.lstatSync(dir);}
  catch(e){
   // A missing pathname is not evidence that the recorded directory was
   // removed; it may have been renamed. Retain the cleanup obligation.
   if(e.code==='ENOENT')throw Error('BROWSER_PRIVATE_TEMP_CLEANUP_UNCONFIRMED');
   throw e;
  }
  if(!current.isDirectory()||current.uid!==identity.uid||
     current.dev!==identity.dev||current.ino!==identity.ino)
   throw Error('BROWSER_PRIVATE_TEMP_IDENTITY_CHANGED');
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:2,retryDelay:50});
  released=true;
 };
 return {env:{...env,TMPDIR:dir},policy:'PRIVATE_SHORT_TEMP',release};
}
