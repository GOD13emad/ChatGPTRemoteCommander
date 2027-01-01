"""NativeAOT source-only constructor delta. No product image/auth/test execution."""
import pathlib, json, os, hashlib, subprocess, datetime, struct, xml.etree.ElementTree as ET
root=pathlib.Path(__file__).resolve().parent
frozen=pathlib.Path(r'G:\CodexWork\RemoteCommander_ConnectionRecovery_20261027\commander-one-local-owner-session-r81')
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
q=root/'native-d';assert not q.exists(),'CONSUMED_NO_REPLAY';q.mkdir()
source=json.loads((frozen/'SOURCE_MANIFEST_C.json').read_text('utf-8-sig'))
delivery=json.loads((frozen/'DELIVERY_MANIFEST_C.json').read_text('utf-8-sig'))
candidate=json.loads((root/'CANDIDATE_MANIFEST.json').read_text('utf-8'))
annex=json.loads((frozen/'contract/BUILD_INPUTS_ANNEX_C.json').read_text('utf-8-sig'))
assert sha(root/'CANDIDATE_MANIFEST.json')=='529389cfca9af662c45f86041eea61f0b8568e9bc20414f5c7f7d93d3d9569df'
assert sha(root/'LocalTransaction.cs')==candidate['candidateFileSha256']
for x in candidate['files']+candidate['managedCompileAndFixtureArtifacts']:assert sha(root/x['path'])==x['sha256']
for x in source['sourceFiles']+source['frozenDependencies']+annex['inputs']:
 p=pathlib.Path(x['path']);p=p if p.is_absolute()else frozen/p;assert sha(p)==x['sha256']
assert all(sha(frozen/x['path'])==x['sha256']for x in delivery['files'])
pkg=json.loads(pathlib.Path(annex['inputs'][4]['path']).read_bytes());pkg=pkg if isinstance(pkg,list)else pkg.get('files',pkg.get('entries',[]));pkg=[x for x in pkg if x.get('role')=='verified-build-package-file'];assert len(pkg)==687 and all(sha(pathlib.Path(x['target']))==x['sha256']for x in pkg)
project=root/'OwnerLocalSession.NativeD.csproj'
pre=[{'path':str(p),'sha256':sha(p),'bytes':p.stat().st_size}for p in [project,root/'LocalTransaction.cs',root/'COMPILE_NATIVE_D_ONCE.py']]
env={k:v for k,v in os.environ.items()if k.lower()not in {'path','dotnet_startup_hooks','dotnet_root','psmodulepath','node_options','node_path'}}
env.update({'Path':r'C:\Program Files\dotnet;C:\Windows\System32;C:\Windows','PSModulePath':r'C:\Windows\System32\WindowsPowerShell\v1.0\Modules','DOTNET_GENERATE_ASPNET_CERTIFICATE':'false','DOTNET_CLI_TELEMETRY_OPTOUT':'1','DOTNET_SKIP_FIRST_TIME_EXPERIENCE':'1','DOTNET_NOLOGO':'1','DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE':'true','DOTNET_CLI_HOME':str(q/'home'),'NUGET_PACKAGES':r'G:\CodexWork\RC1R78AuthAot\packages','NUGET_HTTP_CACHE_PATH':str(q/'http'),'NUGET_PLUGINS_CACHE_PATH':str(q/'plugins'),'NUGET_SCRATCH':str(q/'scratch'),'TEMP':str(q/'temp'),'TMP':str(q/'temp'),'DOTNET_PROCESSOR_COUNT':'2'})
for n in ['home','http','plugins','scratch','temp']:(q/n).mkdir()
dotnet=pathlib.Path(r'C:\Program Files\dotnet\dotnet.exe');phases=[];failure=None
facts={'dotnetSha256':sha(dotnet),'verifiedSharedBuildPackageFiles':687,'runtimeFrameworkVersion':'10.0.14','ilcPackageVersion':'10.0.14','onlyProductionCsReplacement':'native/LocalTransaction.cs','baselineFileSha256':candidate['baselineFileSha256'],'candidateFileSha256':candidate['candidateFileSha256'],'freshQualification':'constructor baseline7fail/1pass -> candidate8pass/0fail + full managed production source compile in qa-b/RECEIPT.json','inheritedUnchangedQualification':{'nativeBReceiptSha256':'2cb1f25b67b3ce3c9da023c3e871577957c6ceba8d5001a4552a201ad763af1d','localCases':26,'frozenCryptoCases':23,'sum':49,'uiCReceiptSha256':'77c1fe317a95a511d141ef0e7f80d522d1b88566847dc77ee2b974687d1a866a','uiAbsenceCloseCases':7,'replayed':False,'scope':'prior native49 and UI7 remain frozen-C evidence for unchanged mechanisms, not execution/positive auth proof of D'}}
def run(name,args):
 print(json.dumps({'phase':name,'state':'START'}),flush=True);p=subprocess.run([str(x)for x in args],cwd=q,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=240,creationflags=subprocess.CREATE_NO_WINDOW);(q/(name+'.stdout.log')).write_bytes(p.stdout);(q/(name+'.stderr.log')).write_bytes(p.stderr);phases.append({'phase':name,'exitCode':p.returncode});assert p.returncode==0,name;return p
