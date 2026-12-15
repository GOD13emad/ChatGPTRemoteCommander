// Pure fixtures exercise the exact production cgroup subject selector without
// touching installed logind/polkit or granting a privilege.
import test from 'node:test';
import assert from 'node:assert/strict';
import {selectLinuxPolkitSeatSubject}
  from '../src/native-owner-polkit-authority-linux.mjs';

const uid=1000,scope='session-3.scope',id='3';
const cgroup='/sys/fs/cgroup/user.slice/user-1000.slice/'+scope;
const seat=()=>({id,scope});
const procStat=pid=>{
  const parts=Array.from({length:25},(_,i)=>String(i+1));
  parts[19]='12345678';
  return pid+' (desktop session process) '+parts.join(' ')+'\n';
};
function fixture({rootUid=0,procUid=1000,loginuid='1000',
  cgroupPath='0::/user.slice/user-1000.slice/session-3.scope',
  cgroupProcs='3544\n3680\n3687\n',groupWritable=false}={}){
  const files={
    [cgroup+'/cgroup.procs']:cgroupProcs,
    '/proc/3680/loginuid':loginuid,
    '/proc/3680/cgroup':cgroupPath,
    '/proc/3680/stat':procStat(3680),
    '/proc/3687/loginuid':'1000',
    '/proc/3687/cgroup':'0::/user.slice/user-1000.slice/session-3.scope',
    '/proc/3687/stat':procStat(3687)
  };
  const fsOps={
    lstatSync:p=>{
      if(![cgroup,cgroup+'/cgroup.procs'].includes(p))
        throw Error('unapproved cgroup path');
      return {uid:rootUid,mode:p===cgroup?0o755:groupWritable?0o664:0o644,
        isSymbolicLink:()=>false,isDirectory:()=>p===cgroup,
        isFile:()=>p!==cgroup};
    },
    statSync:p=>({uid:p==='/proc/3544'?0:p==='/proc/3680'?procUid:1000}),
    readFileSync:p=>{
      if(!Object.hasOwn(files,p))throw Error('missing proc fixture '+p);
      return files[p];
    }
  };
  return {fsOps,mappedRootUid:()=>rootUid};
}
test('realistic GDM root leader is ignored; root-managed cgroup yields same-UID owner process',()=>{
  assert.deepEqual(selectLinuxPolkitSeatSubject(seat(),uid,fixture()),
    {pid:3680,start:'12345678'});
});
test('untrusted session/cgroup and unavailable user-owned process deny',()=>{
  assert.throws(()=>selectLinuxPolkitSeatSubject(
    {...seat(),scope:'session-4.scope'},uid,fixture()));
  assert.throws(()=>selectLinuxPolkitSeatSubject(
    seat(),uid,fixture({groupWritable:true})));
  assert.equal(selectLinuxPolkitSeatSubject(seat(),uid,fixture({
    procUid:0,loginuid:'0',cgroupPath:'0::/foreign'
  })).pid,3687);
  assert.throws(()=>selectLinuxPolkitSeatSubject(seat(),uid,fixture({
    cgroupProcs:'3544\nevil\n'
  })));
});
test('wrong loginuid or wrong kernel cgroup cannot select that process',()=>{
  for(const opts of [{loginuid:'1001'},{cgroupPath:'0::/user.slice/user-1000.slice/session-9.scope'}]){
    assert.equal(selectLinuxPolkitSeatSubject(seat(),uid,fixture(opts)).pid,3687);
  }
  assert.throws(()=>selectLinuxPolkitSeatSubject(seat(),1001,fixture()));
});
