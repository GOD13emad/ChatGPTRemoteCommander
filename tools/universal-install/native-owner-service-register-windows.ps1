#requires -Version 5.1
# Exact installed owner-local read-only Canary registration.
# This is an OS effect after native owner approval, not a J01/Worker grant.
[CmdletBinding()]
param([ValidateSet('Inspect','Register')][string]$Mode='Inspect')
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
function Deny([string]$code){throw $code}
if(-not [Runtime.InteropServices.RuntimeInformation]::IsOSPlatform(
  [Runtime.InteropServices.OSPlatform]::Windows)){Deny 'RC012_WIN_TASK_EFFECT_WINDOWS_REQUIRED'}
$owner=[Security.Principal.WindowsIdentity]::GetCurrent()
if(-not $owner.User -or $owner.IsSystem -or $owner.IsAnonymous){Deny 'RC012_WIN_TASK_EFFECT_OWNER_REQUIRED'}
function SameOwner([string]$user){
  try{
    if([string]::IsNullOrWhiteSpace($user)){return $false}
    if($user -eq $owner.User.Value){return $true}
    return ([Security.Principal.NTAccount]::new($user)).Translate(
      [Security.Principal.SecurityIdentifier]).Value -eq $owner.User.Value
  }catch{return $false}
}
$local=[Environment]::GetFolderPath('LocalApplicationData')
$roaming=[Environment]::GetFolderPath('ApplicationData')
if([string]::IsNullOrWhiteSpace($local) -or [string]::IsNullOrWhiteSpace($roaming)){
  Deny 'RC012_WIN_TASK_EFFECT_KNOWN_FOLDERS_REQUIRED'
}
$install=Join-Path $local 'Programs\remote-commander-unified'
$core=Join-Path $install 'resources\core'
$manifestPath=Join-Path $core 'source-manifest.json'
$launcher=Join-Path $core 'tools\universal-install\native-owner-service-launcher-windows.ps1'
$entry=Join-Path $core 'src\server-v0.3.mjs'
$bootstrap=Join-Path $core 'src\rc012-owner-native-scoped-canary-bootstrap-windows.mjs'
$exe=Join-Path $install 'Remote Commander.exe'
$configPath=Join-Path $roaming 'ChatGPTRemoteCommander\unified-profiles\default\config.json'
$name='ChatGPTRemoteCommander-Unified-NativeOwner-v012'
$taskPath='\'
$ps='C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
$actionArgs='-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -File "'+$launcher+'" -Mode Canary'
foreach($directory in @($install,$core,(Split-Path $configPath -Parent))){
  $item=Get-Item -LiteralPath $directory -Force -ErrorAction Stop
  if(-not $item.PSIsContainer -or $item.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)){
    Deny 'RC012_WIN_TASK_EFFECT_ROOT_UNTRUSTED'
  }
}
foreach($file in @($manifestPath,$launcher,$entry,$bootstrap,$exe,$configPath,$ps)){
  $item=Get-Item -LiteralPath $file -Force -ErrorAction Stop
  if($item.PSIsContainer -or $item.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)){
    Deny 'RC012_WIN_TASK_EFFECT_FILE_UNTRUSTED'
  }
}
function Sha256([string]$file){
  $stream=[IO.File]::Open($file,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
  $algorithm=[Security.Cryptography.SHA256]::Create()
  try{return [BitConverter]::ToString($algorithm.ComputeHash($stream)).Replace('-','').ToLowerInvariant()}
  finally{$algorithm.Dispose();$stream.Dispose()}
}
$manifest=Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8|ConvertFrom-Json
if($manifest.schema -ne 2 -or [string]$manifest.head -cnotmatch '^[a-f0-9]{40}$' -or
   $manifest.count -lt 100 -or $null -eq $manifest.files){
  Deny 'RC012_WIN_TASK_EFFECT_MANIFEST_INVALID'
}
foreach($pair in @(
  @('tools/universal-install/native-owner-service-launcher-windows.ps1',$launcher),
  @('src/server-v0.3.mjs',$entry),
  @('src/rc012-owner-native-scoped-canary-bootstrap-windows.mjs',$bootstrap)
)){
  $hash=$manifest.files.PSObject.Properties[$pair[0]]
  if($null -eq $hash -or [string]$hash.Value -cnotmatch '^[a-f0-9]{64}$' -or
    (Sha256 $pair[1]) -cne [string]$hash.Value){
    Deny 'RC012_WIN_TASK_EFFECT_SOURCE_HASH_INVALID'
  }
}
$config=Get-Content -LiteralPath $configPath -Raw -Encoding UTF8|ConvertFrom-Json
$corePort=[int]$config.port
$httpsPort=[int]$config.nativeOwnerService.httpsPort
if($config.host -cne '127.0.0.1' -or
   $config.deviceName -ine [System.Net.Dns]::GetHostName() -or
   $config.instance.profile -cne 'default' -or
   $config.instance.isolated -ne $true -or
   $config.requireTrustedIngress -ne $true -or
   $config.powerMode.enabled -ne $false -or
   $config.autoUpdate.enabled -ne $false -or
   $config.nativeOwnerService.schema -cne 'rc012-windows-owner-canary-v1' -or
   $config.nativeOwnerService.sourceHead -cne $manifest.head -or
   $config.nativeOwnerService.tunnelProfile -cne 'chatgpt-remote-commander' -or
   $corePort -lt 49152 -or $corePort -gt 65535 -or
   $httpsPort -lt 49152 -or $httpsPort -gt 65535 -or $corePort -eq $httpsPort){
  Deny 'RC012_WIN_TASK_EFFECT_PROFILE_UNQUALIFIED'
}
$dir=(Split-Path $configPath -Parent)
$acl=([IO.DirectoryInfo]::new($dir)).GetAccessControl(
  [Security.AccessControl.AccessControlSections]'Owner,Access')
$allowed=@($owner.User.Value,'S-1-5-18','S-1-5-32-544')
if(-not $acl.AreAccessRulesProtected -or
   $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $owner.User.Value){
  Deny 'RC012_WIN_TASK_EFFECT_PROFILE_ACL_UNTRUSTED'
}
foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
  if($rule.AccessControlType -ne 'Allow' -or $allowed -notcontains $rule.IdentityReference.Value){
    Deny 'RC012_WIN_TASK_EFFECT_PROFILE_ACL_UNTRUSTED'
  }
}
if($null -ne (Get-ScheduledTask -TaskName $name -TaskPath $taskPath -ErrorAction SilentlyContinue)){
  Deny 'RC012_WIN_TASK_EFFECT_ALREADY_REGISTERED'
}
$receipt=[ordered]@{
  schema='rc012-native-windows-owner-task-effect-plan-v1'
  taskName=$name
  sourceHead=[string]$manifest.head
  corePort=$corePort
  httpsPort=$httpsPort
  ownerSessionRequired=$true
  logonType='Interactive'
  runLevel='Limited'
  taskRegistrationAuthorized=$false
  workerGrantIssued=$false
  mainMcpCutover=$false
}
if($Mode -eq 'Inspect'){
  $receipt | ConvertTo-Json -Compress -Depth 3
  exit 0
}
if(-not [Environment]::UserInteractive -or
   [Diagnostics.Process]::GetCurrentProcess().SessionId -le 0){
  Deny 'RC012_WIN_TASK_EFFECT_INTERACTIVE_OWNER_REQUIRED'
}
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$form=New-Object Windows.Forms.Form
$form.Text='Remote Commander - Install owner-limited Native Canary task'
$form.Width=840
$form.Height=390
$form.StartPosition='CenterScreen'
$form.TopMost=$true
$form.ShowInTaskbar=$true
$form.FormBorderStyle='FixedDialog'
$form.MaximizeBox=$false
$form.MinimizeBox=$false
$label=New-Object Windows.Forms.Label
$label.SetBounds(18,16,790,265)
$label.Font=New-Object Drawing.Font('Segoe UI',10)
$label.Text=(@(
 'Register and start ONE Native Owner read-only Canary Task?','',
 "Task: $name",
 "Installed source: $($manifest.head)",
 'Action: Windows PowerShell 5.1 -> installed Core (Electron Node mode)',
 'Owner: current Windows account, Interactive and Limited',
 'Trigger: owner logon; one instance only',
 "Local-only ports: $corePort and $httpsPort",'',
 'NO Administrator; NO J01/Worker grant, Tunnel replacement or ChatGPT cutover.',
 'On failed verification, the new Task is removed only if identity is unchanged.'
) -join [Environment]::NewLine)
$form.Controls.Add($label)
$yes=New-Object Windows.Forms.Button
$yes.Text='Approve owner Canary'
$yes.SetBounds(440,292,185,40)
$yes.DialogResult=[Windows.Forms.DialogResult]::Yes
$form.Controls.Add($yes)
$no=New-Object Windows.Forms.Button
$no.Text='Decline'
$no.SetBounds(648,292,140,40)
$no.DialogResult=[Windows.Forms.DialogResult]::No
$form.Controls.Add($no)
$form.AcceptButton=$no
$form.CancelButton=$no
$timer=New-Object Windows.Forms.Timer
$timer.Interval=85000
$timer.Add_Tick({$timer.Stop();$form.DialogResult=[Windows.Forms.DialogResult]::No;$form.Close()})
$timer.Start()
try{$choice=$form.ShowDialog()}finally{$timer.Stop();$timer.Dispose();$form.Dispose()}
if($choice -ne [Windows.Forms.DialogResult]::Yes){
  Deny 'RC012_WIN_TASK_EFFECT_OWNER_DID_NOT_APPROVE'
}
if($null -ne (Get-ScheduledTask -TaskName $name -TaskPath $taskPath -ErrorAction SilentlyContinue)){
  Deny 'RC012_WIN_TASK_EFFECT_CONCURRENT_REGISTRATION'
}
$created=$false
$verified=$false
# A private attempt token is never a grant. It scopes any compensating task
# cleanup to this one locally acknowledged registration.
$attemptId=[guid]::NewGuid().ToString('N')
$taskDescription='One owner-local read-only Canary; no J01/Worker authority; attempt='+$attemptId
try{
  $action=New-ScheduledTaskAction -Execute $ps -Argument $actionArgs -WorkingDirectory $core
  $principal=New-ScheduledTaskPrincipal -UserId $owner.Name -LogonType Interactive -RunLevel Limited
  $trigger=New-ScheduledTaskTrigger -AtLogOn -User $owner.Name
  $settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero)
  [void](Register-ScheduledTask -TaskName $name -TaskPath $taskPath -Action $action -Principal $principal -Trigger $trigger -Settings $settings -Description $taskDescription -ErrorAction Stop)
  $created=$true
  $t=Get-ScheduledTask -TaskName $name -TaskPath $taskPath -ErrorAction Stop
  if([string]$t.Description -cne $taskDescription -or
     @($t.Actions).Count -ne 1 -or
     [string]$t.Actions[0].Execute -ine $ps -or
     [string]$t.Actions[0].Arguments -cne $actionArgs -or
     [string]$t.Actions[0].WorkingDirectory -ine $core -or
     (-not (SameOwner ([string]$t.Principal.UserId))) -or
     [string]$t.Principal.LogonType -notin @('Interactive','InteractiveToken') -or
     [string]$t.Principal.RunLevel -notin @('Limited','LeastPrivilege') -or
     (@($t.Triggers).Count -ne 1 -or -not (SameOwner ([string]$t.Triggers[0].UserId))) -or
     [string]$t.Settings.MultipleInstances -ne 'IgnoreNew'){
    Deny 'RC012_WIN_TASK_EFFECT_POSTREGISTER_UNQUALIFIED'
  }
  Start-ScheduledTask -TaskName $name -TaskPath $taskPath -ErrorAction Stop
  $deadline=[DateTime]::UtcNow.AddSeconds(88)
  while([DateTime]::UtcNow -lt $deadline){
    $task=Get-ScheduledTask -TaskName $name -TaskPath $taskPath -ErrorAction Stop
    if([string]$task.State -eq 'Running'){
      try{
        $health=Invoke-RestMethod -Uri "http://127.0.0.1:$corePort/health" -TimeoutSec 2 -ErrorAction Stop
        if($health.ok -eq $true -and
           $health.protectedIngress.required -eq $true -and
           $health.protectedIngress.wired -eq $true -and
           $health.protectedIngress.ready -eq $false -and
           $health.protectedIngress.code -eq 'V2_G1_J01_ACTION_ACCEPTANCE_PENDING' -and
           $health.privilegedLegacyHttpQuarantined -eq $true){
          $verified=$true
          break
        }
      }catch{ }
    }
    Start-Sleep -Milliseconds 750
  }
  if(-not $verified){Deny 'RC012_WIN_TASK_EFFECT_LIVE_CANARY_NOT_VERIFIED'}
  [Console]::WriteLine('RC012_WIN_OWNER_TASK_EFFECT_REGISTERED_LIVE_READONLY_CANARY_PASS')
  [Console]::WriteLine('RC012_WIN_OWNER_TASK_EFFECT_SOURCE_HEAD='+$manifest.head)
  [Console]::WriteLine('RC012_WIN_OWNER_TASK_EFFECT_PORTS='+$corePort+','+$httpsPort)
}catch{
  $original=$_
  # Ambiguous registration results have no locally proven ownership.
  # Preserve the unknown task and require owner-native reconciliation.
  if(-not $created){
    [Console]::Error.WriteLine('RC012_WIN_TASK_EFFECT_REGISTRATION_OUTCOME_UNKNOWN_LEFT_UNMODIFIED')
    throw $original
  }
  # Even after local acknowledgment, cleanup requires this attempt's token
  # and exact original principal/action identity.
  try{
    $existing=Get-ScheduledTask -TaskName $name -TaskPath $taskPath -ErrorAction SilentlyContinue
    if($null -ne $existing){
      if([string]$existing.Description -ceq $taskDescription -and
         @($existing.Actions).Count -eq 1 -and
         [string]$existing.Actions[0].Execute -ieq $ps -and
         [string]$existing.Actions[0].Arguments -ceq $actionArgs -and
         [string]$existing.Actions[0].WorkingDirectory -ieq $core -and
         (SameOwner ([string]$existing.Principal.UserId)) -and
         [string]$existing.Principal.LogonType -in @('Interactive','InteractiveToken') -and
         [string]$existing.Principal.RunLevel -in @('Limited','LeastPrivilege') -and
         @($existing.Triggers).Count -eq 1 -and
         (SameOwner ([string]$existing.Triggers[0].UserId))){
        if([string]$existing.State -eq 'Running'){
          Stop-ScheduledTask -TaskName $name -TaskPath $taskPath -ErrorAction Stop
        }
        Unregister-ScheduledTask -TaskName $name -TaskPath $taskPath -Confirm:$false -ErrorAction Stop
        if($null -eq (Get-ScheduledTask -TaskName $name -TaskPath $taskPath -ErrorAction SilentlyContinue)){
          [Console]::Error.WriteLine('RC012_WIN_TASK_EFFECT_FAILED_AND_EXACT_TASK_REMOVED')
        }else{[Console]::Error.WriteLine('RC012_WIN_TASK_EFFECT_CLEANUP_UNVERIFIED')}
      }else{[Console]::Error.WriteLine('RC012_WIN_TASK_EFFECT_CHANGED_IDENTITY_LEFT_UNMODIFIED')}
    }
  }catch{[Console]::Error.WriteLine('RC012_WIN_TASK_EFFECT_CLEANUP_UNVERIFIED')}
  throw $original
}
