[CmdletBinding()]
param([Parameter(Mandatory)][string]$Source)
$ErrorActionPreference='Stop'
$tokens=$null; $errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile($Source,[ref]$tokens,[ref]$errors)
if(@($errors).Count -ne 0){throw ('SOURCE_PARSE_INVALID_'+@($errors).Count)}
$nodes=@($ast.FindAll({
 param($n)
 $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
 $n.Name -ceq 'Test-RcPrimaryTunnel403Recovery'
},$true))
if($nodes.Count -ne 1){throw 'RECOVERY_POLICY_FUNCTION_ABSENT_OR_DUPLICATED'}
. ([scriptblock]::Create($nodes[0].Extent.Text))
$good=@{
 Profile='chatgpt-remote-commander';Status='degraded';
 FailureCategory='http_error';HttpStatus=403;
 DegradedAgeSeconds=181;LocalReady=$true;OwnerPinned=$true;
 ListenerOwned=$true;WrapperOwned=$true;CredentialReady=$true;AlreadyAttempted=$false
}
if((Test-RcPrimaryTunnel403Recovery @good) -ne $true){throw 'VALID_PRIMARY_CANDIDATE_REJECTED'}
$cases=@(
 @{Key='DegradedAgeSeconds';Value=179.9;Reason='DELAY_GATE'},
 @{Key='Profile';Value='MMZ';Reason='MMZ_ISOLATION'},
 @{Key='Profile';Value='saeed-emad';Reason='SAEED_ISOLATION'},
 @{Key='Profile';Value='CHATGPT-REMOTE-COMMANDER';Reason='PROFILE_CASE_SENSITIVE'},
 @{Key='Status';Value='ok';Reason='HEALTHY_NOT_RECYCLED'},
 @{Key='Status';Value='unknown';Reason='UNKNOWN_NOT_RECYCLED'},
 @{Key='FailureCategory';Value='network_error';Reason='NETWORK_ERROR_NOT_RECYCLED'},
 @{Key='HttpStatus';Value=503;Reason='SERVER_ERROR_NOT_RECYCLED'},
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
 if(Test-RcPrimaryTunnel403Recovery @params){
  throw ('UNSAFE_RECOVERY_ALLOWED_'+$case.Reason)
 }
}
$body=Get-Content -LiteralPath $Source -Raw
foreach($marker in @(
 '$script:PrimaryTunnelSelfHealAttempted[$item.Profile]=$true',
 'Get-TunnelProcess $item.Profile $exe',
 'Get-NetTCPConnection -LocalPort $item.HealthPort -State Listen',
 'Get-CimInstance Win32_Process -Filter',
 'Test-RcCredential $item.Credential $CredentialScope',
 'TUNNEL_PRIMARY_403_RECOVERY_ONCE',
 'Stop-Process -Id ([int]$process.ProcessId) -Force -ErrorAction Stop',
 'continue # Existing pinned supervisor relaunches on the next loop.')){
 if(-not $body.Contains($marker)){throw ('MISSING_SAFE_RECOVERY_GUARD_'+$marker)}
}
Write-Output ("PASS total="+(1+$cases.Count)+" parse=0 restricted_to_primary=true once_per_supervisor=true")
