import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const linux=fs.readFileSync(path.join(root,'auto-update-linux.sh'),'utf8');
const windows=fs.readFileSync(path.join(root,'auto-update-windows.ps1'),'utf8');
const linuxMatch=linux.match(/sed -nE 's#(\^https:\/\/github\[\.\]com\/TandemVector-Labs\/ChatGPTRemoteCommander-v012\/releases\/tag\/[^#]+)#\\1#p'/);
const windowsMatch=windows.match(/\$effective -cmatch '(\^https:\/\/github\[\.\]com\/TandemVector-Labs\/ChatGPTRemoteCommander-v012\/releases\/tag\/[^']+)'/);
// Compare the exact source expressions before running trusted JS equivalents.
const trustedLinuxSource='^https://github[.]com/TandemVector-Labs/ChatGPTRemoteCommander-v012/releases/tag/(v[0-9]+\\.[0-9]+\\.[0-9]+)$';
const trustedWindowsSource='^https://github[.]com/TandemVector-Labs/ChatGPTRemoteCommander-v012/releases/tag/(v\\d+\\.\\d+\\.\\d+)$';
const trustedLinuxPattern=/^https:\/\/github[.]com\/TandemVector-Labs\/ChatGPTRemoteCommander-v012\/releases\/tag\/(v[0-9]+\.[0-9]+\.[0-9]+)$/;
const trustedWindowsPattern=/^https:\/\/github[.]com\/TandemVector-Labs\/ChatGPTRemoteCommander-v012\/releases\/tag\/(v\d+\.\d+\.\d+)$/;
test('updater discovery patterns are anchored to the exact trusted release origin',()=>{
 assert.ok(linuxMatch,'Linux latest_ref must anchor complete GitHub redirect URL');
 assert.ok(windowsMatch,'Windows Get-LatestTag must anchor complete GitHub redirect URL');
 assert.equal(linuxMatch[1],trustedLinuxSource,'Linux updater regex drift');
 assert.equal(windowsMatch[1],trustedWindowsSource,'Windows updater regex drift');
 for (const input of [
  'https://github.com/TandemVector-Labs/ChatGPTRemoteCommander-v012/releases/tag/v0.10.24',
  'https://github.com/TandemVector-Labs/ChatGPTRemoteCommander-v012/releases/tag/v1.2.3'
 ]) {
  for (const [label,pattern] of [['Linux',trustedLinuxPattern],['Windows',trustedWindowsPattern]]) {
   const result=input.match(pattern);
   assert.equal(result?.[1],input.split('/').at(-1),label+': '+input);
  }
 }
 for (const input of [
  'https://foreign.example/other/releases/tag/v0.10.24',
  'https://github.com.attacker.example/TandemVector-Labs/ChatGPTRemoteCommander-v012/releases/tag/v0.10.24',
  'http://github.com/TandemVector-Labs/ChatGPTRemoteCommander-v012/releases/tag/v0.10.24',
  'https://github.com/AnotherOwner/ChatGPTRemoteCommander/releases/tag/v0.10.24',
  'https://github.com/TandemVector-Labs/ChatGPTRemoteCommander-v012/releases/tag/v0.10.24?next=evil',
  'https://github.com/TandemVector-Labs/ChatGPTRemoteCommander-v012/releases/tag/v0.10.24#fragment',
  'https://github.com/TandemVector-Labs/ChatGPTRemoteCommander-v012/releases/tag/v0.10.24/extra',
  'https://attacker@github.com/TandemVector-Labs/ChatGPTRemoteCommander-v012/releases/tag/v0.10.24'
 ]) {
  for (const [label,pattern] of [['Linux',trustedLinuxPattern],['Windows',trustedWindowsPattern]]) {
   assert.equal(pattern.test(input),false,label+' accepted untrusted effective URL '+input);
  }
 }
});
test('Windows fallback and Linux API fallback remain present for nonmatching redirects',()=>{
 assert.match(windows,/Invoke-RestMethod 'https:\/\/api[.]github[.]com\/repos\/TandemVector-Labs\/ChatGPTRemoteCommander-v012\/releases\/latest'/);
 const expected="body=\"$(curl_fetch -H 'User-Agent: ChatGPTRemoteCommander-Updater' https://api.github.com/repos/TandemVector-Labs/ChatGPTRemoteCommander-v012/releases/latest 2>/dev/null || true)\"";
 assert.ok(linux.split('\n').some(line=>line.trim()===expected),'exact Linux fallback command is required');
});
