// File inventory only: no release approval, signing, installation or publishing.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {nativeV012ReleaseAssetSet,nativeV012DevCandidateAssetSet} from './release-admission-0.12.mjs';
import {hashBoundNativeCandidate} from './signed-native-provenance.mjs';

const deny=()=>{throw Error('RC012_NATIVE_RELEASE_INVENTORY_DENIED');};
export async function inspectNativeReleaseInventory({version,directory,channel='stable'}={}){
 const pattern=channel==='stable'?/^0\.12\.(?:0|[1-9][0-9]*)$/:
   channel==='development'?/^0\.12\.0-dev\.[1-9][0-9]*$/:null;
 if(!pattern||typeof version!=='string'||!pattern.test(version)
    ||typeof directory!=='string'||!path.isAbsolute(directory))deny();
 // Local CLI directory is an explicit input, but it must name one real
 // canonical directory throughout the inventory operation.
 if(path.normalize(directory)!==directory||path.relative(directory,fs.realpathSync.native(directory))!=='')deny();
 const canonical=fs.realpathSync.native(directory);
 const expected=path.normalize(directory);
 if(process.platform==='win32'
   ?canonical.toLowerCase()!==expected.toLowerCase()
   :canonical!==expected)deny();
 const root=fs.lstatSync(directory,{bigint:true});
 if(!root.isDirectory()||root.isSymbolicLink()
    ||(process.platform!=='win32'
        &&(root.uid!==BigInt(process.getuid())||(root.mode&0o022n)!==0n)))deny();
 const sameRoot=()=>{
  const st=fs.lstatSync(directory,{bigint:true});
  if(!st.isDirectory()||st.isSymbolicLink()||st.dev!==root.dev||st.ino!==root.ino
    ||st.mode!==root.mode||st.mtimeNs!==root.mtimeNs||st.ctimeNs!==root.ctimeNs
    ||path.relative(directory,fs.realpathSync.native(directory))!==''
    ||(process.platform!=='win32'&&(st.uid!==root.uid||(st.mode&0o022n)!==0n)))deny();
 };
 const entries=fs.readdirSync(directory,{withFileTypes:true});
 sameRoot();
 const names=['Remote-Commander-Unified-'+version+'-Windows-x64.exe',
              'Remote-Commander-Unified-'+version+'-Linux-amd64.deb'];
 if(entries.length!==names.length||entries.some(e=>!e.isFile()||e.isSymbolicLink()||!names.includes(e.name)))deny();
 const assets=[];
 for(const name of names){
  sameRoot();
  // Reuse the same bounded descriptor/hash identity check as the signed
  // native candidate verifier. A hash inventory is not publisher trust.
  const filename=path.join(directory,name);
  let candidate;
  try{candidate=hashBoundNativeCandidate(filename);}catch{deny();}
  sameRoot();
  assets.push({name,state:'uploaded',size:Number(candidate.snapshot.size),digest:'sha256:'+candidate.sha256});
 }
 sameRoot();
 const release={tag_name:'v'+version,assets,
   ...(channel==='development'?{channel,draft:true,prerelease:true}:{})};
 const validate=channel==='development'?nativeV012DevCandidateAssetSet:nativeV012ReleaseAssetSet;
 if(!validate(release))deny();
 return {schema:'rc012-native-release-inventory-v1',version,...release,
   inventoryOnly:true,publicationApproved:false,provenanceVerified:false};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const dev=process.argv.length===5&&process.argv[4]==='--development';
  if(process.argv.length!==4&&!dev)deny();
  const result=await inspectNativeReleaseInventory({version:process.argv[2],directory:process.argv[3],
    channel:dev?'development':'stable'});
  process.stdout.write(JSON.stringify(result)+'\n');
 }catch(e){console.error('RC012_NATIVE_RELEASE_INVENTORY_DENIED');process.exitCode=2;}
}
