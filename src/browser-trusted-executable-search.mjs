import fs from 'node:fs';
import path from 'node:path';

// Automatic discovery is not executable authorization. Never search ambient
// PATH here: a transient/mutated PATH must not choose a program to launch.
// Windows browsers use the explicit vendor/owner locations already checked by
// the callers; explicit owner-pinned paths remain a separate opt-in.
const NAMES=new Set([
  'firefox','firefox.exe','geckodriver','geckodriver.exe',
  'google-chrome','chromium','brave-browser','msedge'
]);
const POSIX_SYSTEM_BINS=Object.freeze([
  '/usr/bin','/usr/local/bin','/bin','/snap/bin','/opt/homebrew/bin'
]);

export function findTrustedSystemBrowserExecutable(name){
  if(typeof name!=='string'||!NAMES.has(name)||process.platform==='win32')
    return null;
  for(const directory of POSIX_SYSTEM_BINS){
    try{
      const parent=fs.lstatSync(directory);
      if(!parent.isDirectory()||parent.isSymbolicLink()||(parent.mode&0o002)!==0)
        continue;
      const full=path.join(directory,name);
      if(fs.statSync(full).isFile())return full;
    }catch{}
  }
  return null;
}