try:
 # Publish restores in SDK publishing context. Do not separately restore an
 # apphost that NativeAOT itself does not use; do not override version pins.
 args=[dotnet,'publish',project,'-c','Release','-o',q/'out','-m:1','-p:IlcOptimizationPreference=Size','-p:NuGetAudit=false','-p:RestoreConfigFile='+annex['inputs'][3]['path'],'-p:BaseIntermediateOutputPath='+str(q/'obj')+os.sep,'-p:BaseOutputPath='+str(q/'bin')+os.sep]
 facts['publishArguments']=[str(x)for x in args];run('native-d-publish-with-offline-implicit-restore',args)
 exe=q/'out/CommanderOwnerLocalSession.exe';b=exe.read_bytes();pe=struct.unpack_from('<I',b,0x3c)[0];opt=pe+24;assert b[pe:pe+4]==b'PE\0\0'and struct.unpack_from('<H',b,pe+4)[0]==0x8664;assert struct.unpack_from('<II',b,opt+112+14*8)==(0,0)
 rva,size=struct.unpack_from('<II',b,opt+112+10*8);off=None
 for i in range(struct.unpack_from('<H',b,pe+6)[0]):
  at=opt+struct.unpack_from('<H',b,pe+20)[0]+i*40;vs,va,rs,rp=struct.unpack_from('<IIII',b,at+8)
  if va<=rva<va+max(vs,rs):off=rp+rva-va
 assert off is not None and struct.unpack_from('<H',b,off+78)[0]==0x800
 facts['nativeArtifact']={'path':str(exe),'sha256':sha(exe),'bytes':len(b),'clrDirectoryZero':True,'dependentLoadFlags':2048,'executed':False}
 mt=pathlib.Path(r'C:\Program Files (x86)\Windows Kits\10\bin\10.0.26100.0\x64\mt.exe');run('extract-native-d-manifest',[mt,'-nologo','-inputresource:'+str(exe)+';#1','-out:'+str(q/'native.manifest')]);levels=ET.parse(q/'native.manifest').findall('.//{urn:schemas-microsoft-com:asm.v3}requestedExecutionLevel');assert len(levels)==1 and levels[0].get('level')=='asInvoker'and levels[0].get('uiAccess')=='false';facts['nativeAsInvoker']=True;facts['extractedManifestSha256']=sha(q/'native.manifest')
except Exception as error:failure=type(error).__name__+':'+str(error)
finally:
 unchanged=all(sha(frozen/x['path'])==x['sha256']for x in delivery['files']);inputstable=all(sha(pathlib.Path(x['path']))==x['sha256']for x in pre)
 result={'schema':'RC_R82_NATIVE_D_CONSTRUCTOR_CLEANUP_SOURCE_COMPILE_V1','utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'PASS_NATIVE_D_SOURCE_COMPILE_ONLY_NOT_INSTALLED_OR_AUTH_ACCEPTED'if failure is None and unchanged and inputstable else'FAIL_NO_REPLAY','failure':failure,'phases':phases,'facts':facts,'sourceFiles':pre,'candidateManagedFixtureManifestSha256':sha(root/'CANDIDATE_MANIFEST.json'),'frozenR81DeliveryUnchanged':unchanged,'candidateInputsUnchanged':inputstable,'productImageExecuted':False,'uacTaskKeyPolicyAuthJobCoreOrNetworkOperation':False,'realOwnerAuthenticationVisualRuntime':'UNPROVEN','deployed':False,'completeProviderUacPendingLifetime':'UNPROVEN_ACCEPTANCE_DEBT'}
 (q/'RECEIPT.json').write_text(json.dumps(result,indent=2),encoding='utf-8');print(json.dumps({'status':result['status'],'failure':failure,'frozenR81DeliveryUnchanged':unchanged}),flush=True)
if failure is not None or not unchanged or not inputstable:raise SystemExit(2)
