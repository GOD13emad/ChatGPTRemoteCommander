import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {safeFile} from '../tools/universal-install/native-production-pilot-native-effects-windows.mjs';

test('owner Pilot reads only the file bound to its full inspected snapshot',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'rc012-pilot-read-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const selected=path.join(root,'selected.json');
  const replacement=path.join(root,'replacement.json');
  const saved=path.join(root,'saved.json');
  fs.writeFileSync(selected,'trusted-bytes',{mode:0o600});
  fs.writeFileSync(replacement,'untrusted-new',{mode:0o600});
  assert.equal(safeFile(selected).toString(),'trusted-bytes');
  assert.throws(()=>safeFile(selected,{min:100}),{code:'RC012_PILOT_NATIVE_FILE_UNTRUSTED'});
  assert.throws(()=>safeFile(selected,{max:4}),{code:'RC012_PILOT_NATIVE_FILE_UNTRUSTED'});
  const original=fs.lstatSync;
  const originalReadFile=fs.readFileSync;
  const originalRead=fs.readSync;
  let bytesReadAfterSwap=0;
  let unpinnedRead=false;
  let swapped=false;
  try{
    fs.lstatSync=function(file,...args){
      const st=original(file,...args);
      if(file===selected&&!swapped){
        swapped=true;
        fs.renameSync(selected,saved);
        fs.renameSync(replacement,selected);
      }
      return st;
    };
    fs.readFileSync=function(file,...args){
      if(file===selected&&swapped)unpinnedRead=true;
      return originalReadFile(file,...args);
    };
    fs.readSync=function(...args){
      const n=originalRead(...args);
      if(swapped)bytesReadAfterSwap+=n;
      return n;
    };
    assert.throws(()=>safeFile(selected),{code:'RC012_PILOT_NATIVE_FILE_CHANGED'});
    assert.equal(swapped,true);
    assert.equal(unpinnedRead,false,'never read a replacement pathname');
    assert.equal(bytesReadAfterSwap,0,'deny substituted inode before reading bytes');
  }finally{fs.lstatSync=original;fs.readFileSync=originalReadFile;fs.readSync=originalRead;}
});
