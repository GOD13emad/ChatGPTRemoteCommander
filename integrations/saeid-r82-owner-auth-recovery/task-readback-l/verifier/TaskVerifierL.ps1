param([Parameter(Mandatory=$true)][ValidateSet('inspect','roots')][string]$Operation,[Parameter(Mandatory=$true)][string]$ExpectedProgramRoot,[Parameter(Mandatory=$true)][string]$ExpectedStateRoot)
$ErrorActionPreference='Stop';Set-StrictMode -Version Latest
$script:phase='HelperStart'
function Stop-L([string]$Code){$e=[InvalidOperationException]::new($Code);$e.Data['code']=$Code;throw $e}
function Get-LRoots([string]$ExpectedProgram,[string]$ExpectedState){
 $p=[Environment]::GetFolderPath('ProgramFiles');$s=[Environment]::GetFolderPath('CommonApplicationData')
 foreach($root in @($p,$s,$ExpectedProgram,$ExpectedState)){if([string]::IsNullOrWhiteSpace($root) -or $root -notmatch '^[A-Za-z]:\\' -or $root.Contains('%')){Stop-L 'L_KNOWN_FOLDER_ROOT_REQUIRED'}}
 $pr=[IO.Path]::GetFullPath($p+'\ChatGPTRemoteCommander\owner-auth');$sr=[IO.Path]::GetFullPath($s+'\ChatGPTRemoteCommander\owner-auth')
 if(-not $pr.Equals([IO.Path]::GetFullPath($ExpectedProgram),[StringComparison]::OrdinalIgnoreCase) -or -not $sr.Equals([IO.Path]::GetFullPath($ExpectedState),[StringComparison]::OrdinalIgnoreCase)){Stop-L 'L_NATIVE_CHILD_ROOT_DISAGREEMENT'}
 return @{programRoot=$pr;stateRoot=$sr}
}
function Assert-LTaskSecurity([string]$Sddl,[string]$OwnerSid){
 $d=[Security.AccessControl.RawSecurityDescriptor]::new($Sddl)
 $required=[Security.AccessControl.ControlFlags]::DiscretionaryAclPresent -bor [Security.AccessControl.ControlFlags]::DiscretionaryAclProtected
 $allowed=$required -bor [Security.AccessControl.ControlFlags]::SelfRelative -bor [Security.AccessControl.ControlFlags]::DiscretionaryAclAutoInherited
 if($d.Owner.Value -cne 'S-1-5-32-544' -or $d.Group.Value -cne 'S-1-5-32-544' -or ($d.ControlFlags -band $required) -ne $required -or ($d.ControlFlags -band (-bnot $allowed)) -ne 0 -or $null -eq $d.DiscretionaryAcl -or $d.DiscretionaryAcl.Count -ne 3){Stop-L 'L_TASK_SECURITY_SHAPE_CHANGED'}
 $expected=@{'S-1-5-18'=[int64]0x1f01ff;'S-1-5-32-544'=[int64]0x1f01ff};$expected[$OwnerSid]=[int64]0x1200a9;$seen=@{}
 foreach($ace in $d.DiscretionaryAcl){
  if($ace -isnot [Security.AccessControl.CommonAce] -or $ace.AceQualifier -ne [Security.AccessControl.AceQualifier]::AccessAllowed -or $ace.AceFlags -ne [Security.AccessControl.AceFlags]::None -or $ace.IsCallback -or $ace.OpaqueLength -ne 0){Stop-L 'L_TASK_ACE_KIND_CHANGED'}
  $sid=$ace.SecurityIdentifier.Value;if(-not $expected.ContainsKey($sid) -or $seen.ContainsKey($sid)){Stop-L 'L_TASK_TRUSTEE_SET_CHANGED'};$seen[$sid]=$true
  # Scheduler task authorization uses file access rights. Resolve generic bits exactly,
  # then require the same complete specific mask; no added right/trustee is tolerated.
  $raw=[int64]$ace.AccessMask -band 4294967295L;$mapped=$raw -band 268435455L
  if(($raw -band 268435456L) -ne 0){$mapped=$mapped -bor 0x1f01ff}
  if(($raw -band 2147483648L) -ne 0){$mapped=$mapped -bor 0x120089}
  if(($raw -band 1073741824L) -ne 0){$mapped=$mapped -bor 0x120116}
  if(($raw -band 536870912L) -ne 0){$mapped=$mapped -bor 0x1200a0}
  if($mapped -ne $expected[$sid]){Stop-L 'L_TASK_PERMISSION_MASK_CHANGED'}
 }
}
function Read-LTaskXml([string]$Xml){
 if([string]::IsNullOrWhiteSpace($Xml) -or $Xml.Length -gt 32768){Stop-L 'L_TASK_XML_BOUND'}
 $s=[Xml.XmlReaderSettings]::new();$s.DtdProcessing=[Xml.DtdProcessing]::Prohibit;$s.XmlResolver=$null;$s.MaxCharactersInDocument=32768
 $r=[Xml.XmlReader]::Create([IO.StringReader]::new($Xml),$s);$d=[Xml.XmlDocument]::new();$d.XmlResolver=$null
 try{$d.Load($r)}finally{$r.Dispose()};return ,$d
}
function Assert-LDefinition($Definition,[string]$Xml,[string]$Description,[string]$HostPath,[string]$System){
 $d=Read-LTaskXml $Xml;$ns=[Xml.XmlNamespaceManager]::new($d.NameTable);$ns.AddNamespace('t','http://schemas.microsoft.com/windows/2004/02/mit/task')
 function Nodes-L([string]$p){return ,$d.SelectNodes($p,$ns)}
 function Value-L([string]$p){$nodes=Nodes-L $p;if($nodes.Count -ne 1){Stop-L 'L_TASK_REQUIRED_XML_NODE'};return $nodes[0].InnerText}
 if($d.DocumentElement.LocalName -cne 'Task' -or $d.DocumentElement.NamespaceURI -cne $ns.LookupNamespace('t') -or $d.DocumentElement.GetAttribute('version') -cne '1.4'){Stop-L 'L_TASK_XML_ROOT_CHANGED'}
 foreach($p in @('RegistrationInfo','Principals','Settings','Triggers','Actions')){if((Nodes-L ('/t:Task/t:'+$p)).Count -ne 1){Stop-L 'L_TASK_XML_CONTAINER_COUNT'}}
 if((Value-L '/t:Task/t:RegistrationInfo/t:Description') -cne $Description -or [string]$Definition.RegistrationInfo.Description -cne $Description){Stop-L 'L_TASK_OWNERSHIP_DESCRIPTION_CHANGED'}
 if((Nodes-L '/t:Task/t:Triggers/*').Count -ne 0 -or $Definition.Triggers.Count -ne 0 -or (Nodes-L '/t:Task/t:Actions/*').Count -ne 1 -or $Definition.Actions.Count -ne 1 -or (Nodes-L '/t:Task/t:Principals/t:Principal').Count -ne 1){Stop-L 'L_TASK_ACTION_TRIGGER_PRINCIPAL_COUNT'}
 if((Nodes-L '/t:Task/t:Principals/t:Principal')[0].GetAttribute('id') -cne 'System' -or (Nodes-L '/t:Task/t:Actions')[0].GetAttribute('Context') -cne 'System'){Stop-L 'L_TASK_CONTEXT_CHANGED'}
 $sid=[string]$Definition.Principal.UserId;if(-not $sid.StartsWith('S-1-',[StringComparison]::OrdinalIgnoreCase)){$sid=([Security.Principal.NTAccount]::new($sid)).Translate([Security.Principal.SecurityIdentifier]).Value}
 if($sid -cne 'S-1-5-18' -or [int]$Definition.Principal.LogonType -ne 5 -or [int]$Definition.Principal.RunLevel -ne 1 -or (Value-L '/t:Task/t:Principals/t:Principal/t:UserId') -cne 'S-1-5-18' -or (Value-L '/t:Task/t:Principals/t:Principal/t:RunLevel') -cne 'HighestAvailable' -or (Nodes-L '/t:Task/t:Principals/t:Principal/t:LogonType').Count -ne 0){Stop-L 'L_TASK_SYSTEM_PRINCIPAL_CHANGED'}
 $a=$Definition.Actions.Item(1)
 if([int]$a.Type -ne 0 -or -not ([string]$a.Path).Equals($HostPath,[StringComparison]::OrdinalIgnoreCase) -or [string]$a.Arguments -cne '--serve-once' -or -not ([string]$a.WorkingDirectory).Equals($System,[StringComparison]::OrdinalIgnoreCase)){Stop-L 'L_TASK_NATIVE_ACTION_CHANGED'}
 if(-not (Value-L '/t:Task/t:Actions/t:Exec/t:Command').Equals($HostPath,[StringComparison]::OrdinalIgnoreCase) -or (Value-L '/t:Task/t:Actions/t:Exec/t:Arguments') -cne '--serve-once' -or -not (Value-L '/t:Task/t:Actions/t:Exec/t:WorkingDirectory').Equals($System,[StringComparison]::OrdinalIgnoreCase)){Stop-L 'L_TASK_XML_ACTION_CHANGED'}
 # Absent XML settings resolve ONLY to their documented Scheduler schema default;
 # every effective value must also match the native COM property. Desired nondefaults
 # (e.g. AllowHardTerminate=false) therefore cannot disappear and silently pass.
 $rows=@(
  @('AllowStartOnDemand','AllowDemandStart',$true,$true),@('Enabled','Enabled',$true,$true),
  @('AllowHardTerminate','AllowHardTerminate',$true,$false),@('StartWhenAvailable','StartWhenAvailable',$false,$false),
  @('WakeToRun','WakeToRun',$false,$false),@('DisallowStartIfOnBatteries','DisallowStartIfOnBatteries',$true,$false),
  @('StopIfGoingOnBatteries','StopIfGoingOnBatteries',$true,$false),@('RunOnlyIfNetworkAvailable','RunOnlyIfNetworkAvailable',$false,$false),@('Hidden','Hidden',$false,$false)
 )
 foreach($row in $rows){$nodes=Nodes-L ('/t:Task/t:Settings/t:'+$row[0]);if($nodes.Count -gt 1){Stop-L 'L_TASK_DUPLICATE_SETTING'};$effective=$row[2];if($nodes.Count -eq 1){try{$effective=[Xml.XmlConvert]::ToBoolean($nodes[0].InnerText.Trim())}catch{Stop-L 'L_TASK_BOOLEAN_SETTING_INVALID'}};$native=$Definition.Settings.($row[1]);if($native -isnot [bool] -or $effective -ne $row[3] -or $native -ne $row[3]){Stop-L 'L_TASK_EFFECTIVE_SETTING_CHANGED'}}
 $multi=Nodes-L '/t:Task/t:Settings/t:MultipleInstancesPolicy';if($multi.Count -gt 1 -or ($multi.Count -eq 1 -and $multi[0].InnerText -cne 'IgnoreNew') -or [int]$Definition.Settings.MultipleInstances -ne 2){Stop-L 'L_TASK_MULTIPLE_INSTANCE_POLICY'}
 $duration=Value-L '/t:Task/t:Settings/t:ExecutionTimeLimit';if([Xml.XmlConvert]::ToTimeSpan($duration) -ne [TimeSpan]::FromMinutes(2) -or [Xml.XmlConvert]::ToTimeSpan([string]$Definition.Settings.ExecutionTimeLimit) -ne [TimeSpan]::FromMinutes(2)){Stop-L 'L_TASK_EXECUTION_BOUND_CHANGED'}
 if((Nodes-L '/t:Task/t:Settings/t:RestartOnFailure').Count -ne 0 -or [int]$Definition.Settings.RestartCount -ne 0){Stop-L 'L_TASK_RESTART_FORBIDDEN'}
}
function Assert-LRegisteredTask($Task,[string]$Description,[string]$OwnerSid,[string]$HostPath,[string]$System){
 if([string]$Task.Path -cne '\ChatGPTRemoteCommanderOwnerIssuerV1'){Stop-L 'L_TASK_PATH_CHANGED'}
 Assert-LDefinition $Task.Definition ([string]$Task.Xml) $Description $HostPath $System
 Assert-LTaskSecurity ([string]$Task.GetSecurityDescriptor(7)) $OwnerSid
 if([int]$Task.State -ne 3 -or [int]$Task.GetInstances(0).Count -ne 0){Stop-L 'L_EXISTING_TASK_NOT_IDLE_NO_STOP'}
}
try{
 $script:phase='KnownFolderRoots';$roots=Get-LRoots $ExpectedProgramRoot $ExpectedStateRoot
 if($Operation -ceq 'roots'){@{schema='RC_OWNER_L_ROOT_AGREEMENT_V1';status='NATIVE_CHILD_ROOTS_AGREE';protectedFilesOpened=$false;taskApiCalled=$false}|ConvertTo-Json -Compress;exit 0}
 $state=$roots.stateRoot;$program=$roots.programRoot;$script:phase='ReadKOwnership'
 $intent=[IO.File]::ReadAllText($state+'\finalization-k.intent.json')|ConvertFrom-Json;$prepared=[IO.File]::ReadAllText($state+'\task-k.prepared.json')|ConvertFrom-Json
 $id=[Security.Principal.WindowsIdentity]::GetCurrent();$principal=[Security.Principal.WindowsPrincipal]::new($id)
 if($id.User.Value -cne $intent.ownerSid -or -not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) -or [Diagnostics.Process]::GetCurrentProcess().SessionId -ne $intent.ownerSessionId){Stop-L 'L_SAME_OWNER_ADMIN_SESSION_REQUIRED'}
 if($intent.kId -cnotmatch '^finalize-k:[a-f0-9]{32}$' -or $prepared.kId -cne $intent.kId -or $prepared.ownerSid -cne $intent.ownerSid -or $prepared.enrollmentId -cne $intent.enrollmentId -or $prepared.bundleSha256 -cne $intent.bundleSha256 -or $prepared.taskName -cne '\ChatGPTRemoteCommanderOwnerIssuerV1'){Stop-L 'L_K_INPUT_BINDING'}
 $description='Remote Commander owner selftest issuer K; bundle='+$intent.bundleSha256+'; enrollment='+$intent.enrollmentId+'; finalization='+$intent.kId
 $script:phase='ReadExistingTask';$service=New-Object -ComObject Schedule.Service;$service.Connect();$task=$service.GetFolder('\').GetTask('ChatGPTRemoteCommanderOwnerIssuerV1')
 $script:phase='AttestEffectiveDefinitionAndSecurity';Assert-LRegisteredTask $task $description $intent.ownerSid ($program+'\CommanderNativeIssuer.exe') ([Environment]::SystemDirectory)
 @{schema='RC_OWNER_L_TASK_ATTESTED_V1';status='EXISTING_K_TASK_ATTESTED_NOT_STARTED';taskName='\ChatGPTRemoteCommanderOwnerIssuerV1';kId=$intent.kId;xml=$task.Xml;sddl=$task.GetSecurityDescriptor(7);nativeSystemSid='S-1-5-18';nativeLogonType=[int]$task.Definition.Principal.LogonType;started=$false}|ConvertTo-Json -Compress
}catch{
 $top=$_.Exception;$primary=$top;while($primary.InnerException){$primary=$primary.InnerException};$code='L_TASK_HELPER_FAILURE';if($top.Data.Contains('code')){$code=[string]$top.Data['code']}
 $hr=[int]$primary.HResult;$u=[BitConverter]::ToUInt32([BitConverter]::GetBytes($hr),0)
 [Console]::Error.WriteLine((@{schema='RC_OWNER_K_HELPER_ERROR_V1';code=$code;phase=$script:phase;hresult=$hr;hresultHex=('0x'+$u.ToString('X8'));exceptionType=$primary.GetType().Name;automaticRetryAllowed=$false}|ConvertTo-Json -Compress));exit 2
}
