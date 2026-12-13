// Native-owner, default READ-ONLY pinned mTLS candidate diagnostic.
// A separately exported, explicit owner-visible J01 pair-binding request
// requires the actual Windows WTS consent UI. It never grants Worker tools,
// switches the main ChatGPT connector or accepts a caller-selected target.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import tls from 'node:tls';
import {createHash,X509Certificate} from 'node:crypto';
import {readPinnedFileSync} from '../../src/pinned-file-read-sync.mjs';
import {resolveWindowsNativeOwnerRoamingDirectory,
  createWindowsNativeOwnerSessionProvider}
  from '../../src/native-owner-session-provider-windows.mjs';
import {resolveWindowsEnrolledPairPaths}
  from '../../src/rc012-owner-enrolled-no-grant-bootstrap-windows.mjs';
import {ensureWindowsMonitorDirectories}
  from '../../src/browser-companion-windows-private.mjs';
import {resolvePinnedOwnerTunnelDirectory,readLinuxOwnerTunnelPin}
  from '../../src/linux-private-tunnel-owner-pin.mjs';

const SHA=/^[a-f0-9]{64}$/;
const PROFILE=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const fail=code=>{throw Object.assign(Error(code),{code});};
export const READ_ONLY_INGRESS_SCHEMA='rc-native-connection-ingress-v1';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const METHOD='v2_private_status';
// Classify only fixed, non-sensitive transport failures. A denied request
// remains denied; never reclassify certificate/owner errors as success.
const requestFailure=code=>Object.assign(new Error(code),{code});
export function classifyConnectionIngressFailure(error){
  const code=error?.code;
  if(typeof code==='string'&&
    /^(?:CONNECTION_INGRESS_[A-Z0-9_]{3,80}|CONNECTION_AUTHENTICATION_FAILED)$/.test(code))
    return code;
  if(code==='ETIMEDOUT'||code==='ESOCKETTIMEDOUT')
    return 'CONNECTION_INGRESS_TRANSPORT_TIMEOUT';
  if(code==='ECONNRESET'||code==='EPIPE'||code==='ECONNREFUSED')
    return 'CONNECTION_INGRESS_TRANSPORT_UNAVAILABLE';
  return 'CONNECTION_AUTHENTICATION_FAILED';
}


export function verifyReadOnlyPrivateStatusResponse({httpStatus,body}={}){
  if(httpStatus!==200||!Buffer.isBuffer(body)||body.length>4096||body.length<64)
    fail('CONNECTION_INGRESS_RESPONSE_NOT_VERIFIED');
  let rpc,details;
  try{
    rpc=JSON.parse(body.toString('utf8'));
    if(rpc?.jsonrpc!=='2.0'||rpc.id!==93114
      ||rpc.result?.resultType!=='complete'
      ||rpc.result?.isError!==false
      ||!Array.isArray(rpc.result.content)||rpc.result.content.length!==1
      ||rpc.result.content[0]?.type!=='text'
      ||typeof rpc.result.content[0].text!=='string'
      ||rpc.result.content[0].text.length>2048)
      fail('CONNECTION_INGRESS_RESPONSE_NOT_VERIFIED');
    details=JSON.parse(rpc.result.content[0].text);
  }catch{fail('CONNECTION_INGRESS_RESPONSE_NOT_VERIFIED');}
  const keys=['status','scope','transport','ownerSessionRequiredForHostActions',
    'phoneRequired','bluetoothRequired','ownerActionAuthorized',
    'workerGrantIssued','fullAccessConfirmed','hostToolExecuted'];
  const diagnosticKeys=['ownerAuthorization','workerGrantStatus','fullAccessStatus',
    'ownerApprovalRequestedByDiagnostic'];
  if(!details||Object.getPrototypeOf(details)!==Object.prototype)
    fail('CONNECTION_INGRESS_RESPONSE_NOT_VERIFIED');
  const actual=Object.keys(details).sort().join(',');
  const legacy=actual===[...keys].sort().join(',');
  const current=actual===[...keys,...diagnosticKeys].sort().join(',');
  // The additional status fields describe unevaluated authorization only.
  // Neither format is a grant or owner binding proof; reject any other fields.
  if((!legacy&&!current)||(current&&(
    details.ownerAuthorization!=='NOT_EVALUATED'
    ||details.workerGrantStatus!=='NOT_EVALUATED'
    ||details.fullAccessStatus!=='NOT_EVALUATED'
    ||details.ownerApprovalRequestedByDiagnostic!==false))
    ||details.status!=='AUTHENTICATED_PRIVATE_PAIR'
    ||details.scope!=='READ_ONLY_CONNECTION_DIAGNOSTIC'
    ||details.transport!=='owner-pinned-private-tunnel-mtls'
    ||details.ownerSessionRequiredForHostActions!==true
    ||details.phoneRequired!==false||details.bluetoothRequired!==false
    ||details.ownerActionAuthorized!==false||details.workerGrantIssued!==false
    ||details.fullAccessConfirmed!==false||details.hostToolExecuted!==false)
    fail('CONNECTION_INGRESS_RESPONSE_NOT_VERIFIED');
  return Object.freeze({authenticatedOwnerPair:true,
    readOnlyPrivateStatusVerified:true,workerGrantIssued:false,
    ownerActionAuthorized:false});
}

