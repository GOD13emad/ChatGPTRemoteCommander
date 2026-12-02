import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePinnedPRs,admitPinnedPR,decideMerge}
  from '../tools/rc012-one-run-integrator.mjs';

const A='a'.repeat(40),B='b'.repeat(40),C='c'.repeat(40);
const repo='GOD13emad/ChatGPTRemoteCommander';
const pr=(number,sha,headRepo=repo)=>({
  number,state:'open',head:{sha,repo:{full_name:headRepo}},
  base:{sha:B,repo:{full_name:repo}}
});

test('accepts only explicitly pinned distinct same-repo PR heads',()=>{
  assert.deepEqual(parsePinnedPRs('816@'+A+',817@'+B),[
    {number:816,sha:A},{number:817,sha:B}
  ]);
  assert.equal(admitPinnedPR(pr(816,A),{number:816,sha:A}).sha,A);
});

test('rejects malformed, duplicate, uppercase and oversized PR selection',()=>{
  for(const s of ['',',','816','816@'+A+',816@'+B,'0@'+A,
    '816@'+A.toUpperCase(),'816@'+A+',','1@'+A+',2@'+B+',3@'+C+
    ',4@'+A+',5@'+B+',6@'+C+',7@'+A+',8@'+B+',9@'+C+
    ',10@'+A+',11@'+B+',12@'+C+',13@'+A]){
    assert.throws(()=>parsePinnedPRs(s));
  }
});

test('fails closed on moved, closed, forked or cross-base PR',()=>{
  const pin={number:816,sha:A};
  assert.throws(()=>admitPinnedPR(pr(816,B),pin),/CHANGED/);
  assert.throws(()=>admitPinnedPR({...pr(816,A),state:'closed'},pin),/CHANGED/);
  assert.throws(()=>admitPinnedPR(pr(816,A,'other/project'),pin),/CHANGED/);
  assert.throws(()=>admitPinnedPR({...pr(816,A),base:{repo:{full_name:'x/y'},sha:B}},pin),/CHANGED/);
});

test('deduplicates ancestry and equivalent merge trees but preserves novel changes',()=>{
  assert.equal(decideMerge({ancestor:true,currentTree:A,proposedTree:B}),'SKIP_ANCESTOR');
  assert.equal(decideMerge({ancestor:false,currentTree:A,proposedTree:A}),
    'SKIP_TREE_EQUIVALENT');
  assert.equal(decideMerge({ancestor:false,currentTree:A,proposedTree:B}),'MERGE');
  assert.throws(()=>decideMerge({ancestor:false,currentTree:'not-tree',proposedTree:B}),
    /TREE_PROOF_INVALID/);
});
