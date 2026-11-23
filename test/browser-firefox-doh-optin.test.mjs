import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createBrowserController } from '../src/browser-tools.mjs';

async function withConfig(executable, dnsOverHttps, task) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'rc-firefox-doh-optin-'));
 const calls=[];
 const invoke=async req=>{
  calls.push(req);
  if(req.action==='start')return {ok:true,backend:'firefox-webdriver'};
  if(req.action==='end')return {ok:true,closed:true};
  return {ok:true,available:true};
 };
 const ctl=createBrowserController({invoke,closeInvoke:()=>{}});
 const config={instance:{profile:'doh-test'},powerMode:{enabled:true,browserControl:{
  enabled:true,executable,profileRoot:root,
  allowNavigate:true,allowInput:true,allowScreenshot:true,
  ...(dnsOverHttps===undefined?{}:{dnsOverHttps})
 }}};
 let lease;
 try {
  await task({calls,config,begin:async()=>{
   const res=await ctl.execute({config},'browser_session_begin',{mode:'isolated',ttlSeconds:60});
   lease=res.lease;
   return res;
  }});
 } finally {
  if(lease)await ctl.execute({config},'browser_session_end',{lease});
  ctl.close();
  fs.rmSync(root,{recursive:true,force:true});
 }
}

test('Firefox defaults to no DNS provider forwarding',async()=>{
 await withConfig('/usr/bin/firefox',undefined,async({calls,begin})=>{
  await begin();
  const start=calls.find(x=>x.action==='start');
  assert.equal(Object.hasOwn(start,'firefoxDnsOverHttps'),false);
 });
});

test('Firefox DoH only forwards exact explicitly enabled HTTPS endpoint',async()=>{
 const providerUrl='https://1.1.1.1/dns-query';
 await withConfig('/usr/bin/firefox',{enabled:true,providerUrl},async({calls,begin})=>{
  await begin();
  const start=calls.find(x=>x.action==='start');
  assert.deepEqual(start.firefoxDnsOverHttps,{mode:3,uri:providerUrl});
  assert.equal(start.isolated,true);
 });
});

test('DoH explicitly disabled leaves defaults unchanged',async()=>{
 await withConfig('/usr/bin/firefox',{enabled:false,providerUrl:'https://1.1.1.1/dns-query'},async({calls,begin})=>{
  await begin();
  assert.equal(Object.hasOwn(calls.find(x=>x.action==='start'),'firefoxDnsOverHttps'),false);
 });
});

for(const providerUrl of [
 'http://1.1.1.1/dns-query',
 'https://name:password@1.1.1.1/dns-query',
 'https://1.1.1.1/dns-query?secret=x',
 'https://1.1.1.1/dns-query#fragment',
 'https://1.1.1.1/other',
 'https://1.1.1.1:8443/dns-query',
 'javascript:alert(1)',
 '',
]){
 test('Invalid DoH endpoint rejected before starting browser: '+JSON.stringify(providerUrl),async()=>{
  await withConfig('/usr/bin/firefox',{enabled:true,providerUrl},async({calls,begin})=>{
   await assert.rejects(begin(),/BROWSER_DOH_PROVIDER_INVALID/);
   assert.equal(calls.some(x=>x.action==='start'),false);
  });
 });
}

test('DoH opt-in cannot silently apply to Chromium',async()=>{
 await withConfig('/usr/bin/chromium',{enabled:true,providerUrl:'https://1.1.1.1/dns-query'},async({calls,begin})=>{
  await assert.rejects(begin(),/BROWSER_DOH_FIREFOX_ONLY/);
  assert.equal(calls.some(x=>x.action==='start'),false);
 });
});
