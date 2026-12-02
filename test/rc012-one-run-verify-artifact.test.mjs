import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {inspectGitTar,verifySourceRecord} from
  '../tools/rc012-one-run-verify-artifact.mjs';

const SHA='a'.repeat(40);
function git(dir,...args){
  const res=spawnSync('git',args,{cwd:dir,encoding:'utf8',timeout:12000});
  assert.equal(res.status,0,res.stderr||String(res.error));
  return res.stdout.trim();
}
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'rc012-proof-test-'));
  t.after(()=>{fs.rmSync(root,{recursive:true,force:true});});
  git(root,'init','-q');
  git(root,'config','user.name','RC012 QA');
  git(root,'config','user.email','qa@example.invalid');
  fs.mkdirSync(path.join(root,'src'));
  fs.writeFileSync(path.join(root,'src','server.mjs'),'console.log("fixture");\n');
  git(root,'add','.');
  git(root,'commit','-qm','single source fixture');
  const commit=git(root,'rev-parse','HEAD');
  const tree=git(root,'rev-parse','HEAD^{tree}');
  const tar=path.join(root,'test.tar');
  git(root,'archive','--format=tar','--output='+tar,'HEAD');
  const bytes=fs.readFileSync(tar);
  const record={schema:'rc012-one-run-preview/v1',
    repository:'GOD13emad/ChatGPTRemoteCommander',
    state:'CANDIDATE_PREPARED',mode:'NO_PROMOTE',
    releaseAllowed:false,remoteWritesAllowed:false,failureCode:null,
    baseSha:SHA,prs:[{number:816,sha:SHA,tree,action:'MERGE'}],
    gates:{windowsCI:'NOT_RUN',linuxCI:'NOT_RUN',codeQL:'NOT_RUN'},
    candidate:{commit,tree,name:'candidate-source.tar',
      archiveBytes:bytes.length,archiveSha256:createHash('sha256').update(bytes).digest('hex'),
      acceptance:'SOURCE_PREVIEW_ONLY'}};
  return {bytes,record,commit,tree};
}

test('reconstructs trusted archive identity from PAX commit, not names alone',t=>{
  const {bytes,record,commit,tree}=fixture(t);
  const contents=inspectGitTar(bytes);
  assert.equal(contents.commit,commit);
  assert.ok(contents.fileCount>=2);
  const proof=verifySourceRecord(record,bytes);
  assert.equal(proof.sourceTree,tree);
  assert.equal(proof.sourceCommit,commit);
  assert.equal(proof.state,'SOURCE_VERIFIED_ONLY');
  assert.equal(proof.releaseAllowed,false);
  assert.equal(proof.windowsCI,'NOT_RUN');
});

test('rejects tampered bytes, misleading gate status, and mismatched commit',t=>{
  const {bytes,record}=fixture(t);
  const changed=Buffer.from(bytes);
  changed[changed.length-1200]^=1;
  assert.throws(()=>verifySourceRecord(record,changed),/SOURCE_ARCHIVE_SHA256_MISMATCH/);
  assert.throws(()=>verifySourceRecord({...record,releaseAllowed:true},bytes),
    /SOURCE_MANIFEST_SCOPE_INVALID/);
  assert.throws(()=>verifySourceRecord({...record,gates:{windowsCI:'SUCCESS'}},bytes),
    /SOURCE_MANIFEST_GATE_FORGERY/);
  assert.throws(()=>verifySourceRecord({...record,candidate:{...record.candidate,commit:SHA}},bytes),
    /SOURCE_TAR_COMMIT_IDENTITY_MISMATCH/);
});

test('refuses traversal TAR members and unsupported link types before extraction',t=>{
  const {bytes}=fixture(t);
  for(const mode of ['traversal','link']){
    const altered=Buffer.from(bytes);
    // Git archive begins with one 512-byte global PAX header + its data block.
    const header=altered.subarray(1024,1536);
    assert.equal(String.fromCharCode(altered[156]),'g');
    if(mode==='traversal'){
      header.fill(0,0,100);
      header.write('../escaped',0,'ascii');
    }else{
      header[156]='2'.charCodeAt(0);
    }
    header.fill(32,148,156);
    let sum=0;
    for(const n of header)sum+=n;
    header.write(sum.toString(8).padStart(6,'0')+'\0 ',148,'ascii');
    assert.throws(()=>inspectGitTar(altered),
      mode==='traversal'?/TAR_UNSAFE_MEMBER_PATH/:/TAR_UNSAFE_MEMBER_TYPE/);
  }
});
