[CmdletBinding()]
param([Parameter(Mandatory)][string]$Source)
$ErrorActionPreference='Stop'
$Source=(Resolve-Path -LiteralPath $Source -ErrorAction Stop).ProviderPath
$tokens=$null; $errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile($Source,[ref]$tokens,[ref]$errors)
if(@($errors).Count -ne 0){throw ('SOURCE_PARSE_INVALID_'+@($errors).Count)}
$runtimePath=Join-Path (Split-Path -Parent $Source) 'windows-supervisor-runtime.ps1'
$runtimeTokens=$null; $runtimeErrors=$null
$runtimeAst=[System.Management.Automation.Language.Parser]::ParseFile($runtimePath,[ref]$runtimeTokens,[ref]$runtimeErrors)
if(@($runtimeErrors).Count -ne 0){throw 'RECOVERY_RUNTIME_PARSE_INVALID'}
$routingPath=Join-Path (Split-Path -Parent $Source) 'supervisor-routing.ps1'
$routingTokens=$null; $routingErrors=$null
$routingAst=[System.Management.Automation.Language.Parser]::ParseFile($routingPath,[ref]$routingTokens,[ref]$routingErrors)
if(@($routingErrors).Count -ne 0){throw 'ROUTING_RUNTIME_PARSE_INVALID'}
$conditionNodes=@($runtimeAst.FindAll({
 param($n)
 $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
 $n.Name -ceq 'Test-RcPrimaryTunnelTransientCondition'
},$true))
if($conditionNodes.Count -ne 1){throw 'TRANSIENT_CONDITION_NOT_UNIQUE'}
. ([scriptblock]::Create($conditionNodes[0].Extent.Text))
$sampleNodes=@($runtimeAst.FindAll({
 param($n)
 $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
 $n.Name -ceq 'Test-RcPrimaryTunnelTrustedHealthSample'
},$true))
if($sampleNodes.Count -ne 1){throw 'TRUSTED_HEALTH_VALIDATOR_NOT_UNIQUE'}
. ([scriptblock]::Create($sampleNodes[0].Extent.Text))

