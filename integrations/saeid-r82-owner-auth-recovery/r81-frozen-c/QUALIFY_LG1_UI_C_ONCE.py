"""Source/compile/negative/privacy milestone only; no installed auth, UAC or protected task call."""
import pathlib,os,json,hashlib,subprocess,datetime,struct,xml.etree.ElementTree as ET,re
r=pathlib.Path(__file__).resolve().parent;base=r.parent;s=pathlib.Path(r'G:\CodexWork\RC1R81LocalSession');q=r/'qa/ui-c';assert not q.exists();q.mkdir();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();assert json.loads((s/'OWNER.json').read_text())['sourceRoot']==str(r)
inputs=json.loads((r/'contract/FROZEN_SOURCE_INPUTS.json').read_text())['files']+json.loads((r/'contract/UI_FROZEN_INPUTS.json').read_text())['files'];assert all(sha(pathlib.Path(x['path']))==x['sha256'] for x in inputs)
packages=json.loads((base/'commander-one-integration-r78/reviews/durable/local-owner-auth/native-consent-aot/qa-f/TRANSFER.json').read_text());packages=packages if isinstance(packages,list) else packages.get('files',packages.get('entries',[]));packages=[p for p in packages if p.get('role')=='verified-build-package-file'];assert len(packages)==687;assert all(sha(pathlib.Path(p['target']))==p['sha256'] for p in packages)
source=[{'path':str(p),'sha256':sha(p),'bytes':p.stat().st_size} for folder in [r/'native',r/'overlay'] for p in folder.rglob('*') if p.is_file()];(q/'SOURCE_PRE.json').write_text(json.dumps(source,indent=2),encoding='utf-8');phases=[];facts={'verifiedSharedBuildPackageFiles':len(packages)};failure=None
env={k:v for k,v in os.environ.items() if k.lower() not in {'path','dotnet_startup_hooks','dotnet_root','psmodulepath','node_options','node_path'}};env.update({'Path':r'C:\Program Files\dotnet;C:\Windows\System32;C:\Windows','PSModulePath':r'C:\Windows\System32\WindowsPowerShell\v1.0\Modules','DOTNET_GENERATE_ASPNET_CERTIFICATE':'false','DOTNET_CLI_TELEMETRY_OPTOUT':'1','DOTNET_SKIP_FIRST_TIME_EXPERIENCE':'1','DOTNET_NOLOGO':'1','DOTNET_CLI_HOME':str(s/'home-c'),'NUGET_PACKAGES':r'G:\CodexWork\RC1R78AuthAot\packages','NUGET_HTTP_CACHE_PATH':str(s/'http-c'),'NUGET_PLUGINS_CACHE_PATH':str(s/'plugins-c'),'NUGET_SCRATCH':str(s/'scratch-c'),'TEMP':str(s/'temp-c'),'TMP':str(s/'temp-c'),'DOTNET_PROCESSOR_COUNT':'2'})
for n in ['home-c','http-c','plugins-c','scratch-c','temp-c']:(s/n).mkdir()
dotnet=r'C:\Program Files\dotnet\dotnet.exe';node=r'C:\Program Files\nodejs\node.exe';facts['tools']=[{'path':p,'sha256':sha(pathlib.Path(p))} for p in [dotnet,node]]
def run(name,args,expected=0):
 print(json.dumps({'phase':name,'status':'START'}),flush=True);p=subprocess.run(args,cwd=s,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=180,creationflags=subprocess.CREATE_NO_WINDOW);(q/(name+'.stdout.log')).write_bytes(p.stdout);(q/(name+'.stderr.log')).write_bytes(p.stderr);phases.append({'phase':name,'exitCode':p.returncode,'expected':expected});assert p.returncode==expected,name;return p
def compile(name,project,extra=[],native=True):
 props=['-p:BaseIntermediateOutputPath='+str(s/('obj-'+name))+os.sep,'-p:BaseOutputPath='+str(s/('bin-'+name))+os.sep,'-p:NuGetAudit=false']+extra;run(name+'-restore',[dotnet,'restore',str(project),'--configfile',str(s/'NuGet.offline.config')]+props)
 run(name+'-compile',[dotnet,'publish' if native else 'build',str(project),'--no-restore','-c','Release','-o',str(s/name),'-m:1']+(['-p:IlcOptimizationPreference=Size'] if native else [])+props)