function privateFile(file,max=65536){
  const before=fs.lstatSync(file,{bigint:true});
  if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1n
    ||before.size<64n||before.size>BigInt(max)
    ||process.platform==='linux'&&(before.uid!==BigInt(process.getuid())
      ||(before.mode&0o077n)!==0n))
    fail('CONNECTION_INGRESS_PRIVATE_FILE_UNTRUSTED');
  return readPinnedFileSync(file,max,before,'CONNECTION_INGRESS_PRIVATE_FILE_UNTRUSTED');
}

async function nativeOwnerCredentials(platform,profile){
  let dir,ownerPin,paths;
  if(platform==='windows'){
    const roaming=await resolveWindowsNativeOwnerRoamingDirectory();
    paths=resolveWindowsEnrolledPairPaths({roaming,profile});
    dir=paths.pairDir;
    const pinFile=path.join(dir,'owner-tunnel-trust.json');
    // The existing OS-owner ACL helper accepts three private files max.
    // Pin, client certificate and *private key* are the sensitive files;
    // CA/server public certificates still get pinned inode and owner-dir ACL.
    await ensureWindowsMonitorDirectories(
      [paths.ownerRoot,paths.pairRoot,dir],{create:false,
        ownerFiles:[pinFile,path.join(dir,'client.crt'),path.join(dir,'client.key')]});
    const bytes=privateFile(pinFile,4096);
    try{ownerPin=JSON.parse(bytes.toString('utf8'));}
    catch{fail('CONNECTION_INGRESS_ENROLLMENT_INVALID');}
    if(ownerPin?.kind!=='windows-owner-private-one-tunnel'||ownerPin?.schema!==1
      ||ownerPin?.profileId!==profile||!SHA.test(ownerPin?.expectedClientLeafDerSha256??''))
      fail('CONNECTION_INGRESS_ENROLLMENT_INVALID');
  }else if(platform==='linux'){
    const home=os.userInfo().homedir,uid=process.getuid();
    if(typeof home!=='string'||!path.isAbsolute(home))
      fail('CONNECTION_INGRESS_OWNER_HOME_INVALID');
    dir=resolvePinnedOwnerTunnelDirectory({home,profile,ownerUid:uid});
    ownerPin=readLinuxOwnerTunnelPin({directory:dir,ownerUid:uid});
    if(ownerPin?.profileId!==profile||!SHA.test(ownerPin?.expectedClientLeafDerSha256??''))
      fail('CONNECTION_INGRESS_ENROLLMENT_INVALID');
  }else fail('CONNECTION_INGRESS_PLATFORM_INVALID');
  const cert=privateFile(path.join(dir,'client.crt'));
  const key=privateFile(path.join(dir,'client.key'));
  const ca=privateFile(path.join(dir,'ca.crt'));
  const server=privateFile(path.join(dir,'server.crt'));
  let clientX509,serverX509;
  try{
    clientX509=new X509Certificate(cert);
    serverX509=new X509Certificate(server);
  }catch{fail('CONNECTION_INGRESS_CERTIFICATE_INVALID');}
  if(sha(clientX509.raw)!==ownerPin.expectedClientLeafDerSha256
    ||serverX509.checkIP('127.0.0.1')===undefined
    ||Date.parse(clientX509.validFrom)>Date.now()
    ||Date.parse(clientX509.validTo)<=Date.now()
    ||Date.parse(serverX509.validFrom)>Date.now()
    ||Date.parse(serverX509.validTo)<=Date.now())
    fail('CONNECTION_INGRESS_CERTIFICATE_MISMATCH');
  return {cert,key,ca,serverLeafSha256:sha(serverX509.raw)};
}