$nodes=@($runtimeAst.FindAll({
 param($n)
 $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
 $n.Name -ceq 'Test-RcPrimaryTunnelTransientRecovery'
},$true))
if($nodes.Count -ne 1){throw 'TRANSIENT_POLICY_FUNCTION_ABSENT_OR_DUPLICATED'}
. ([scriptblock]::Create($nodes[0].Extent.Text))
$good=@{
 Profile='chatgpt-remote-commander';Status='degraded';
 FailureCategory='network_error';HttpStatus=0;
 DegradedAgeSeconds=181;LocalReady=$true;OwnerPinned=$true;
 ListenerOwned=$true;WrapperOwned=$true;CredentialReady=$true;AlreadyAttempted=$false
}
if((Test-RcPrimaryTunnelTransientRecovery @good) -ne $true){throw 'VALID_PRIMARY_CANDIDATE_REJECTED'}
$validSample=[pscustomobject]@{status='degraded';details=[pscustomobject]@{failure_category='network_error';http_status=0}}
if(-not(Test-RcPrimaryTunnelTrustedHealthSample $validSample)){throw 'VALID_TRANSIENT_HEALTH_REJECTED'}
foreach($valid in @(
 [pscustomobject]@{status='degraded';details=[pscustomobject]@{failure_category='network_error';http_status=0;error_code='ECONNRESET'}},
 [pscustomobject]@{status='degraded';details=[pscustomobject]@{failure_category='http_error';http_status=503;error_code='upstream_unavailable'}}
)){
 if(-not(Test-RcPrimaryTunnelTrustedHealthSample $valid)){throw 'VALID_CODED_TRANSIENT_REJECTED'}
}
foreach($badDetails in @(
 [pscustomobject]@{failure_category='network_error'},
 [pscustomobject]@{failure_category='network_error';http_status=$null},
 [pscustomobject]@{failure_category='network_error';http_status='0'},
 [pscustomobject]@{failure_category='network_error';http_status=0.0},
 [pscustomobject]@{failure_category='network_error';http_status=0;error_code='unsupported_country_region_territory'},
 [pscustomobject]@{failure_category='network_error';http_status=0;error_code='REGION_NOT_SUPPORTED'},
 [pscustomobject]@{failure_category='http_error';http_status=503;error_code='policy_denied'},
 [pscustomobject]@{failure_category='network_error';http_status=0;error_code=@{code='unsupported_country_region_territory'}},
 [pscustomobject]@{failure_category='http_error';http_status=403}
)){
 if(Test-RcPrimaryTunnelTrustedHealthSample ([pscustomobject]@{status='degraded';details=$badDetails})){throw 'UNTRUSTED_HEALTH_SAMPLE_RESTART_ALLOWED'}
}
$transient503=@{};foreach($k in $good.Keys){$transient503[$k]=$good[$k]}
$transient503.FailureCategory='http_error';$transient503.HttpStatus=503
if(-not(Test-RcPrimaryTunnelTransientRecovery @transient503)){throw 'HTTP_503_TRANSIENT_REJECTED'}
foreach($denial in @(401,403,429,500)){
 $blocked403=@{};foreach($k in $good.Keys){$blocked403[$k]=$good[$k]}
 $blocked403.FailureCategory='http_error';$blocked403.HttpStatus=$denial
 if(Test-RcPrimaryTunnelTransientRecovery @blocked403){throw ('HTTP_POLICY_DENIAL_RESTART_ALLOWED_'+$denial)}
}
$cases=@(
 @{Key='DegradedAgeSeconds';Value=179.9;Reason='DELAY_GATE'},
 @{Key='Profile';Value='MMZ';Reason='MMZ_ISOLATION'},
 @{Key='Profile';Value='saeed-emad';Reason='SAEED_ISOLATION'},
 @{Key='Profile';Value='CHATGPT-REMOTE-COMMANDER';Reason='PROFILE_CASE_SENSITIVE'},
 @{Key='Status';Value='ok';Reason='HEALTHY_NOT_RECYCLED'},
 @{Key='Status';Value='unknown';Reason='UNKNOWN_NOT_RECYCLED'},
 @{Key='FailureCategory';Value='auth_error';Reason='AUTH_ERROR_NOT_RECYCLED'},
 @{Key='HttpStatus';Value=403;Reason='POLICY_403_NOT_RECYCLED'},
 @{Key='HttpStatus';Value=401;Reason='DIFFERENT_AUTH_NOT_RECYCLED'},
 @{Key='OwnerPinned';Value=$false;Reason='FOREIGN_PROCESS_PROTECTED'},
 @{Key='ListenerOwned';Value=$false;Reason='FOREIGN_PORT_PROTECTED'},
 @{Key='WrapperOwned';Value=$false;Reason='UNMANAGED_PARENT_PROTECTED'},
 @{Key='CredentialReady';Value=$false;Reason='CREDENTIAL_MISSING'},
 @{Key='LocalReady';Value=$false;Reason='LOCAL_NOT_READY'},
 @{Key='AlreadyAttempted';Value=$true;Reason='NO_RETRY_LOOP'}
)
foreach($case in $cases){
 $params=@{}; foreach($k in $good.Keys){$params[$k]=$good[$k]}
 $params[$case.Key]=$case.Value
 if(Test-RcPrimaryTunnelTransientRecovery @params){
  throw ('UNSAFE_RECOVERY_ALLOWED_'+$case.Reason)
 }
}
$body=Get-Content -LiteralPath $Source -Raw
$runtimeBody=Get-Content -LiteralPath $runtimePath -Raw
$guardEnd=$body.IndexOf('if (-not $process -or -not $ready) { Start-TunnelProfile $item }')
$effectCall=$body.IndexOf('if (Invoke-RcPrimaryTunnelTransientRecovery $item $process $ready $exe $Root $NodePath $CredentialScope $script:PrimaryTunnelTransientSince $script:PrimaryTunnelTransientAttempted) { continue }')
if($guardEnd -lt 0 -or $effectCall -le $guardEnd){throw 'RECOVERY_NOT_AFTER_CROSS_SESSION_GUARD'}
foreach($marker in @(
 '$Attempted[$Item.Profile]=$true',
 'Get-TunnelProcess $Item.Profile $Exe',
 'Get-NetTCPConnection -LocalPort $Item.HealthPort -State Listen',
 'Get-CimInstance Win32_Process -Filter',
 'Test-RcCredential $Item.Credential $CredentialScope',
 'TUNNEL_PRIMARY_TRANSIENT_RECOVERY_ONCE',
 'Stop-Process -InputObject $opened -Force -ErrorAction Stop',
 '[void]$opened.Handle')){
 if(-not $runtimeBody.Contains($marker)){throw ('MISSING_SAFE_RECOVERY_GUARD_'+$marker)}
}
Write-Output ("PASS total="+(1+$cases.Count)+" parse=0 restricted_to_primary=true once_per_supervisor=true")

