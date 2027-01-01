$ErrorActionPreference='Stop';Set-StrictMode -Version Latest
$root='G:\CodexWork\RemoteCommander_ConnectionRecovery_20261027\owner-auth-task-readback-r82';$source=Join-Path $root 'verifier\TaskVerifierL.ps1';$receipt=Join-Path $root 'evidence\VERIFIER_QA.json'
if(Test-Path -LiteralPath $receipt){throw 'QA_CONSUMED_NO_REPLAY'}
$tokens=$null;$errors=$null;$ast=[Management.Automation.Language.Parser]::ParseFile($source,[ref]$tokens,[ref]$errors);if($errors.Count){throw 'VERIFIER_PARSE_FAILED'}
foreach($node in $ast.EndBlock.Statements){if($node -is [Management.Automation.Language.FunctionDefinitionAst]){. ([ScriptBlock]::Create($node.Extent.Text))}}
$old='G:\CodexWork\RemoteCommander_ConnectionRecovery_20261027\commander-one-owner-enrollment-r80\staged-finalization-k\src\TaskFinalizerK.ps1';$oldAst=[Management.Automation.Language.Parser]::ParseFile($old,[ref]$tokens,[ref]$errors)
foreach($node in $oldAst.EndBlock.Statements){if($node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -in @('Stop-K','Assert-KDefinition')){. ([ScriptBlock]::Create($node.Extent.Text))}}
$snapshot=Get-Content -LiteralPath (Join-Path $root 'evidence\ACTUAL_K_TASK.json') -Raw -Encoding utf8|ConvertFrom-Json
$intent=Get-Content -LiteralPath (Join-Path $root 'evidence\finalization-k.intent.json') -Raw -Encoding utf8|ConvertFrom-Json
$owner=$intent.ownerSid;$description='Remote Commander owner selftest issuer K; bundle='+$intent.bundleSha256+'; enrollment='+$intent.enrollmentId+'; finalization='+$intent.kId
$hostPath='C:\Program Files\ChatGPTRemoteCommander\owner-auth\CommanderNativeIssuer.exe';$system=[Environment]::SystemDirectory;$nsUri='http://schemas.microsoft.com/windows/2004/02/mit/task'
$svc=New-Object -ComObject Schedule.Service;$svc.Connect();$actual=$svc.GetFolder('\').GetTask('ChatGPTRemoteCommanderOwnerIssuerV1');$before=@{xml=$actual.Xml;sddl=$actual.GetSecurityDescriptor(7);state=[int]$actual.State;instances=[int]$actual.GetInstances(0).Count;lastRun=$actual.LastRunTime.ToString('o')}
function New-Def {
 $a=[pscustomobject]@{Count=1;Entry=[pscustomobject]@{Type=0;Path=$hostPath;Arguments='--serve-once';WorkingDirectory=$system}};$a|Add-Member ScriptMethod Item {param($i);if($i -ne 1){throw 'BAD_FIXTURE_INDEX'};return $this.Entry}
 return [pscustomobject]@{RegistrationInfo=[pscustomobject]@{Description=$description};Principal=[pscustomobject]@{UserId='S-1-5-18';LogonType=5;RunLevel=1};Actions=$a;Triggers=[pscustomobject]@{Count=0};Settings=[pscustomobject]@{MultipleInstances=2;AllowDemandStart=$true;Enabled=$true;AllowHardTerminate=$false;StartWhenAvailable=$false;WakeToRun=$false;ExecutionTimeLimit='PT2M';DisallowStartIfOnBatteries=$false;StopIfGoingOnBatteries=$false;RunOnlyIfNetworkAvailable=$false;Hidden=$false;RestartCount=0}}
}
function Changed-Xml([string]$XPath,[string]$Value,[bool]$Remove=$false,[bool]$Add=$false){$d=Read-LTaskXml $before.xml;$ns=[Xml.XmlNamespaceManager]::new($d.NameTable);$ns.AddNamespace('t',$nsUri);$node=$d.SelectSingleNode($XPath,$ns);if($Remove){$null=$node.ParentNode.RemoveChild($node)}elseif($Add){$n=$d.CreateElement(($XPath.Split('/')[-1] -replace '^t:',''),$nsUri);$n.InnerText=$Value;$parent=$d.SelectSingleNode(($XPath.Substring(0,$XPath.LastIndexOf('/'))),$ns);$null=$parent.AppendChild($n)}else{$node.InnerText=$Value};return $d.OuterXml}
$cases=[Collections.Generic.List[object]]::new()
function Case([string]$Name,[scriptblock]$Action){try{&$Action;$cases.Add(@{name=$Name;pass=$true})}catch{$cases.Add(@{name=$Name;pass=$false;error=$_.Exception.Message;type=$_.Exception.GetType().Name})}}
function Reject([scriptblock]$Action,[string]$Code='^L_'){try{&$Action}catch{if($_.Exception.Message -match $Code){return};throw};throw 'EXPECTED_REJECTION_DID_NOT_OCCUR'}
$generic='O:BAG:BAD:P(A;;GA;;;SY)(A;;GA;;;BA)(A;;GRGX;;;'+$owner+')'
Case 'old-validator-reproduces-actual-missing-default-node' {Reject {Assert-KDefinition $actual.Definition $actual.Xml $description $hostPath $system} '^K_TASK_XML_NODE_MISSING$'}
Case 'actual-existing-task-native-xml-security-idle-pass' {Assert-LRegisteredTask $actual $description $owner $hostPath $system}
Case 'actual-normalized-security-permissions-pass' {Assert-LTaskSecurity $before.sddl $owner}
Case 'source-generic-security-same-effective-permissions-pass' {Assert-LTaskSecurity $generic $owner}
Case 'allow-only-ace-order-equivalence-pass' {Assert-LTaskSecurity ('O:BAG:BAD:PAI(A;;GRGX;;;'+$owner+')(A;;GA;;;BA)(A;;GA;;;SY)') $owner}
Case 'owner-write-mask-rejected' {Reject {Assert-LTaskSecurity ($generic.Replace('GRGX','GRGWGX')) $owner}}
Case 'extra-trustee-rejected' {Reject {Assert-LTaskSecurity ($generic+'(A;;GR;;;BU)') $owner}}
Case 'unprotected-dacl-rejected' {Reject {Assert-LTaskSecurity ($generic.Replace('D:P','D:')) $owner}}
Case 'inherited-ace-rejected' {Reject {Assert-LTaskSecurity ($generic.Replace('(A;;GRGX','(A;ID;GRGX')) $owner}}
Case 'duplicate-trustee-rejected' {Reject {Assert-LTaskSecurity ($generic.Replace(';;;BA)',';;;SY)')) $owner}}
Case 'wrong-security-owner-rejected' {Reject {Assert-LTaskSecurity ($generic.Replace('O:BA','O:SY')) $owner}}
Case 'absent-schema-defaults-native-agree-pass' {Assert-LDefinition (New-Def) $before.xml $description $hostPath $system}
Case 'explicit-demand-start-false-rejected' {$x=Changed-Xml '/t:Task/t:Settings/t:AllowStartOnDemand' 'false' $false $true;Reject {Assert-LDefinition (New-Def) $x $description $hostPath $system}}
Case 'native-demand-start-mismatch-rejected' {$def=New-Def;$def.Settings.AllowDemandStart=$false;Reject {Assert-LDefinition $def $before.xml $description $hostPath $system}}
Case 'missing-nondefault-hardterminate-rejected' {$x=Changed-Xml '/t:Task/t:Settings/t:AllowHardTerminate' '' $true;Reject {Assert-LDefinition (New-Def) $x $description $hostPath $system}}
Case 'missing-nondefault-battery-start-rejected' {$x=Changed-Xml '/t:Task/t:Settings/t:DisallowStartIfOnBatteries' '' $true;Reject {Assert-LDefinition (New-Def) $x $description $hostPath $system}}
Case 'missing-nondefault-battery-stop-rejected' {$x=Changed-Xml '/t:Task/t:Settings/t:StopIfGoingOnBatteries' '' $true;Reject {Assert-LDefinition (New-Def) $x $description $hostPath $system}}
Case 'native-string-instead-of-boolean-rejected' {$def=New-Def;$def.Settings.Enabled='true';Reject {Assert-LDefinition $def $before.xml $description $hostPath $system}}
Case 'extra-xml-action-rejected' {$x=Changed-Xml '/t:Task/t:Actions/t:Exec' '' $false $true;Reject {Assert-LDefinition (New-Def) $x $description $hostPath $system}}
Case 'native-action-count-mismatch-rejected' {$def=New-Def;$def.Actions.Count=2;Reject {Assert-LDefinition $def $before.xml $description $hostPath $system}}
Case 'xml-command-change-rejected' {$x=Changed-Xml '/t:Task/t:Actions/t:Exec/t:Command' 'C:\Windows\System32\cmd.exe';Reject {Assert-LDefinition (New-Def) $x $description $hostPath $system}}
Case 'xml-arguments-change-rejected' {$x=Changed-Xml '/t:Task/t:Actions/t:Exec/t:Arguments' '--other';Reject {Assert-LDefinition (New-Def) $x $description $hostPath $system}}
Case 'native-command-change-rejected' {$def=New-Def;$def.Actions.Entry.Path='C:\Windows\System32\cmd.exe';Reject {Assert-LDefinition $def $before.xml $description $hostPath $system}}
Case 'native-system-principal-change-rejected' {$def=New-Def;$def.Principal.UserId=$owner;Reject {Assert-LDefinition $def $before.xml $description $hostPath $system}}
Case 'added-trigger-rejected' {$x=Changed-Xml '/t:Task/t:Triggers/t:BootTrigger' '' $false $true;Reject {Assert-LDefinition (New-Def) $x $description $hostPath $system}}
Case 'duplicate-setting-rejected' {$x=Changed-Xml '/t:Task/t:Settings/t:AllowHardTerminate' 'false' $false $true;Reject {Assert-LDefinition (New-Def) $x $description $hostPath $system}}
Case 'native-restart-count-change-rejected' {$def=New-Def;$def.Settings.RestartCount=1;Reject {Assert-LDefinition $def $before.xml $description $hostPath $system}}
Case 'xml-restart-node-rejected' {$x=Changed-Xml '/t:Task/t:Settings/t:RestartOnFailure' '' $false $true;Reject {Assert-LDefinition (New-Def) $x $description $hostPath $system}}
Case 'unbounded-duration-rejected' {$x=Changed-Xml '/t:Task/t:Settings/t:ExecutionTimeLimit' 'PT0S';Reject {Assert-LDefinition (New-Def) $x $description $hostPath $system}}
Case 'native-multiple-instance-policy-change-rejected' {$def=New-Def;$def.Settings.MultipleInstances=0;Reject {Assert-LDefinition $def $before.xml $description $hostPath $system}}
Case 'xml-action-context-change-rejected' {$x=$before.xml.Replace('Context="System"','Context="Other"');Reject {Assert-LDefinition (New-Def) $x $description $hostPath $system}}
Case 'lexical-boolean-zero-equivalent-pass' {$x=Changed-Xml '/t:Task/t:Settings/t:AllowHardTerminate' '0';Assert-LDefinition (New-Def) $x $description $hostPath $system}
Case 'external-entity-dtd-denied' {Reject {$null=Read-LTaskXml ('<!DOCTYPE Task [<!ENTITY x SYSTEM "file:///C:/Windows/win.ini">]><Task xmlns="'+$nsUri+'" version="1.4">&x;</Task>')} 'DTD|prohibit'}
$task=$svc.GetFolder('\').GetTask('ChatGPTRemoteCommanderOwnerIssuerV1');$after=@{xml=$task.Xml;sddl=$task.GetSecurityDescriptor(7);state=[int]$task.State;instances=[int]$task.GetInstances(0).Count;lastRun=$task.LastRunTime.ToString('o')}
Case 'actual-task-not-mutated-or-started' {foreach($key in $before.Keys){if($before[$key] -cne $after[$key]){throw 'ACTUAL_TASK_DRIFT'}}}
$failed=@($cases|Where-Object {-not $_.pass});$out=@{schema='r82-readonly-task-verifier-qualification-v1';utc=[DateTime]::UtcNow.ToString('o');status=if($failed.Count -eq 0){'PASS_ACTUAL_EXISTING_TASK_AND_NEGATIVE_SEMANTIC_GUARDS'}else{'FAIL_VERIFIER_SOURCE_NO_RETRY'};pass=$cases.Count-$failed.Count;fail=$failed.Count;cases=$cases.ToArray();sourceSha256=(Get-FileHash -LiteralPath $source).Hash.ToLowerInvariant();taskMutated=$false;taskStarted=$false;privateKeysRead=$false;baselineChanged=$false}
$json=$out|ConvertTo-Json -Depth 7;$bytes=[Text.Encoding]::UTF8.GetBytes($json);$f=[IO.File]::Open($receipt,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::Read);try{$f.Write($bytes);$f.Flush($true)}finally{$f.Dispose()}
[pscustomobject]@{status=$out.status;pass=$out.pass;fail=$out.fail;failures=$failed;sourceSha256=$out.sourceSha256}|ConvertTo-Json -Depth 5
if($failed.Count){exit 2}