function requestReadOnlyPrivateStatus(port,credentials){
  const content=Buffer.from(JSON.stringify({
    jsonrpc:'2.0',id:93114,method:'tools/call',
    params:{name:METHOD,arguments:{},
      _meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28',
        'io.modelcontextprotocol/clientCapabilities':{},
        'io.modelcontextprotocol/clientInfo':{
          name:'remote-commander-connection-observer',version:'1.0.0'}}}
  }));
  return new Promise((resolve,reject)=>{
    const req=https.request({
      hostname:'127.0.0.1',port,path:'/mcp',method:'POST',
      cert:credentials.cert,key:credentials.key,ca:credentials.ca,
      rejectUnauthorized:true,minVersion:'TLSv1.3',agent:false,timeout:19000,
      checkServerIdentity:(hostname,cert)=>{
        const error=tls.checkServerIdentity(hostname,cert);
        if(error)return error;
        if(!cert?.raw||sha(cert.raw)!==credentials.serverLeafSha256)
          return Error('CONNECTION_INGRESS_SERVER_PIN_MISMATCH');
      },
      headers:{'content-type':'application/json','content-length':content.length,
        'mcp-protocol-version':'2026-07-28',
        'mcp-method':'tools/call','mcp-name':METHOD}
    },res=>{
      const chunks=[];let total=0;
      res.on('data',bytes=>{
        total+=bytes.length;
        if(total>4096){req.destroy(Error('CONNECTION_INGRESS_BODY_TOO_LARGE'));return;}
        chunks.push(bytes);
      });
      res.on('end',()=>resolve({
        httpStatus:res.statusCode,body:Buffer.concat(chunks,total)
      }));
      res.on('error',reject);
    });
    req.on('timeout',()=>req.destroy(Error('CONNECTION_INGRESS_TIMEOUT')));
    req.on('error',reject);
    req.end(content);
  });
}

export async function inspectConnectionIngress({
  profile,protectedPort,platform=process.platform==='win32'?'windows':process.platform
}={}){
  if(!['linux','windows'].includes(platform)
    ||platform!==(process.platform==='win32'?'windows':process.platform)
    ||typeof profile!=='string'||!PROFILE.test(profile)||['.','..'].includes(profile)
    ||!Number.isSafeInteger(protectedPort)||protectedPort<1024||protectedPort>65535)
    fail('CONNECTION_INGRESS_INPUT_INVALID');
  let credentials;
  try{
    credentials=await nativeOwnerCredentials(platform,profile);
    const received=await requestReadOnlyPrivateStatus(protectedPort,credentials);
    const proof=verifyReadOnlyPrivateStatusResponse(received);
    return Object.freeze({
      schema:READ_ONLY_INGRESS_SCHEMA,platform,profile,protectedPort,
      readOnlyPrivateStatusVerified:proof.readOnlyPrivateStatusVerified,
      authenticatedOwnerPair:proof.authenticatedOwnerPair,
      localPinnedTlsServerVerified:true,
      authenticatedCurrentChatConnectorVerified:false,
      ownerConsentGranted:false,workerGrantIssued:false,
      hostToolExecuted:false,mainRouteChanged:false,
      mainChatCutoverVerified:false,connectionReady:false
    });
  }catch(error){
    fail(classifyConnectionIngressFailure(error));
  }
}