def native(exe):
 b=exe.read_bytes();h=struct.unpack_from('<I',b,0x3c)[0];opt=h+24;assert struct.unpack_from('<II',b,opt+112+14*8)==(0,0);rva,size=struct.unpack_from('<II',b,opt+112+10*8);off=None
 for i in range(struct.unpack_from('<H',b,h+6)[0]):
  at=opt+struct.unpack_from('<H',b,h+20)[0]+i*40;vs,va,rs,raw=struct.unpack_from('<IIII',b,at+8)
  if va<=rva<va+max(vs,rs):off=raw+rva-va
 assert off is not None and struct.unpack_from('<H',b,off+78)[0]==0x800
 return {'path':str(exe),'sha256':sha(exe),'bytes':len(b),'clrDirectoryZero':True,'dependentLoadFlags':2048}
try:
 prior=json.loads((r/'qa/lg1-b/RECEIPT.json').read_bytes().decode('utf-8'));assert prior['status']=='PASS_LG1_NATIVE_UI_CONTROLLER_COMPILE_NEGATIVE_PRIVACY_ONLY_NOT_AUTH_ACCEPTANCE'
 unchanged=[x for x in prior['sourceFiles'] if '/native/' in x['path'].replace('\\','/') or x['path'].endswith('NativeOwnerSessionClient.cs') or x['path'].endswith('.mjs') or x['path'].endswith('.cjs')]
 assert all(sha(pathlib.Path(x['path']))==x['sha256'] for x in unchanged)
 facts['inheritedNativeControllerQualification']={'receiptPath':str(r/'qa/lg1-b/RECEIPT.json'),'receiptSha256':sha(r/'qa/lg1-b/RECEIPT.json'),'providerNativeSha256':prior['facts']['providerApprovalSameBytes']['sha256'],'unchangedSourceFiles':unchanged,'noReplayOfPassedNativeTests':True}
 ui=r/'overlay/tools/one-install/native-ui-source/RemoteCommanderLG1.csproj';compile('ui-c',ui,native=False);facts['uiArtifacts']=[{'path':str(p),'sha256':sha(p),'bytes':p.stat().st_size} for p in (s/'ui-c').iterdir() if p.is_file()]
 compile('ui-negative-c',ui,['-p:UiOwnerFixtureOnly=true','-p:StartupObject=RemoteCommander.UiBridgeNegativeQA','-p:AssemblyName=RemoteCommanderOwnerUiQA'],native=False);p=run('ui-absence-and-close-drain-no-window-no-native-no-uac',[str(s/'ui-negative-c/RemoteCommanderOwnerUiQA.exe')]);facts['uiNegative']=json.loads(p.stdout);assert facts['uiNegative']['pass']==7 and facts['uiNegative']['fail']==0 and facts['uiNegative']['nativeStarted'] is False
 assert all(sha(pathlib.Path(x['path']))==x['sha256'] for x in inputs+source)

except Exception as e:failure=type(e).__name__+':'+str(e)
receipt={'schema':'r81-lg1-ui-close-drain-qualification-c-v1','utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'PASS_LG1_UI_CLOSE_DRAIN_COMPILE_NEGATIVE_ONLY_NOT_AUTH_ACCEPTANCE' if failure is None else 'FAIL_LG1_UI_C_SOURCE_QA_NO_RUNTIME','failure':failure,'phases':phases,'facts':facts,'sourceFiles':source,'frozenInputs':inputs,'actualOwnerApprovalAuthUiAcceptance':'UNPROVEN','protectedAuthorityOrKeysAuthTaskProxyCalled':False,'uacOpened':False,'sourceOnly':True,'installedVersionChanged':False,'activeJobsStoppedOrReplayed':False};(q/'RECEIPT.json').write_text(json.dumps(receipt,indent=2),encoding='utf-8');print(json.dumps({'status':receipt['status'],'failure':failure,'facts':facts}));raise SystemExit(0 if failure is None else 2)