# Load only the exact recovery function; all process/network operations are mocked.
$effects=@($runtimeAst.FindAll({
 param($n)
 $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
 $n.Name -ceq 'Invoke-RcPrimaryTunnelTransientRecovery'
},$true))
if($effects.Count -ne 1){throw 'EXACT_PRIMARY_RECOVERY_FUNCTION_NOT_FOUND'}
. ([scriptblock]::Create($effects[0].Extent.Text))
function Invoke-MockedRecoveryCase {
 param(
  [string]$Profile='chatgpt-remote-commander',
  [bool]$WrapperGood=$true,[bool]$ListenerGood=$true,
  [bool]$CredentialGood=$true,[bool]$PidGood=$true,
  [bool]$ExtraListener=$false,[bool]$FreshProbeFails=$false,
  [string]$FreshStatus='degraded',[string]$FreshCategory='network_error',[int]$FreshHttp=0,
  [double]$AgeSeconds=181,[bool]$AlreadyAttempted=$false,
  [bool]$MissingHttpStatus=$false,[bool]$StringHttpStatus=$false,
  [bool]$PidReused=$false,[bool]$CreationChanged=$false,
  [bool]$HandleUnavailable=$false,[bool]$AlreadyExited=$false
 )
 $Root='C:\OwnerApp'
 $NodePath='C:\Program Files\nodejs\node.exe'
 $CredentialScope='CurrentUser'
 $exe='C:\OwnerApp\tools\tunnel-client.exe'
 $item=[pscustomobject]@{Profile=$Profile;HealthPort=47832;
  Credential='C:\OwnerApp\private-credential'}
 $process=[pscustomobject]@{ProcessId=70101;ParentProcessId=70202;
  CreationDate=[datetime]'2026-12-08T10:00:00Z';
  ExecutablePath=$exe}
 $ready=$true
 $script:PrimaryTunnelTransientSince=@{
  $Profile=[DateTimeOffset]::UtcNow.AddSeconds(-$AgeSeconds)
 }
 $script:PrimaryTunnelTransientAttempted=@{}
 if($AlreadyAttempted){
  $script:PrimaryTunnelTransientAttempted[$Profile]=$true
 }
 $script:MockStopped=[Collections.Generic.List[int]]::new()
 $script:MockLog=[Collections.Generic.List[string]]::new()
 function Get-TunnelProcess {
  param($Profile,$Exe)
  if($PidGood){return $process}
  return [pscustomobject]@{ProcessId=99999;ParentProcessId=70202;
   CreationDate=$process.CreationDate;ExecutablePath=$exe}
 }
 function Invoke-RestMethod {
  [CmdletBinding()]param([string]$Uri,[int]$TimeoutSec)
  if($FreshProbeFails){throw 'SYNTHETIC_PROBE_UNAVAILABLE'}
  $details=@{failure_category=$FreshCategory;error_code=if($FreshHttp -eq 403){'unsupported_country_region_territory'}else{''}}
  if(-not $MissingHttpStatus){$details.http_status=if($StringHttpStatus){[string]$FreshHttp}else{$FreshHttp}}
  return [pscustomobject]@{status=$FreshStatus;details=[pscustomobject]$details}
 }
 function Get-NetTCPConnection {
  [CmdletBinding()]param([int]$LocalPort,[string]$State)
  $owner=if($ListenerGood){70101}else{99999}
  [pscustomobject]@{LocalAddress='127.0.0.1';OwningProcess=$owner}
  if($ExtraListener){[pscustomobject]@{LocalAddress='::';OwningProcess=99999}}
 }
 function Get-CimInstance {
  [CmdletBinding()]param([string]$ClassName,[string]$Filter)
  $path=if($WrapperGood){'C:\Program Files\nodejs\node.exe'}
    else{'C:\Untrusted\node.exe'}
  return [pscustomobject]@{
   Name='node.exe';ExecutablePath=$path;
   CommandLine='C:\Program Files\nodejs\node.exe "C:\OwnerApp\tools\tunnel-log-runner.mjs" --profile chatgpt-remote-commander'
  }
 }
 function Test-RcCredential {param($Path,$Scope);return $CredentialGood}
 function Write-SupervisorLog {param($Message);$script:MockLog.Add([string]$Message)}
 function Get-Process {
  [CmdletBinding()]param([int]$Id)
  $mock=[pscustomobject]@{
   Id=if($PidReused){99999}else{$Id}
   StartTime=if($CreationChanged){$process.CreationDate.AddMinutes(1)}else{$process.CreationDate}
   Handle=if($HandleUnavailable){[IntPtr]::Zero}else{[IntPtr]::new(1)}
   HasExited=$AlreadyExited
  }
  $mock | Add-Member -MemberType ScriptMethod -Name Dispose -Value { } -Force
  return $mock
 }
 function Stop-Process {
  [CmdletBinding()]param($InputObject,[switch]$Force)
  if(-not $Force -or $null -eq $InputObject -or $InputObject.Handle -eq [IntPtr]::Zero){
   throw 'MOCK_STOP_MUST_TARGET_VALID_HANDLE'
  }
  $script:MockStopped.Add([int]$InputObject.Id)
 }
 $params=@{Item=$item;Process=$process;LocalReady=$ready;Exe=$exe;Root=$Root;NodePath=$NodePath;CredentialScope=$CredentialScope;Since=$script:PrimaryTunnelTransientSince;Attempted=$script:PrimaryTunnelTransientAttempted}
 $firstAllowed=Invoke-RcPrimaryTunnelTransientRecovery @params
 $first=$script:MockStopped.Count
 $secondAllowed=Invoke-RcPrimaryTunnelTransientRecovery @params
 $second=$script:MockStopped.Count
 return [pscustomobject]@{First=$first;Second=$second;FirstAllowed=$firstAllowed;SecondAllowed=$secondAllowed;
  AgeRetained=$script:PrimaryTunnelTransientSince.ContainsKey($Profile);
  LogCount=$script:MockLog.Count;
  StoppedId=if($first){$script:MockStopped[0]}else{$null}}
}
$expected=Invoke-MockedRecoveryCase
if($expected.FirstAllowed -ne $true -or $expected.SecondAllowed -ne $false -or
   $expected.First -ne 1 -or $expected.Second -ne 1 -or
   $expected.StoppedId -ne 70101 -or $expected.LogCount -ne 1){
 throw 'MOCKED_PRIMARY_RECOVERY_NOT_EXACTLY_ONCE'
}
$blocked=@(
 @{WrapperGood=$false},@{ListenerGood=$false},@{ExtraListener=$true},@{FreshProbeFails=$true},
 @{CredentialGood=$false},@{PidGood=$false},
 @{Profile='MMZ'},@{Profile='saeed-emad'},
 @{FreshStatus='ok'},@{FreshCategory='http_error';FreshHttp=403},
 @{FreshCategory='http_error';FreshHttp=401},@{FreshCategory='http_error';FreshHttp=429},
 @{FreshCategory='http_error';FreshHttp=500},@{FreshCategory='auth_error'},
 @{MissingHttpStatus=$true},@{StringHttpStatus=$true},
 @{AgeSeconds=10},@{AlreadyAttempted=$true},
 @{PidReused=$true},@{CreationChanged=$true},
 @{HandleUnavailable=$true},@{AlreadyExited=$true}
)
foreach($case in $blocked){
 $out=Invoke-MockedRecoveryCase @case
 if($out.FirstAllowed -ne $false -or $out.SecondAllowed -ne $false -or $out.First -ne 0 -or $out.Second -ne 0 -or $out.LogCount -ne 0){
  throw ('MOCKED_RECOVERY_WRONG_SCOPE_'+($case|ConvertTo-Json -Compress))
 }
 if(($case.MissingHttpStatus -or $case.StringHttpStatus -or $case.FreshProbeFails -or $case.FreshStatus -eq 'ok' -or $case.FreshCategory -eq 'http_error' -or $case.FreshCategory -eq 'auth_error') -and $out.AgeRetained){throw 'UNKNOWN_OR_NON403_FRESH_SAMPLE_RETAINED_AGE'}
}
$positive503=Invoke-MockedRecoveryCase -FreshCategory 'http_error' -FreshHttp 503
if($positive503.First -ne 1 -or $positive503.Second -ne 1){throw 'HTTP_503_RECOVERY_NOT_BOUNDED'}
Write-Output ("PASS integration="+(2+$blocked.Count)+
 " synthetic-process-only=true foreign-profiles-preserved=true")