// Deliberate user-visible native J01 request, distinct from all read-only
// connection and Native CLI status calls. Caller cannot select profile, port,
// TLS endpoint, conversation ID, permission, Worker, or an approval answer.
// The installed Native Core itself performs the Windows owner GUI challenge.
export async function requestExplicitWindowsOwnerJ01Binding(){
  if(process.platform!=='win32')
    fail('RC012_OWNER_J01_BIND_WINDOWS_REQUIRED');
  const owner=createWindowsNativeOwnerSessionProvider();
  const before=await owner.getOwnerSessionSnapshot();
  if(!before||typeof before.ownerSidHash!=='string'
    ||!SHA.test(before.ownerSidHash)
    ||typeof before.osSessionId!=='string')
    fail('RC012_OWNER_J01_BIND_OWNER_UNVERIFIED');
  const port=53198;
  const profile='chatgpt-remote-commander';
  let credentials;
  try{
    credentials=await nativeOwnerCredentials('windows',profile);
    const payload=Buffer.from(JSON.stringify({
      jsonrpc:'2.0',id:93116,method:'tools/call',
      params:{name:'v2_private_owner_bind',arguments:{},
        _meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28',
          'io.modelcontextprotocol/clientCapabilities':{},
          'io.modelcontextprotocol/clientInfo':{
            name:'rc012-native-owner-visible-j01',version:'1.0.0'}}}
    }));
    const response=await new Promise((resolve,reject)=>{
      const req=https.request({
        hostname:'127.0.0.1',port,path:'/mcp',method:'POST',
        cert:credentials.cert,key:credentials.key,ca:credentials.ca,
        rejectUnauthorized:true,minVersion:'TLSv1.3',agent:false,
        timeout:180000,
        checkServerIdentity:(hostname,cert)=>{
          const err=tls.checkServerIdentity(hostname,cert);
          if(err)return err;
          if(!cert?.raw||sha(cert.raw)!==credentials.serverLeafSha256)
            return Error('RC012_OWNER_J01_BIND_SERVER_PIN_CHANGED');
        },
        headers:{'content-type':'application/json',
          'content-length':payload.length,
          'mcp-protocol-version':'2026-07-28',
          'mcp-method':'tools/call',
          'mcp-name':'v2_private_owner_bind'}
      },res=>{
        const parts=[];let total=0;
        res.on('data',bytes=>{
          total+=bytes.length;
          if(total>4096){req.destroy(Error('RC012_OWNER_J01_RESPONSE_TOO_LARGE'));return;}
          parts.push(bytes);
        });
        res.on('error',reject);
        res.on('end',()=>resolve({
          code:res.statusCode,
          authenticated:res.socket.authorized===true,
          body:Buffer.concat(parts,total)
        }));
      });
      req.on('timeout',()=>req.destroy(Error('RC012_OWNER_J01_BIND_TIMEOUT')));
      req.on('error',reject);
      req.end(payload);
    });
    let value;
    try{value=JSON.parse(response.body.toString('utf8'));}
    catch{fail('RC012_OWNER_J01_BIND_RESPONSE_INVALID');}
    if(response.code!==200||response.authenticated!==true
      ||value?.jsonrpc!=='2.0'||value.id!==93116
      ||value.result?.resultType!=='complete'
      ||value.result?.isError!==false
      ||!Array.isArray(value.result.content)
      ||value.result.content.length!==1
      ||value.result.content[0]?.type!=='text'
      ||value.result.content[0].text!==
        'Native owner session approved. Exact tool grants are still required.')
      fail('RC012_OWNER_J01_BIND_NOT_APPROVED');
    const after=await owner.getOwnerSessionSnapshot();
    if(after.ownerSidHash!==before.ownerSidHash
      ||after.osSessionId!==before.osSessionId)
      fail('RC012_OWNER_J01_BIND_OWNER_CHANGED');
    return Object.freeze({
      schema:'rc012-owner-j01-explicit-local-bind-result-v1',
      profile,protectedPort:port,
      nativeOwnerSessionBound:true,
      ownerVisibleConsentGranted:true,
      tlsPinned:true,
      signedWorkerGrantIssued:false,
      currentChatConnectorVerified:false,
      mainChatRouteChanged:false
    });
  }catch(error){
    if(typeof error?.code==='string'
      &&/^RC012_OWNER_J01_[A-Z0-9_]{3,110}$/.test(error.code))
      throw error;
    fail('RC012_OWNER_J01_BIND_DENIED');
  }finally{
    credentials?.key?.fill?.(0);
  }
}


