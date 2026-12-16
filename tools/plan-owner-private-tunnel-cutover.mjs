// RC012 exact one-Tunnel, one-Plugin profile transition planner.
// No write, network call, privilege elevation, OAuth, cert export or daemon.
// The owner remains responsible for the atomically staged cutover/rollback.
import path from 'node:path';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parseMainTunnelBinding} from '../packaging/unified/migration-preflight.mjs';

export const REQUIRED_STATIC_MTLS_TUNNEL_VERSION='0.0.23';
const fail=code=>{throw Object.assign(new Error(code),{code});};
const sha=value=>createHash('sha256').update(value).digest('hex');
const ownerCertFile=p=>{
  if(typeof p!=='string'||p.length<4||p.length>2048
    ||!path.isAbsolute(p)||/[\r\n\u0000]/.test(p)
    ||p.split(/[\\/]/).includes('..'))fail('RC012_TUNNEL_CERT_PATH_INVALID');
  return JSON.stringify(p);
};
/**
 * Build a candidate YAML entirely in memory from an owner-controlled old
 * main-channel profile. The default adds only the mTLS keys and URL.
 * Explicit static-mTLS mode is limited to the qualified v0.0.23 client and
 * the canonical single channel or its exact owner-pinned pre-staged TLS refs.
 * This only stages OAuth discovery behavior; it never authorizes a live route.
 * Never print returned candidateYaml (may include key references).
 */
