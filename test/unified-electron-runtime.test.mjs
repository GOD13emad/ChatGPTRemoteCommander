import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {makeOwnerPrivateTestTemp} from './helpers/owner-private-temp.mjs';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(import.meta.url);
const {preparePreviewCore,previewConfig}=require('../packaging/unified/pilot-runtime.cjs');
const unpacked=path.join(repo,'dist/unified',process.platform==='win32'?'win-unpacked':'linux-unpacked');
const exe=path.join(unpacked,process.platform==='win32'?'Remote Commander.exe':'remote-commander-unified');
const resources=path.join(unpacked,'resources/core');
const available=fs.existsSync(exe)&&fs.existsSync(resources);
function freePort(){
  return new Promise((resolve,reject)=>{
    const s=net.createServer();
    s.on('error',reject);
    s.listen(0,'127.0.0.1',()=>{const port=s.address().port;s.close(e=>e?reject(e):resolve(port));});
  });
}
test('bundled Electron Node starts exact Core via isolated loopback health', {skip:!available},async()=>{
 const temp=await makeOwnerPrivateTestTemp('rc-electron-runtime-');
 let child=null;
 try{
   const {target,head}=preparePreviewCore(resources,temp);
   assert.match(head,/^[a-f0-9]{40}$/);
   const port=await freePort();
   const {file}=previewConfig(target,temp,port);
   const expectedConfig=createHash('sha256').update(fs.readFileSync(file)).digest('hex');
   const expectedVersion=JSON.parse(fs.readFileSync(path.join(target,'package.json'),'utf8')).version;
   child=spawn(exe,[path.join(target,'src/server-v0.3.mjs')],{
      cwd:target,windowsHide:true,stdio:['ignore','pipe','pipe'],
      env:{...process.env,ELECTRON_RUN_AS_NODE:'1',REMOTE_COMMANDER_CONFIG:file,COMMANDER_ONE_REQUIRE_TRUSTED_INGRESS:'0'}
   });
   // Windows cold starts share the same allowance as the real Core packaging test.
   const limit=process.platform==='win32'?30000:12000;
   const start=performance.now();
   let last='waiting',passed=false,spawnError;
   child.once('error',error=>{spawnError=error.code||'spawn error';});
   for(const stream of [child.stdout,child.stderr])stream.resume();
   while(performance.now()-start<limit && child.exitCode===null &&
     child.signalCode===null && !spawnError){
     passed=await new Promise(resolve=>{
       const req=http.get({hostname:'127.0.0.1',port,path:'/health',agent:false,
         signal:AbortSignal.timeout(1000)},res=>{
         last='HTTP '+res.statusCode;
         if(res.statusCode!==200){res.resume();resolve(false);return;}
         const chunks=[];
         let size=0;
         res.on('error',()=>resolve(false));
         res.on('data',chunk=>{
           size+=chunk.length;
           if(size>32768){last='oversize';res.destroy();resolve(false);return;}
           chunks.push(chunk);
         });
         res.on('end',()=>{
           try{
             const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
             last='identity mismatch';
             resolve(body.ok===true && body.name==='chatgpt-remote-commander' &&
               body.configSha256===expectedConfig && body.version===expectedVersion);
           }catch{last='invalid JSON';resolve(false);}
         });
       });
       req.on('error',error=>{last=error.code||'request error';resolve(false);});
     });
     if(passed)break;
     await new Promise(resolve=>setTimeout(resolve,200));
   }
   assert.ok(passed,'Embedded Core health failed after '+Math.round(performance.now()-start)+
     ' ms, exit='+child.exitCode+', signal='+child.signalCode+', last='+(spawnError||last));
 }finally{
   if(child){
     child.kill();
     await new Promise(resolve=>{
       if(child.exitCode!==null)return resolve();
       child.once('exit',resolve);
       const t=setTimeout(resolve,1500);t.unref();
     });
   }
   fs.rmSync(temp,{recursive:true,force:true});
 }
});