// Actual product full-power read-only tool trial through the pinned owner mTLS
// lane, not the current ChatGPT connector. Fixed canonical repository README:
// success proves the signed Worker policy actually admitted a non-reserved
// host tool, while it NEVER proves current-chat G01 or a route cutover.
export async function inspectWindowsProductionProtectedTool(){
  if(process.platform!=='win32')
    fail('RC012_PROTECTED_TOOL_WINDOWS_REQUIRED');
  const profile='chatgpt-remote-commander';
  const port=53198;
  const file=path.win32.join(os.userInfo().homedir,
    'source','repos','.rc012-product-finalization-worktree','README.md');
  if(!fs.existsSync(file)||!fs.lstatSync(file).isFile())
    fail('RC012_PROTECTED_TOOL_FIXED_README_UNAVAILABLE');
  let credentials;
  try{
    credentials=await nativeOwnerCredentials('windows',profile);
    const payload=Buffer.from(JSON.stringify({
      jsonrpc:'2.0',id:93117,method:'tools/call',
      params:{name:'read_text',arguments:{path:file},
        _meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28',
          'io.modelcontextprotocol/clientCapabilities':{},
          'io.modelcontextprotocol/clientInfo':{
            name:'rc012-native-protected-readonly-tool-probe',version:'1.0.0'}}}
    }));
    const response=await new Promise((resolve,reject)=>{
      const req=https.request({
        hostname:'127.0.0.1',port,path:'/mcp',method:'POST',
        cert:credentials.cert,key:credentials.key,ca:credentials.ca,
        rejectUnauthorized:true,minVersion:'TLSv1.3',agent:false,
        timeout:12000,signal:AbortSignal.timeout(14000),
        checkServerIdentity:(hostname,cert)=>{
          const err=tls.checkServerIdentity(hostname,cert);
          if(err)return err;
          if(!cert?.raw||sha(cert.raw)!==credentials.serverLeafSha256)
            return Error('RC012_PROTECTED_TOOL_SERVER_PIN_MISMATCH');
        },
        headers:{'content-type':'application/json',
          'content-length':payload.length,
          'mcp-protocol-version':'2026-07-28',
          'mcp-method':'tools/call','mcp-name':'read_text'}
      },res=>{
        let total=0;const chunks=[];
        res.on('data',bytes=>{
          total+=bytes.length;
          if(total>131072){
            req.destroy(Error('RC012_PROTECTED_TOOL_RESPONSE_TOO_LARGE'));return;
          }
          chunks.push(bytes);
        });
        res.on('error',reject);
        res.on('end',()=>resolve({
          httpStatus:res.statusCode,
          authenticated:res.socket.authorized===true,
          body:Buffer.concat(chunks,total)
        }));
      });
      req.on('timeout',()=>req.destroy(Error('RC012_PROTECTED_TOOL_TIMEOUT')));
      req.on('error',reject);
      req.end(payload);
    });
    let decoded;
    try{decoded=JSON.parse(response.body.toString('utf8'));}
    catch{fail('RC012_PROTECTED_TOOL_RESPONSE_INVALID');}
    const approved=response.httpStatus===200
      &&response.authenticated===true
      &&decoded?.jsonrpc==='2.0'&&decoded.id===93117
      &&decoded.result?.resultType==='complete'
      &&decoded.result?.isError===false
      &&Array.isArray(decoded.result.content)
      &&decoded.result.content.length>=1
      &&decoded.result.content[0]?.type==='text'
      &&typeof decoded.result.content[0].text==='string'
      &&decoded.result.content[0].text.length>0;
    return Object.freeze({
      schema:'rc012-owner-protected-readonly-host-tool-v1',
      platform:'windows',profile,protectedPort:port,
      ownerPinnedMtlsAuthenticated:response.authenticated===true,
      fixedReadTextAdmitted:approved,
      nonReservedHostToolExecuted:approved,
      productionReadOnlyToolReady:approved,
      protocolStatusClass:[200,400,401,403,404,429,500,502,503,504]
        .includes(response.httpStatus)?'MCP_'+response.httpStatus:'MCP_OTHER',
      rejectionClass:new Set(['private_session_required',
        'private_session_mismatch','private_session_route_mismatch',
        'private_operation_route_mismatch','trusted_transport_required',
        'untrusted_tool_route','not_found','method_not_allowed'])
        .has(decoded?.error)?decoded.error:'UNCLASSIFIED',
      rpcResultClass:decoded?.result?.resultType==='complete'?'COMPLETE':
        decoded?.error?'RPC_ERROR':'NO_COMPLETED_RESULT',
      rpcErrorCode:Number.isSafeInteger(decoded?.error?.code)?decoded.error.code:null,
      signedWorkerGrantIssuedHere:false,
      ownerApprovalRequestedHere:false,
      currentChatConnectorVerified:false,
      mainChatRouteChanged:false
    });
  }catch(error){
    // The fixed read-only diagnostic cannot wait beyond Commander transport.
    // Distinguish an idle or unresponsive protected RPC from a verified denial.
    // Never print error messages, TLS material or owner identity.
    if(error?.code==='ABORT_ERR'||error?.code==='ETIMEDOUT'
      ||error?.message==='RC012_PROTECTED_TOOL_TIMEOUT')
      fail('RC012_PROTECTED_TOOL_TIMEOUT');
    if(typeof error?.code==='string'
      &&/^RC012_PROTECTED_TOOL_[A-Z0-9_]{3,110}$/.test(error.code))
      throw error;
    fail('RC012_PROTECTED_TOOL_NOT_ADMITTED');
  }finally{credentials?.key?.fill?.(0);}
}
