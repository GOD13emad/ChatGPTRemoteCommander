'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {trustedOwnerText}=require('../packaging/unified/owner-recovery-inspector.cjs');

test('owner recovery reads only the pinned inode and rejects path replacement before returning',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'rc012-recovery-pinned-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const selected=path.join(root,'selected.txt');
 const replacement=path.join(root,'replacement.txt');
 const saved=path.join(root,'saved.txt');
 fs.writeFileSync(selected,'original-trusted-content',{mode:0o600});
 fs.writeFileSync(replacement,'replacement-untrusted-content',{mode:0o600});
 assert.equal(trustedOwnerText(selected),'original-trusted-content');
 const originalLstat=fs.lstatSync,originalRead=fs.readSync;
 let swapped=false,readAfterSwap=0,readBytesAfterSwap=Buffer.alloc(0);
 try{
  fs.lstatSync=function(file,...args){
    const st=originalLstat(file,...args);
    if(file===selected&&!swapped){
      swapped=true;
      fs.renameSync(selected,saved);
      fs.renameSync(replacement,selected);
    }
    return st;
  };
  fs.readSync=function(fd,buffer,offset,length,position){
   const count=originalRead(fd,buffer,offset,length,position);
   if(swapped&&count>0){
    readAfterSwap+=count;
    readBytesAfterSwap=Buffer.concat([readBytesAfterSwap,buffer.subarray(offset,offset+count)]);
   }
    return count;
  };
  assert.throws(()=>trustedOwnerText(selected),/READ_ONLY_OWNER_FILE_UNTRUSTED/);
  assert.equal(swapped,true);
  assert.equal(readAfterSwap,Buffer.byteLength('original-trusted-content'));
  assert.equal(readBytesAfterSwap.toString('utf8'),'original-trusted-content',
   'an open descriptor may expose only the already-pinned original inode');
  assert.notEqual(readBytesAfterSwap.toString('utf8'),'replacement-untrusted-content');
 }finally{
  fs.lstatSync=originalLstat;fs.readSync=originalRead;
 }
});
