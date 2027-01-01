"""One source compile and isolated failure-path comparison. Never executes product/auth code."""
import pathlib, json, hashlib, subprocess, os, datetime

root = pathlib.Path(__file__).resolve().parent
# The fixed canonical frozen source is external to this candidate directory.
frozen = pathlib.Path(r'G:\CodexWork\RemoteCommander_ConnectionRecovery_20261027\commander-one-local-owner-session-r81')
qa = root / 'qa-b'
assert not qa.exists(), 'CONSUMED_NO_REPLAY'
qa.mkdir()
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
source = json.loads((frozen / 'SOURCE_MANIFEST_C.json').read_text('utf-8-sig'))
delivery = json.loads((frozen / 'DELIVERY_MANIFEST_C.json').read_text('utf-8-sig'))
annex = json.loads((frozen / 'contract/BUILD_INPUTS_ANNEX_C.json').read_text('utf-8-sig'))
rows = source['sourceFiles'] + source['frozenDependencies'] + annex['inputs']
for row in rows:
    p = pathlib.Path(row['path']); p = p if p.is_absolute() else frozen / p
    assert sha(p) == row['sha256'], 'FROZEN_INPUT_CHANGED'
for row in delivery['files']:
    assert sha(frozen / row['path']) == row['sha256'], 'FROZEN_DELIVERY_CHANGED'
owner = json.loads((root / 'OWNER.json').read_text('utf-8'))
assert sha(root / 'LocalTransaction.cs') == owner['candidateLocalTransactionSha256']
cachemap = json.loads(pathlib.Path(annex['inputs'][4]['path']).read_text('utf-8-sig'))
cachemap = cachemap if isinstance(cachemap, list) else cachemap.get('files', cachemap.get('entries', []))
packages = [p for p in cachemap if p.get('role') == 'verified-build-package-file']
assert len(packages) == 687
assert all(sha(pathlib.Path(p['target'])) == p['sha256'] for p in packages), 'FROZEN_COMPILER_CACHE_CHANGED'
env = {k:v for k,v in os.environ.items() if k.lower() not in {'path','dotnet_startup_hooks','dotnet_root','psmodulepath','node_options','node_path'}}
env.update({'Path':r'C:\Program Files\dotnet;C:\Windows\System32;C:\Windows',
 'PSModulePath':r'C:\Windows\System32\WindowsPowerShell\v1.0\Modules',
 'DOTNET_GENERATE_ASPNET_CERTIFICATE':'false','DOTNET_CLI_TELEMETRY_OPTOUT':'1',
 'DOTNET_SKIP_FIRST_TIME_EXPERIENCE':'1','DOTNET_NOLOGO':'1',
 'DOTNET_CLI_HOME':str(qa/'sdk-home'),'NUGET_PACKAGES':r'G:\CodexWork\RC1R78AuthAot\packages',
 'NUGET_HTTP_CACHE_PATH':str(qa/'http'),'NUGET_PLUGINS_CACHE_PATH':str(qa/'plugins'),
 'NUGET_SCRATCH':str(qa/'scratch'),'TEMP':str(qa/'temp'),'TMP':str(qa/'temp'),
 'DOTNET_PROCESSOR_COUNT':'2'})
for n in ['sdk-home','http','plugins','scratch','temp']:(qa/n).mkdir()
dotnet = r'C:\Program Files\dotnet\dotnet.exe'
phases=[]; facts={'verifiedExistingCompilerPackageFiles':len(packages),'dotnetSha256':sha(pathlib.Path(dotnet)),'buildScope':'Current installed SDK 10.0.405; managed C# source compile only; UseAppHost=false, SelfContained=false, PublishAot=false; fixture dotnet DLL runs with installed runtime patch roll-forward. No native AOT output or unchanged native qualification replay.'};failure=None
def run(name,args,expected=0):
    print(json.dumps({'phase':name,'state':'START'}),flush=True)
    p=subprocess.run(args,cwd=root,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=180,creationflags=subprocess.CREATE_NO_WINDOW)
    (qa/(name+'.stdout.log')).write_bytes(p.stdout);(qa/(name+'.stderr.log')).write_bytes(p.stderr)
    phases.append({'phase':name,'exitCode':p.returncode,'expected':expected})
    assert p.returncode==expected, name
    return p
def build(name,project):
    props=['-p:BaseIntermediateOutputPath='+str(qa/('obj-'+name))+os.sep,
           '-p:BaseOutputPath='+str(qa/('bin-'+name))+os.sep,'-p:NuGetAudit=false',
           '-p:UseAppHost=false','-p:SelfContained=false','-p:PublishAot=false']
    run(name+'-restore',[dotnet,'restore',str(project),'--configfile',annex['inputs'][3]['path']]+props)
    run(name+'-compile',[dotnet,'build',str(project),'--no-restore','-c','Release','-o',str(qa/name),'-m:1']+props)
try:
    build('baseline-fixture',root/'ConstructorFailureBaseline.csproj')
    p=run('baseline-constructor-failure-cases',[dotnet,str(qa/'baseline-fixture/ConstructorFailureFixture.dll'),str(qa/'baseline-owned-files')],2)
    facts['baselineFixture']=json.loads(p.stdout);assert facts['baselineFixture']['fail']==7 and facts['baselineFixture']['pass']==1
    build('delta-fixture',root/'ConstructorFailureFixture.csproj')
    p=run('delta-constructor-failure-cases',[dotnet,str(qa/'delta-fixture/ConstructorFailureFixture.dll'),str(qa/'delta-owned-files')])
    facts['deltaFixture']=json.loads(p.stdout);assert facts['deltaFixture']['fail']==0 and facts['deltaFixture']['pass']==8
    build('production-source-compile',root/'OwnerLocalSession.ConstructorDelta.csproj')
except Exception as error:
    failure=type(error).__name__+':'+str(error)
finally:
    unchanged=all(sha(frozen/row['path'])==row['sha256'] for row in delivery['files'])
    result={'schema':'RC_R82_CONSTRUCTOR_CLEANUP_DELTA_QUALIFICATION_B_V1',
      'utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),
      'status':'PASS_SOURCE_COMPILE_ISOLATED_CONSTRUCTOR_FAILURE_DELTA_ONLY' if failure is None and unchanged else 'FAIL',
      'failure':failure,'phases':phases,'facts':facts,'frozenR81DeliveryUnchanged':unchanged,
      'candidateLocalTransactionSha256':sha(root/'LocalTransaction.cs'),
      'baselineLocalTransactionSha256':owner['baselineLocalTransactionSha256'],
      'productNativeImageExecuted':False,'protectedPolicyRootAuthIo':False,
      'realOwnerLoginVisualRuntime':'UNPROVEN','deployed':False,'nativeAotPublished':False,
      'fixtureMeaning':'Exact changed LocalTransaction compiled with fixture-only local non-authority dependencies. Real production source compiled separately; no synthetic login acceptance.'}
    (qa/'RECEIPT.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
    print(json.dumps({'status':result['status'],'failure':failure,'frozenR81DeliveryUnchanged':unchanged}),flush=True)
if failure is not None or not unchanged:raise SystemExit(2)
