// Fail-closed discovery of exactly one live, owner-private Windows admin channel.
// Each Core generation publishes a unique descriptor; crashed generations do
// not block startup and their descriptors are never overwritten/deleted here.
// This helper does NOT authorize any operation or grant OS privileges.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {ensureWindowsMonitorDirectories}
  from './browser-companion-windows-private.mjs';
import {readPinnedFileSync} from './pinned-file-read-sync.mjs';

const fail=code=>{throw Object.assign(new Error(code),{code});};
const PATTERN=/^owner-admin-channel-[a-f0-9]{32}\.json$/;
const OLD='owner-admin-channel.json';
const ID=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const PIPE=/^\\\\\.\\pipe\\rc012-owner-[a-f0-9]{32}$/;
const HEX64=/^[a-f0-9]{64}$/;
export const WINDOWS_OWNER_ADMIN_GENERATION_DESCRIPTOR_PATTERN=PATTERN;

async function livePipe(pipe){
  return new Promise(resolve=>{
    let settled=false;
    const socket=net.createConnection(pipe);
    const finish=state=>{
      if(settled)return;
      settled=true;
      socket.destroy();
      resolve(state);
    };
    socket.setTimeout(800,()=>finish('UNCERTAIN'));
    socket.once('connect',()=>finish('LIVE'));
    socket.once('error',error=>finish(
      ['ENOENT','ECONNREFUSED'].includes(error?.code)?'ABSENT':'UNCERTAIN'
    ));
  });
}

function parseChannel(file,profileId){
  const before=fs.lstatSync(file,{bigint:true});
  if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1n
    ||before.size<100n||before.size>4096n)
    fail('RC012_WINDOWS_ADMIN_CHANNEL_FILE_UNTRUSTED');
  let channel;
  try{channel=JSON.parse(readPinnedFileSync(file,4096,before,
    'RC012_WINDOWS_ADMIN_CHANNEL_CHANGED').toString('utf8'));}
  catch{fail('RC012_WINDOWS_ADMIN_CHANNEL_INVALID');}
  if(!channel||Object.getPrototypeOf(channel)!==Object.prototype
    ||Object.keys(channel).join(',')!=='schema,profileId,pipe,secret'
    ||channel.schema!==1||channel.profileId!==profileId
    ||typeof channel.pipe!=='string'||!PIPE.test(channel.pipe)
    ||typeof channel.secret!=='string'||!HEX64.test(channel.secret))
    fail('RC012_WINDOWS_ADMIN_CHANNEL_INVALID');
  return Object.freeze(channel);
}

export async function resolveUniqueLiveWindowsOwnerAdminChannel({
  directory,profileId
}={}){
  if(process.platform!=='win32'||typeof directory!=='string'
    ||!path.win32.isAbsolute(directory)
    ||!ID.test(profileId)||profileId==='.'||profileId==='..')
    fail('RC012_WINDOWS_ADMIN_DISCOVERY_CONFIG_INVALID');
  await ensureWindowsMonitorDirectories([directory],{create:false});
  const names=fs.readdirSync(directory).filter(name=>
    name===OLD||PATTERN.test(name));
  if(!names.length)fail('RC012_WINDOWS_ADMIN_CLIENT_UNAVAILABLE');
  if(names.length>128)fail('RC012_WINDOWS_ADMIN_TOO_MANY_GENERATIONS');
  let selected=null;
  for(const name of names.sort()){
    const file=path.join(directory,name);
    await ensureWindowsMonitorDirectories([directory],{
      create:false,ownerFiles:[file]
    });
    const channel=parseChannel(file,profileId);
    const observed=await livePipe(channel.pipe);
    if(observed==='UNCERTAIN')
      fail('RC012_WINDOWS_ADMIN_CHANNEL_OWNERSHIP_UNCERTAIN');
    if(observed!=='LIVE')continue;
    if(selected)fail('RC012_WINDOWS_ADMIN_MULTIPLE_LIVE_CHANNELS');
    selected=channel;
  }
  if(!selected)fail('RC012_WINDOWS_ADMIN_CLIENT_UNAVAILABLE');
  return selected;
}