export function planOwnerPrivateTunnelCutover({
  currentYaml,protectedPort,clientCertPath,clientKeyPath,clientCaPath,staticMtls=false
}={}){
  if(typeof currentYaml!=='string'||Buffer.byteLength(currentYaml,'utf8')>16384
    ||currentYaml.includes('\0')||!Number.isSafeInteger(protectedPort)
    ||protectedPort<1024||protectedPort>65535||typeof staticMtls!=='boolean')
    fail('RC012_OWNER_TUNNEL_PLAN_INPUT_INVALID');
  const old=parseMainTunnelBinding(currentYaml);
  if(!old||old.port===protectedPort||(old.tls&&!staticMtls))
    fail('RC012_OWNER_TUNNEL_SINGLE_PLAINTEXT_MAIN_REQUIRED');
  const cert=ownerCertFile(clientCertPath),key=ownerCertFile(clientKeyPath);
  const ca=ownerCertFile(clientCaPath);
  const lines=currentYaml.split(/\r?\n/);
  // A pre-staged identity is admissible only when every file reference is
  // already the exact owner-selected path. Never overwrite another CA.
  const caLines=lines.filter(line=>/^ca_bundle\s*:/.test(line));
  const hasCa=caLines.length>0;
  if(hasCa&&(caLines.length!==1||caLines[0]!=='ca_bundle: '+ca))
    fail('RC012_OWNER_TUNNEL_EXISTING_CA_CONFLICT');
  const starts=lines.map((v,i)=>/^mcp:\s*(?:#.*)?$/.test(v)?i:-1).filter(i=>i>=0);
  if(starts.length!==1)fail('RC012_OWNER_TUNNEL_MCP_BLOCK_INVALID');
  const start=starts[0];
  const next=lines.findIndex((v,i)=>i>start&&/^[a-zA-Z][\w.-]*:/.test(v));
  const end=next===-1?lines.length:next;
  const hasIdentity=lines.slice(start+1,end).some(v=>/^ {2}(?:client_cert|client_key)\s*:/.test(v));
  const preStaged=hasCa&&hasIdentity;
  // An HTTPS main must already carry the exact pinned static mTLS identity.
  // Never downgrade it to HTTP or accept an untrusted TLS source.
  if(old.tls&&!preStaged)fail('RC012_OWNER_TUNNEL_SECURE_SOURCE_UNQUALIFIED');
  // Existing full TLS/discovery configuration still requires explicit static mode.
  if(preStaged&&!staticMtls)fail('RC012_OWNER_TUNNEL_EXISTING_CA_CONFLICT');
  if(staticMtls){
    const pin=JSON.parse(readFileSync(new URL('./tunnel-client-pin.json',import.meta.url),'utf8'));
    if(pin.version!==REQUIRED_STATIC_MTLS_TUNNEL_VERSION||pin.releaseTag!==('v'+REQUIRED_STATIC_MTLS_TUNNEL_VERSION)
      ||pin.upstreamCommit!=='72a71696e39463b60e1b9a9eb87fe98d75c3aec1')
      fail('RC012_OWNER_TUNNEL_STATIC_MTLS_VERSION_UNQUALIFIED');
  }
  // Reusing a matching CA-only input must satisfy the same strict single-main shape.
  if(staticMtls||hasCa){
    // OAuth discovery is global to the MCP block in this upstream client.
    // Accept ONLY the canonical single main binding, not extra channels,
    // an existing discovery policy, alternate auth, merge keys or aliases.
    const roots=new Set();
    for(const line of lines){
      if(/^\s*(?:#.*)?$/.test(line)||line.startsWith(' '))continue;
      const name=/^([A-Za-z][\w.-]*):(?:\s|$)/.exec(line)?.[1];
      if(!name||roots.has(name))fail('RC012_OWNER_TUNNEL_STATIC_MTLS_SCOPE');
      roots.add(name);
    }
    const block=lines.slice(start+1,end).filter(v=>!/^\s*(?:#.*)?$/.test(v));
    const offset=preStaged?3:0;
    if((preStaged&&(block.length!==6
      ||block[0]!=='  oauth_discovery: disabled'
      ||block[1]!=='  client_cert: '+cert
      ||block[2]!=='  client_key: '+key))
      ||(!preStaged&&block.length!==3)
      ||!/^ {2}server_urls:\s*(?:#.*)?$/.test(block[offset])
      ||!/^ {4}- channel:\s*main\s*$/.test(block[offset+1])
      ||!/^ {6}url: (?:'[^']+'|"[^"]+"|[^\s#]+)\s*$/.test(block[offset+2]))
      fail('RC012_OWNER_TUNNEL_STATIC_MTLS_SCOPE');
  }
  if(!preStaged&&lines.slice(start+1,end).some(v=>/^ {2}(?:client_cert|client_key)\s*:/.test(v)))
    fail('RC012_OWNER_TUNNEL_ALREADY_HAS_TLS_IDENTITY');
  const candidates=[];
  let foundMain=false,foundUrls=false;
  for(let i=start+1;i<end;i++){
    const line=lines[i];
    if(/^ {2}server_urls:\s*(?:#.*)?$/.test(line)){
      foundUrls=true;foundMain=false;continue;
    }
    if(/^ {2}[A-Za-z][\w.-]*:/.test(line)){
      foundUrls=false;foundMain=false;continue;
    }
    if(!foundUrls)continue;
    const channel=/^ {4}- channel:\s*([A-Za-z0-9._-]+)\s*$/.exec(line);
    if(channel){foundMain=channel[1]==='main';continue;}
    if(!foundMain)continue;
    const url=/^( {6}url: )(?:'([^']+)'|"([^"]+)"|([^\s#]+))\s*$/.exec(line);
    if(url){
      const value=url[2]??url[3]??url[4];
      if(value!==(old.tls?'https://':'http://')+'127.0.0.1:'+old.port+'/mcp')
        fail('RC012_OWNER_TUNNEL_MAIN_URL_DRIFT');
      candidates.push(i);
    }
  }
  if(candidates.length!==1)fail('RC012_OWNER_TUNNEL_MAIN_URL_AMBIGUOUS');
  lines[candidates[0]]='      url: https://127.0.0.1:'+protectedPort+'/mcp';
  if(!preStaged){
    lines.splice(start+1,0,
      ...(staticMtls?['  oauth_discovery: disabled']:[]),
      '  client_cert: '+cert,
      '  client_key: '+key
    );
    if(!hasCa){
      const last=lines.at(-1)===''?lines.length-1:lines.length;
      lines.splice(last,0,'ca_bundle: '+ca);
    }
  }
  const candidateYaml=lines.join('\n');
  const target=parseMainTunnelBinding(candidateYaml);
  if(!target||target.tls!==true||target.port!==protectedPort
    ||!candidateYaml.includes('  client_cert: '+cert)
    ||!candidateYaml.includes('  client_key: '+key))
    fail('RC012_OWNER_TUNNEL_CANDIDATE_INVALID');
  // Never leak unchanged owner API key / Tunnel ID. The only change is a
  // terminal TLS target and three additive, local, owner-private file refs.
  return Object.freeze({
    schema:1,mode:'OFFLINE_PLAN_NO_CUTOVER',
    sourceSha256:sha(currentYaml),candidateSha256:sha(candidateYaml),
    sourcePort:old.port,protectedPort,
    originalTlsTarget:old.tls,
    originalTunnelControlPlanePreserved:true,
    originalApiKeyReferencePreserved:true,
    ownerNativeConsentRequired:true,rollbackRequired:true,
    activeTunnelChanged:false,
    ...(staticMtls?{oauthDiscoveryMode:'disabled',requiredTunnelVersion:REQUIRED_STATIC_MTLS_TUNNEL_VERSION,
      staticMtlsOnly:true}:{}),
    candidateYaml
  });
}