# A pinned local listener may be healthy while the provider's first long poll
# is still in progress. Do not kill/restart it only because /readyz returns 503.
$liveFns=@($ast.FindAll({
 param($n)
 $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -ceq 'Test-OwnerTunnelLive'
},$true))
if($liveFns.Count -ne 1){throw 'OWNER_TUNNEL_LIVENESS_FUNCTION_MISSING'}
. ([scriptblock]::Create($liveFns[0].Extent.Text))
$script:LocalOwnerPid=77111;$script:LocalOwnerAddress='127.0.0.1';$script:LocalOwnerHttp=200
function Get-NetTCPConnection {
 [CmdletBinding()]param([int]$LocalPort,[string]$State)
 if($LocalPort -eq 47832 -and $script:LocalOwnerPid -gt 0){
  [pscustomobject]@{LocalPort=47832;LocalAddress=$script:LocalOwnerAddress;OwningProcess=$script:LocalOwnerPid}
 }
}
function Invoke-WebRequest {
 [CmdletBinding()]param([string]$Uri,[switch]$UseBasicParsing,[int]$TimeoutSec)
 if($Uri -cne 'http://127.0.0.1:47832/healthz'){throw 'FOREIGN_HEALTH_ENDPOINT'}
 [pscustomobject]@{StatusCode=$script:LocalOwnerHttp}
}
$owned=[pscustomobject]@{ProcessId=77111}
if(-not(Test-OwnerTunnelLive 47832 $owned)){throw 'HEALTHY_OWNED_LOCAL_TUNNEL_REFUSED'}
$script:LocalOwnerHttp=503
if(Test-OwnerTunnelLive 47832 $owned){throw 'UNHEALTHY_LOCAL_LISTENER_ADMITTED'}
$script:LocalOwnerHttp=200;$script:LocalOwnerPid=99999
if(Test-OwnerTunnelLive 47832 $owned){throw 'FOREIGN_LISTENER_PID_ADMITTED'}
$script:LocalOwnerPid=77111;$script:LocalOwnerAddress='0.0.0.0'
if(Test-OwnerTunnelLive 47832 $owned){throw 'FOREIGN_LISTENER_BIND_ADMITTED'}
$script:LocalOwnerAddress='127.0.0.1'
if(Test-OwnerTunnelLive 47833 $owned){throw 'FOREIGN_PROFILE_PORT_ADMITTED'}
$starts=@($ast.FindAll({
 param($n)
 $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -ceq 'Start-TunnelProfile'
},$true))
if($starts.Count -ne 1){throw 'TUNNEL_START_FUNCTION_INVALID'}
$bodySource=$starts[0].Extent.Text
foreach($snippet in @('Test-OwnerTunnelLive $Item.HealthPort $existing',
 'Test-OwnerTunnelLive $Item.HealthPort $ownedTunnel',
 'if (-not $ready -and -not $localLive)',
 'TUNNEL_CONTROL_PLANE_PENDING')){
 if(-not $bodySource.Contains($snippet)){throw ('STARTUP_PENDING_CONTROL_PROOF_ABSENT_'+$snippet)}
}
# The upstream transport allows two documented HTTP 200 readiness suffixes.
$readyFns=@($ast.FindAll({param($n)
 $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
 $n.Name -ceq 'Test-TunnelReady'},$true))
