param([string]$Operation,[string]$ExpectedProgramRoot,[string]$ExpectedStateRoot)
$ErrorActionPreference='Stop';Set-StrictMode -Version Latest
$source='G:\CodexWork\RemoteCommander_ConnectionRecovery_20261027\owner-auth-task-readback-r82\verifier\TaskVerifierL.ps1'
if((Get-FileHash -LiteralPath $source).Hash.ToLowerInvariant() -ne '2e4c53f4fb728b7d9dc476f5ed461a237cdde39d5501b0c737691c6e2116ff95'){throw 'SOURCE_CHANGED'}
$t=$null;$e=$null;$ast=[Management.Automation.Language.Parser]::ParseFile($source,[ref]$t,[ref]$e);if($e.Count){throw 'PS5_PARSE_FAILED'}
foreach($node in $ast.EndBlock.Statements){if($node -is [Management.Automation.Language.FunctionDefinitionAst]){. ([ScriptBlock]::Create($node.Extent.Text))}}
$roots=Get-LRoots $ExpectedProgramRoot $ExpectedStateRoot
$intent=Get-Content -LiteralPath 'G:\CodexWork\RemoteCommander_ConnectionRecovery_20261027\owner-auth-task-readback-r82\evidence\finalization-k.intent.json' -Raw -Encoding utf8|ConvertFrom-Json
$desc='Remote Commander owner selftest issuer K; bundle='+$intent.bundleSha256+'; enrollment='+$intent.enrollmentId+'; finalization='+$intent.kId
$svc=New-Object -ComObject Schedule.Service;$svc.Connect();$task=$svc.GetFolder('\').GetTask('ChatGPTRemoteCommanderOwnerIssuerV1')
$before=$task.Xml;$security=$task.GetSecurityDescriptor(7);$last=$task.LastRunTime.ToString('o')
Assert-LRegisteredTask $task $desc $intent.ownerSid ($roots.programRoot+'\CommanderNativeIssuer.exe') ([Environment]::SystemDirectory)
Assert-LTaskSecurity ('O:BAG:BAD:P(A;;GA;;;SY)(A;;GA;;;BA)(A;;GRGX;;;'+$intent.ownerSid+')') $intent.ownerSid
$bad=$false;try{Assert-LTaskSecurity ('O:BAG:BAD:P(A;;GA;;;SY)(A;;GA;;;BA)(A;;GRGWGX;;;'+$intent.ownerSid+')') $intent.ownerSid}catch{if($_.Exception.Message -eq 'L_TASK_PERMISSION_MASK_CHANGED'){$bad=$true}else{throw}}
if(-not $bad -or $before -cne $task.Xml -or $security -cne $task.GetSecurityDescriptor(7) -or $last -cne $task.LastRunTime.ToString('o') -or [int]$task.State -ne 3 -or $task.GetInstances(0).Count -ne 0){throw 'PS5_REJECTION_OR_READONLY_GUARD'}
@{schema='r82-actual-winps5-restricted-context-verifier-v1';status='PASS_ACTUAL_NATIVE_PS5_CONTEXT';psVersion=$PSVersionTable.PSVersion.ToString();commonApplicationData=[Environment]::GetFolderPath('CommonApplicationData');pass=3;fail=0;taskMutated=$false;taskStarted=$false;privateKeysRead=$false;systemDrive=$env:SystemDrive}|ConvertTo-Json -Compress
