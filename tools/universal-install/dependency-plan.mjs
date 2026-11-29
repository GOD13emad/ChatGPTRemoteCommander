// Read-only preflight for the single native installer. Never installs packages.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {windowsNativePowerShell} from './signed-native-provenance.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const schema='rc-native-dependency-plan-v1';
const check=(v,code)=>{if(!v)throw Object.assign(Error(code),{code});};
const json=(base,rel)=>JSON.parse(fs.readFileSync(path.join(base,rel),'utf8'));
const idPattern=/^[a-z][a-z0-9-]{1,63}$/;
const versionPattern=/^[0-9]+\.[0-9]+\.[0-9]+(?:-dev\.[0-9]+)?$/;
const hashPattern=/^[0-9a-f]{64}$/;
export function orderDependencies(nodes){
 check(Array.isArray(nodes)&&nodes.length>0&&nodes.length<=100,'DEPENDENCY_GRAPH_INVALID');
 const byId=new Map();
 for(const n of nodes){
  check(n&&idPattern.test(n.id)&&!byId.has(n.id)&&Array.isArray(n.requires)
   &&new Set(n.requires).size===n.requires.length,'DEPENDENCY_NODE_INVALID');
  byId.set(n.id,n);
 }
 const ordered=[],seen=new Set(),visiting=new Set();
 function visit(id){
  check(byId.has(id),'DEPENDENCY_UNKNOWN');
  check(!visiting.has(id),'DEPENDENCY_CYCLE');
  if(seen.has(id))return;
  visiting.add(id);
  for(const dep of byId.get(id).requires)visit(dep);
  visiting.delete(id);seen.add(id);ordered.push(byId.get(id));
 }
 for(const id of byId.keys())visit(id);
 return ordered;
}
export function dependencyGraph({base=root,platform,architecture='x64'}={}){
 check(['linux','windows'].includes(platform)&&['x64','arm64'].includes(architecture),'DEPENDENCY_PLATFORM_UNSUPPORTED');
 const c=json(base,'installer/universal-install-contract.json'),d=c.dependencyManagement;
 check(d?.schema===schema&&d.policy==='latest-compatible-qualified'
  &&d.effectsAuthority===c.nativeInstallAuthority
  &&d.automaticOsUpgrade===false&&d.liveEffectAccepted===false
  &&d.completeDependencyClosureAccepted===false
  &&Array.isArray(d.linuxPackages)&&Array.isArray(c.commonComponents)
  &&d.componentRequires&&Object.keys(d.componentRequires).sort().join()===c.commonComponents.slice().sort().join(),
 'DEPENDENCY_CONTRACT_INVALID');
 const pkg=json(base,'package.json'),gui=json(base,'packaging/unified/package.json');
 check(versionPattern.test(pkg.version)&&versionPattern.test(gui.devDependencies?.electron)
  &&versionPattern.test(d.linuxNodeVersion),'DEPENDENCY_VERSION_INVALID');
 const nodes=[];
 const add=(id,requires,mode,targetVersion,extra={})=>nodes.push({id,requires,mode,targetVersion,...extra});
 const linux=platform==='linux';
 if(linux){
  for(const row of d.linuxPackages){
   check(/^[a-z0-9][a-z0-9+.-]{0,63}$/.test(row.package)&&typeof row.required==='boolean'
    &&(row.minimum===undefined||/^[0-9]+(?:\.[0-9]+){1,2}$/.test(row.minimum)),'DEPENDENCY_OS_PACKAGE_INVALID');
   add(row.id,row.requires,'os-package',null,{package:row.package,minimum:row.minimum??null,required:row.required});
  }
 }else add('os-powershell',[],'inbox-runtime','5.1',{required:true});
 const baseDeps=linux?d.linuxPackages.filter(x=>x.required).map(x=>x.id):['os-powershell'];
 add('electron-runtime',baseDeps,'bundled',gui.devDependencies.electron);
 if(linux)add('node-runtime',baseDeps,'bundled',d.linuxNodeVersion);
 add('core-runtime',[linux?'node-runtime':'electron-runtime'],'component',pkg.version);
 const platformKey=platform+'-'+(architecture==='x64'?'amd64':architecture);
 for(const dep of ['tunnel-client','cua-driver']){
  const pin=json(base,'tools/'+dep+'-pin.json'),asset=pin.assets?.[platformKey];
  check(versionPattern.test(pin.version)&&asset&&hashPattern.test(asset.sha256)
   &&hashPattern.test(asset.binarySha256)
   &&(dep!=='tunnel-client'||hashPattern.test(asset.cloudflaredSha256)), 'DEPENDENCY_PIN_INVALID');
  const requires=['core-runtime'];
  if(dep==='cua-driver'&&linux)requires.push('os-libx11','os-libxi','os-libxkbcommon');
  add(dep,requires,'pinned-asset',pin.version,{asset:asset.file,sha256:asset.sha256,
   delivery:dep==='tunnel-client'&&linux&&architecture==='x64'?'native-deb-bundled':'native-delivery-not-yet-accepted'});
 }
 const browser=json(base,'installer/products.json').products.find(x=>x.id==='browser')?.platforms?.[platform];
 check(browser&&versionPattern.test(browser.version)&&hashPattern.test(browser.sha256),'DEPENDENCY_BROWSER_PIN_INVALID');
 add('browser-runtime',['core-runtime'],'conditional-artifact',browser.version,{sha256:browser.sha256});
 add('syncthing',['core-runtime'],'unqualified-external',null);
 add('local-ai-runtime',['core-runtime'],'unqualified-external',null);
 for(const id of c.commonComponents){
  const requires=[...d.componentRequires[id]];
  if(id==='gui-same-owner'&&linux)requires.push('os-python3-pil','os-python3-gi','os-xdotool','os-x11-utils');
  if(id==='core')requires.push('tunnel-client');
  add(id,requires,'component',pkg.version);
 }
 return orderDependencies(nodes);
}
function defaultRun(binary,args){
 const r=spawnSync(binary,args,{encoding:'utf8',timeout:5000,maxBuffer:128*1024,
  windowsHide:true,env:{...process.env,LC_ALL:'C',LANG:'C'}});
 return {code:r.status,stdout:r.stdout??'',stderr:r.stderr??'',unavailable:!!r.error||!!r.signal||r.status===null};
}
export function observeOsPackage(node,run=defaultRun){
 const name=node.package;
 check(node.mode==='os-package'&&/^[a-z0-9][a-z0-9+.-]{0,63}$/.test(name),'DEPENDENCY_OS_PACKAGE_INVALID');
 const installed=run('/usr/bin/dpkg-query',['-W','-f=${Status}|${Version}',name]);
 if(installed.unavailable||![0,1].includes(installed.code)
  ||installed.code===1&&!/no packages found matching/.test(installed.stderr??''))return {state:'INVENTORY_UNAVAILABLE'};
 let version=null;
 if(installed.code===0){
  const parts=installed.stdout.trim().split('|');
  if(parts.length!==2||parts[0]!=='install ok installed'||!parts[1])
   return {state:'REPAIR_REQUIRED'};
  version=parts[1];
 }
 const candidate=run('/usr/bin/apt-cache',['policy',name]);
 const match=candidate.code===0&&!candidate.unavailable
  ?candidate.stdout.match(/^\s*Candidate:\s*(\S+)\s*$/m):null;
 const target=match&&match[1]!=='(none)'?match[1]:null;
 const versionOk=v=>typeof v==='string'&&v.length<=128&&/^[A-Za-z0-9.+:~_-]+$/.test(v);
 if(version!==null&&!versionOk(version)||target!==null&&!versionOk(target))
  return {state:'INVENTORY_UNAVAILABLE'};
 const cmp=(a,op,b)=>{
  const x=run('/usr/bin/dpkg',['--compare-versions',a,op,b]);
  return !x.unavailable&&[0,1].includes(x.code)?x.code===0:null;
 };
 const minimum=node.minimum;
 if(minimum&&target){
  const ok=cmp(target,'ge',minimum);
  if(ok!==true)return {state:'QUALIFIED_TARGET_UNAVAILABLE',installedVersion:version,candidateVersion:target};
 }
 const qualified=version&&minimum?cmp(version,'ge',minimum):version!==null;
 if(qualified===null)return {state:'INVENTORY_UNAVAILABLE'};
 if(!version)return {state:target?'MISSING':'QUALIFIED_TARGET_UNAVAILABLE',installedVersion:null,candidateVersion:target};
 if(!target)return {state:qualified?'INSTALLED_TARGET_UNRESOLVED':'QUALIFIED_TARGET_UNAVAILABLE',installedVersion:version,candidateVersion:null};
 const upgrade=cmp(version,'lt',target);
 if(upgrade===null)return {state:'INVENTORY_UNAVAILABLE'};
 if(!qualified&&!upgrade)return {state:'QUALIFIED_TARGET_UNAVAILABLE',installedVersion:version,candidateVersion:target};
 return {state:upgrade?'UPDATE_AVAILABLE':'CURRENT_OR_NEWER',installedVersion:version,candidateVersion:target,
  candidateSource:'local-apt-cache-not-refreshed'};
}
export function createDependencyPlan({base=root,platform,architecture='x64',run=defaultRun,observe}={}){
 const graph=dependencyGraph({base,platform,architecture});
 const evidence=observe??(node=>{
  if(node.mode==='os-package')return observeOsPackage(node,run);
  if(node.mode==='inbox-runtime'){
   const r=run(windowsNativePowerShell(),['-NoLogo','-NoProfile','-NonInteractive','-Command',
    '[Console]::Write($PSVersionTable.PSVersion.ToString())']);
   const m=r.code===0&&!r.unavailable?r.stdout.trim().match(/^(\d+)\.(\d+)(?:\.\d+){0,2}$/):null;
   return m?{state:Number(m[1])===5&&Number(m[2])>=1||Number(m[1])>5?'CURRENT_OR_NEWER':'REPAIR_REQUIRED',
    installedVersion:r.stdout.trim()}:{state:'INVENTORY_UNAVAILABLE'};
  }
  return {state:node.mode==='unqualified-external'?'QUALIFIED_TARGET_UNAVAILABLE':'INVENTORY_REQUIRED'};
 });
 const result=[];
 for(const node of graph){
  const o=evidence(node);
  check(o&&['INVENTORY_UNAVAILABLE','INVENTORY_REQUIRED','REPAIR_REQUIRED','QUALIFIED_TARGET_UNAVAILABLE','MISSING','UPDATE_AVAILABLE','CURRENT_OR_NEWER','INSTALLED_TARGET_UNRESOLVED'].includes(o.state),'DEPENDENCY_OBSERVATION_INVALID');
  const blockedBy=node.requires.filter(id=>!result.find(x=>x.id===id)?.readyForNextStage);
  result.push({...node,...o,blockedBy,readyForNextStage:blockedBy.length===0&&o.state==='CURRENT_OR_NEWER'});
 }
 return {schema,platform,architecture,scope:'declared-direct-prerequisites',completeDependencyClosureAccepted:false,
  targetPolicy:'latest-compatible-qualified',changesApplied:false,installationAuthorized:false,
  allDeclaredReady:result.every(x=>x.readyForNextStage),ordered:result};
}