if($readyFns.Count -ne 1){throw 'TUNNEL_READY_FUNCTION_INVALID'}
. ([scriptblock]::Create($readyFns[0].Extent.Text))
$script:ReadyMockStatus=200;$script:ReadyMockBody='ready'
function Invoke-WebRequest {
 [CmdletBinding()]param([string]$Uri,[switch]$UseBasicParsing,[int]$TimeoutSec)
 if($Uri -cne 'http://127.0.0.1:47832/readyz'){throw 'FOREIGN_READY_ENDPOINT'}
 [pscustomobject]@{StatusCode=$script:ReadyMockStatus;Content=$script:ReadyMockBody}
}
foreach($body in @('ready','ready (mcp initialize requires auth: 401)',
 'ready (mcp startup probe timed out: context deadline exceeded)')){
 $script:ReadyMockBody=$body
 if(-not(Test-TunnelReady 47832)){throw 'DOCUMENTED_READY_REJECTED'}
}
$script:ReadyMockBody='unready'
if(Test-TunnelReady 47832){throw 'NONREADY_200_ADMITTED'}
$script:ReadyMockStatus=503;$script:ReadyMockBody='ready'
if(Test-TunnelReady 47832){throw 'FAILED_HTTP_ADMITTED'}
foreach($needle in @('Test-PrimaryOwnerCoreReady -OwnerUserProfile $OwnerUserProfile -ProtectedPort ([int]$Item.McpPort)',
 'TUNNEL_WAITING_FOR_OWNER_CORE',"$Item.Profile -ceq 'chatgpt-remote-commander'")){
 if(-not($bodySource.Contains($needle))){throw 'PRELAUNCH_OWNER_CORE_GATE_MISSING'}
}
if($bodySource.Contains('Get-NetTCPConnection -LocalPort $Item.McpPort')){
 throw 'PROTECTED_HTTPS_GATE_WOULD_DEADLOCK'
}
Write-Output 'PASS owner-core-before-protected-ingress-startup-gate=true'
Write-Output 'PASS owner-pinned-local-liveness-and-provider-pending-mocked=true'

