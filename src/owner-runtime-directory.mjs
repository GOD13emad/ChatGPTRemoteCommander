// Read-only Linux session hint. An environment variable is never owner proof.
// A caller can rename XDG_RUNTIME_DIR, but cannot change the current OS UID
// or the native owner/mode of the /run/user/<uid> runtime directory.
import fs from 'node:fs/promises';

export async function verifiedLinuxOwnerRuntimeDirectory(env=process.env){
  const uid=process.getuid?.();
  if(!Number.isSafeInteger(uid)||uid<1)return false;
  const dir='/run/user/'+uid;
  if(env?.XDG_RUNTIME_DIR!==dir)return false;
  try{
    const st=await fs.lstat(dir);
    if(!st.isDirectory()||st.isSymbolicLink()||st.uid!==uid||
       (st.mode&0o077)!==0)return false;
    return await fs.realpath(dir)===dir;
  }catch{return false;}
}