$ownerCoreFns=@($routingAst.FindAll({
 param($n)
 $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
 $n.Name -ceq 'Test-PrimaryOwnerCoreReady'
},$true))
if($ownerCoreFns.Count -ne 1){throw 'OWNER_CORE_READINESS_FUNCTION_MISSING'}
$testRoot=Join-Path $env:LOCALAPPDATA ('Temp\rc012-owner-core-readiness-'+[guid]::NewGuid().ToString('N'))
$canaryRoot=Join-Path $testRoot 'AppData\Roaming\ChatGPTRemoteCommander\unified-profiles\default'
$productionRoot=Join-Path $testRoot 'AppData\Roaming\ChatGPTRemoteCommander\private-pair\default'
$coreRoot=Join-Path $testRoot 'AppData\Local\Programs\remote-commander-unified\resources\core'
New-Item -ItemType Directory -Force -Path $canaryRoot,$productionRoot,$coreRoot|Out-Null
$canaryConfigPath=Join-Path $canaryRoot 'config.json'
$productionConfigPath=Join-Path $productionRoot 'production-config.json'
$head='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
$canaryConfig=@{
 host='127.0.0.1';port=53201;requireTrustedIngress=$true;autoUpdate=@{enabled=$false};powerMode=@{enabled=$false};
 instance=@{profile='default';isolated=$true};
 nativeOwnerService=@{schema='rc012-windows-owner-canary-v1';sourceHead=$head;tunnelProfile='chatgpt-remote-commander';httpsPort=53202}
}
$productionConfig=@{
 host='127.0.0.1';port=53199;deviceName=[System.Net.Dns]::GetHostName();autoUpdate=@{enabled=$true};
 instance=@{profile='default';isolated=$false};
 capabilityProfile=@{tier='FULL_ACCESS';explicitlyAuthorized=$true};
 powerMode=@{enabled=$true;allowShell=$true;fullFilesystem=$true};
 durableWorkflows=@{enabled=$true}
}
$manifest=@{schema=2;head=$head;count=100;files=@{}}
$package=@{version='0.12.0-dev.163'}
[IO.File]::WriteAllText($canaryConfigPath,($canaryConfig|ConvertTo-Json -Depth 8),[Text.UTF8Encoding]::new($false))
[IO.File]::WriteAllText($productionConfigPath,($productionConfig|ConvertTo-Json -Depth 8),[Text.UTF8Encoding]::new($false))
[IO.File]::WriteAllText((Join-Path $coreRoot 'source-manifest.json'),($manifest|ConvertTo-Json -Depth 5),[Text.UTF8Encoding]::new($false))
[IO.File]::WriteAllText((Join-Path $coreRoot 'package.json'),($package|ConvertTo-Json -Depth 5),[Text.UTF8Encoding]::new($false))
$OwnerUserProfile=$testRoot
$script:ExpectedConfigPath=$canaryConfigPath
$script:ExpectedCorePort=53201
$script:CoreHealthReady=$true
function Test-McpHealth([int]$Port,[string]$ExpectedConfigSha='',[string]$ExpectedProfile=''){
 $actual=(Get-FileHash -LiteralPath $script:ExpectedConfigPath -Algorithm SHA256).Hash.ToLowerInvariant()
 return ($Port -eq $script:ExpectedCorePort -and $ExpectedConfigSha -ceq $actual -and
  $ExpectedProfile -ceq 'default' -and $script:CoreHealthReady)
}
. ([scriptblock]::Create($ownerCoreFns[0].Extent.Text))
try{
 if(-not(Test-PrimaryOwnerCoreReady -OwnerUserProfile $testRoot -ProtectedPort 53202)){throw 'CANARY_CORE_HEALTHY_CASE_REJECTED'}
 if(Test-PrimaryOwnerCoreReady -OwnerUserProfile $testRoot -ProtectedPort 53198){throw 'PRODUCTION_WITH_CANARY_CONFIG_ACCEPTED'}
 $script:ExpectedConfigPath=$productionConfigPath
 $script:ExpectedCorePort=53199
 if(-not(Test-PrimaryOwnerCoreReady -OwnerUserProfile $testRoot -ProtectedPort 53198)){throw 'PRODUCTION_CORE_HEALTHY_CASE_REJECTED'}
 if(Test-PrimaryOwnerCoreReady -OwnerUserProfile $testRoot -ProtectedPort 53197){throw 'UNKNOWN_PROTECTED_PORT_ACCEPTED'}
 $script:CoreHealthReady=$false
 if(Test-PrimaryOwnerCoreReady -OwnerUserProfile $testRoot -ProtectedPort 53198){throw 'UNHEALTHY_PRODUCTION_CORE_ACCEPTED'}
 $script:CoreHealthReady=$true
 $productionConfig.powerMode.fullFilesystem=$false
 [IO.File]::WriteAllText($productionConfigPath,($productionConfig|ConvertTo-Json -Depth 8),[Text.UTF8Encoding]::new($false))
 if(Test-PrimaryOwnerCoreReady -OwnerUserProfile $testRoot -ProtectedPort 53198){throw 'PRODUCTION_WITHOUT_FULL_FILESYSTEM_ACCEPTED'}
 $productionConfig.powerMode.fullFilesystem=$true
 [IO.File]::WriteAllText($productionConfigPath,($productionConfig|ConvertTo-Json -Depth 8),[Text.UTF8Encoding]::new($false))
 $script:ExpectedConfigPath=$canaryConfigPath
 $script:ExpectedCorePort=53201
 $canaryConfig.nativeOwnerService.sourceHead='bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
 [IO.File]::WriteAllText($canaryConfigPath,($canaryConfig|ConvertTo-Json -Depth 8),[Text.UTF8Encoding]::new($false))
 if(Test-PrimaryOwnerCoreReady -OwnerUserProfile $testRoot -ProtectedPort 53202){throw 'STALE_CANARY_SOURCE_PIN_ACCEPTED'}
} finally {Remove-Item $testRoot -Recurse -Force -ErrorAction SilentlyContinue}
Write-Output 'PASS owner-core-canary-and-production-bootstrap-gates=true'
