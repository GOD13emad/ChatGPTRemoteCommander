#requires -Version 7.0
# Historical baseline observation and negative test ONLY. Never a release acceptance.
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
if($env:GITHUB_ACTIONS -cne 'true' -or $env:CI -cne 'true' -or
 $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or $env:RUNNER_OS -cne 'Windows' -or
 $env:GITHUB_EVENT_NAME -cne 'workflow_dispatch' -or
 $env:GITHUB_REPOSITORY -cne 'GOD13emad/ChatGPTRemoteCommander' -or
 $env:GITHUB_REF -cne 'refs/heads/qa/rc012-dev152-windows-baseline-20261214'){
 throw 'RC012_BASELINE_HOSTED_ONLY'
}
if((git -C $env:GITHUB_WORKSPACE rev-parse HEAD).Trim() -cne $env:GITHUB_SHA){throw 'RC012_BASELINE_SOURCE_DRIFT'}
function Sha([string]$p){(Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLowerInvariant()}
$dest=Join-Path $env:RUNNER_TEMP 'rc012-baseline-assets'
$old=Join-Path $dest 'Remote-Commander-Unified-0.12.0-dev.88-Windows-x64.exe'
$new=Join-Path $dest 'Remote-Commander-Unified-0.12.0-dev.152-Windows-x64.exe'
$pin=Join-Path $PSScriptRoot 'rc012-dev88-archive-inventory.json'
if((Sha $old) -cne 'a3440414849c474b981d45cc4aa1fb33cf984ebc0a3cfb5ce4ec53e2f550ffaa' -or
 (Sha $new) -cne 'bcf5fb1dfa8d93b7448706c6a77d385bcefdfc051c13efb1aa16378a884419c3' -or
 (Sha $pin) -cne '95c1f2bae8889ab9c618eea0bc445cb4571d4e84f7705c2d87d967bf8431861f'){throw 'RC012_BASELINE_ARTIFACT_OR_INVENTORY_DRIFT'}
$reference=Get-Content -LiteralPath $pin -Raw|ConvertFrom-Json -AsHashtable
if($reference.fileCount -ne 526 -or $reference.files.Count -ne 526 -or $reference.directoryCount -ne 38){throw 'RC012_BASELINE_REFERENCE_INVALID'}
$install=Join-Path $env:LOCALAPPDATA 'Programs\remote-commander-unified'
$reg='HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'
$key=Join-Path $reg 'e8b3b1a5-66f7-5b0b-b5ed-ddf867067934'
$owner=Join-Path $env:LOCALAPPDATA 'ChatGPTRemoteCommander'
$tunnels=Join-Path $env:APPDATA 'tunnel-client'
$roaming=Join-Path $env:APPDATA 'ChatGPTRemoteCommander'
foreach($p in @($install,$key,(Join-Path $reg 'RemoteCommander'),$owner,$tunnels,$roaming,
 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\RemoteCommander',
 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\e8b3b1a5-66f7-5b0b-b5ed-ddf867067934',
 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\RemoteCommander')){
 if(Test-Path -LiteralPath $p){throw 'RC012_BASELINE_HOST_NOT_EMPTY'}
}
if(@(Get-Process tunnel-client -ErrorAction SilentlyContinue).Count){throw 'RC012_BASELINE_TUNNEL_PRESENT'}
function Read-Tree([string]$root){
 $items=[ordered]@{}
 $dirs=[Collections.Generic.List[string]]::new()
 $pending=[Collections.Generic.Stack[string]]::new()
 $pending.Push($root)
 while($pending.Count){
  $dir=$pending.Pop()
  $d=Get-Item -LiteralPath $dir -Force
  if(!$d.PSIsContainer -or $d.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)){throw 'RC012_BASELINE_UNSAFE_DIRECTORY'}
  foreach($item in Get-ChildItem -LiteralPath $dir -Force){
   if($item.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)){throw 'RC012_BASELINE_REPARSE_REFUSED'}
   $rel=[IO.Path]::GetRelativePath($root,$item.FullName).Replace('\','/')
   if($item.PSIsContainer){$dirs.Add($rel);$pending.Push($item.FullName)}
   else{$items[$rel]=[ordered]@{bytes=$item.Length;sha256=(Sha $item.FullName)}}
  }
  if($items.Count -gt 1000 -or $dirs.Count -gt 100){throw 'RC012_BASELINE_TREE_LIMIT'}
 }
 return @{files=$items;directories=@($dirs|Sort-Object -CaseSensitive)}
}
New-Item -ItemType Directory -Path $owner,$tunnels|Out-Null
$marker=Join-Path $owner 'RC012_QA_SYNTHETIC.txt'
$tunnelMarker=Join-Path $tunnels 'RC012_QA_SYNTHETIC.txt'
foreach($f in @($marker,$tunnelMarker)){[IO.File]::WriteAllText($f,'RC012-SYNTHETIC-NO-SECRETS')}
$markerSha=Sha $marker
function Invoke-Native([string]$file){
 $p=Start-Process -FilePath $file -ArgumentList '/S' -PassThru -NoNewWindow
 try{
  if(!$p.WaitForExit(180000)){Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue;throw 'RC012_BASELINE_INSTALL_TIMEOUT'}
  return $p.ExitCode
 }finally{$p.Dispose()}
}
function Assert-Markers {
 if((Sha $marker) -cne $markerSha -or (Sha $tunnelMarker) -cne $markerSha -or
  @(Get-Process tunnel-client -ErrorAction SilentlyContinue).Count){throw 'RC012_BASELINE_SYNTHETIC_STATE_CHANGED'}
}
function Read-Registration {
 $r=Get-ItemProperty -LiteralPath $key
 if($r.DisplayVersion -cne '0.12.0-dev.88' -or $r.DisplayName -cnotlike 'Remote Commander *'){throw 'RC012_BASELINE_REGISTRY_IDENTITY'}
 $k=Get-Item -LiteralPath $key
 $v=[ordered]@{}
 foreach($n in @($k.GetValueNames()|Sort-Object -CaseSensitive)){
  $v[$n]=[ordered]@{kind=[string]$k.GetValueKind($n);value=$k.GetValue($n,$null,[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)}
 }
 return ($v|ConvertTo-Json -Depth 8 -Compress)
}
if((Invoke-Native $old) -ne 0){throw 'RC012_BASELINE_OLD_INSTALL_FAILED'}
$before=Read-Tree $install
$registration=Read-Registration
foreach($name in $reference.files.Keys){
 if(!$before.files.Contains($name) -or
  $before.files[$name].sha256 -cne $reference.files[$name].sha256 -or
  $before.files[$name].bytes -ne $reference.files[$name].bytes){throw "RC012_BASELINE_PAYLOAD_MISMATCH $name"}
}
$extras=@($before.files.Keys|Where-Object {!$reference.files.Contains($_)})
if($extras.Count -ne 1 -or $extras[0] -cne 'Uninstall Remote Commander.exe'){throw ('RC012_BASELINE_UNEXPECTED_INSTALLED_EXTRA '+($extras -join ','))}
Assert-Markers
Write-Output 'RC012_BASELINE_INSTALLED_PAYLOAD_526_OF_526_AND_REGISTRATION_PASS'
$denial=Invoke-Native $new
if($denial -eq 0){throw 'RC012_BASELINE_STANDALONE_GUARD_DID_NOT_DENY'}
$after=Read-Tree $install
if($before.files.Count -ne $after.files.Count -or ($before.directories -join '|') -cne ($after.directories -join '|')){throw 'RC012_BASELINE_DENIAL_TREE_CHANGED'}
foreach($name in $before.files.Keys){
 if(!$after.files.Contains($name) -or $after.files[$name].bytes -ne $before.files[$name].bytes -or
  $after.files[$name].sha256 -cne $before.files[$name].sha256){throw 'RC012_BASELINE_DENIAL_FILE_CHANGED'}
}
if((Read-Registration) -cne $registration){throw 'RC012_BASELINE_DENIAL_REGISTRATION_CHANGED'}
Assert-Markers
Write-Output (@{status='RC012_STANDALONE_DENIAL_PRESERVES_HISTORICAL_BASELINE_PASS';nativeExitCode=$denial;payloadFilesVerified=526;installedFilesVerified=$before.files.Count;uninstallerSha256=$before.files['Uninstall Remote Commander.exe'].sha256;registryUnchanged=$true;syntheticMarkersUnchanged=$true;upgradeVerified=$false;ownerTaskPreservationVerified=$false;stablePromotionAllowed=$false}|ConvertTo-Json -Compress)

# Native uninstall/reinstall recovery is distinct from in-place upgrade.
# Only this disposable host without native owner profiles/tasks is eligible.
function Assert-NoNativeOwner {
 $paths=@((Join-Path $roaming 'unified-profiles'),(Join-Path $roaming 'private-pair'))
 foreach($p in $paths){if(Test-Path -LiteralPath $p){throw 'RC012_RECOVERY_NATIVE_OWNER_PRESENT'}}
 $tasks=@(Get-ScheduledTask -ErrorAction Stop|Where-Object {$_.TaskName -like 'ChatGPTRemoteCommander*' -or $_.TaskName -like 'RemoteCommander*'})
 if($tasks.Count){throw 'RC012_RECOVERY_OWNER_TASK_PRESENT'}
 Assert-Markers
}
function Assert-TreeEquals($expected,$actual){
 if($expected.files.Count -ne $actual.files.Count -or
  ($expected.directories -join '|') -cne ($actual.directories -join '|')){throw 'RC012_RECOVERY_TREE_CHANGED'}
 foreach($name in $expected.files.Keys){
  if(!$actual.files.Contains($name) -or $actual.files[$name].bytes -ne $expected.files[$name].bytes -or
    $actual.files[$name].sha256 -cne $expected.files[$name].sha256){throw 'RC012_RECOVERY_FILE_CHANGED'}
 }
}
function Remove-ObservedNative($snapshot,[string]$version){
 Assert-NoNativeOwner
 $r=Get-ItemProperty -LiteralPath $key
 if($r.DisplayVersion -cne $version){throw 'RC012_RECOVERY_VERSION_DRIFT'}
 Assert-TreeEquals $snapshot (Read-Tree $install)
 $uninstaller=Join-Path $install 'Uninstall Remote Commander.exe'
 $u=Get-Item -LiteralPath $uninstaller -Force
 if($u.PSIsContainer -or $u.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint) -or
  (Sha $uninstaller) -cne $snapshot.files['Uninstall Remote Commander.exe'].sha256){throw 'RC012_RECOVERY_UNINSTALLER_DRIFT'}
 if((Invoke-Native $uninstaller) -ne 0){throw 'RC012_RECOVERY_UNINSTALL_FAILED'}
 # NSIS can finish its self-delete asynchronously; observe, never delete.
 $deadline=[DateTime]::UtcNow.AddSeconds(30)
 do {
  $directoryPresent=Test-Path -LiteralPath $install
  $registrationPresent=Test-Path -LiteralPath $key
  if(!$directoryPresent -and !$registrationPresent){break}
  if([DateTime]::UtcNow -ge $deadline){break}
  Start-Sleep -Milliseconds 250
 } while($true)
 Write-Output (@{status='RC012_RECOVERY_NATIVE_ABSENCE_OBSERVATION';version=$version;directoryPresent=$directoryPresent;registrationPresent=$registrationPresent}|ConvertTo-Json -Compress)
 if($directoryPresent -or $registrationPresent){throw 'RC012_RECOVERY_NATIVE_ABSENCE_UNVERIFIED'}
 Assert-NoNativeOwner
}
Assert-NoNativeOwner
if($before.files['Uninstall Remote Commander.exe'].sha256 -cne '6e80659b4e077c3e5929c7301116b41a0379cf6f59c90cf96186beb87cd48ab2'){throw 'RC012_RECOVERY_HISTORICAL_UNINSTALLER_PIN_MISMATCH'}
# Independently attested candidate archive: validate the entire selected payload
# against the installed tree, not only the registration's version.
$zip=Join-Path $env:ProgramFiles '7-Zip\7z.exe'
if(!(Test-Path -LiteralPath $zip -PathType Leaf)){throw 'RC012_RECOVERY_EXTRACTOR_MISSING'}
$refNew=Join-Path $dest 'candidate-reference'
if(Test-Path -LiteralPath $refNew){throw 'RC012_RECOVERY_REFERENCE_EXISTS'}
New-Item -ItemType Directory -Path $refNew|Out-Null
& $zip x -t7z -y "-o$refNew" $new | Out-Null
if($LASTEXITCODE){throw 'RC012_RECOVERY_EXTRACT_FAILED'}
$candidateReference=Read-Tree $refNew
if($candidateReference.files.Count -lt 526){throw 'RC012_RECOVERY_CANDIDATE_REFERENCE_INCOMPLETE'}
$manifest=Get-Content -LiteralPath (Join-Path $refNew 'resources\core\source-manifest.json') -Raw|ConvertFrom-Json
if($manifest.head -cne 'e2c55d77ee7248b78b17363a5d2765760e5c433e' -or $manifest.count -ne 486){throw 'RC012_RECOVERY_CANDIDATE_SOURCE_DRIFT'}
# The ordinary native uninstaller and installer are used as documented.
# No directory/registry removal by the test, no profile relocation or guard exception.
Remove-ObservedNative $before '0.12.0-dev.88'
Write-Output 'RC012_RECOVERY_HISTORICAL_NATIVE_ABSENCE_PASS'
if((Sha $new) -cne 'bcf5fb1dfa8d93b7448706c6a77d385bcefdfc051c13efb1aa16378a884419c3'){throw 'RC012_RECOVERY_CANDIDATE_DRIFT'}
if((Invoke-Native $new) -ne 0){throw 'RC012_RECOVERY_CANDIDATE_FRESH_INSTALL_FAILED'}
$installedNew=Read-Tree $install
$r=Get-ItemProperty -LiteralPath $key
if($r.DisplayVersion -cne '0.12.0-dev.152'){throw 'RC012_RECOVERY_CANDIDATE_REGISTRATION_DRIFT'}
foreach($name in $candidateReference.files.Keys){
 if(!$installedNew.files.Contains($name) -or $installedNew.files[$name].sha256 -cne $candidateReference.files[$name].sha256 -or
  $installedNew.files[$name].bytes -ne $candidateReference.files[$name].bytes){throw "RC012_RECOVERY_CANDIDATE_FILE_MISMATCH $name"}
}
$extra=@($installedNew.files.Keys|Where-Object {!$candidateReference.files.Contains($_)})
if($extra.Count -ne 1 -or $extra[0] -cne 'Uninstall Remote Commander.exe'){throw 'RC012_RECOVERY_CANDIDATE_EXTRA_FILES'}
Assert-NoNativeOwner
Write-Output ('RC012_RECOVERY_CANDIDATE_FRESH_PAYLOAD_PASS count='+$candidateReference.files.Count)
Remove-ObservedNative $installedNew '0.12.0-dev.152'
if((Sha $old) -cne 'a3440414849c474b981d45cc4aa1fb33cf984ebc0a3cfb5ce4ec53e2f550ffaa'){throw 'RC012_RECOVERY_HISTORICAL_DRIFT'}
if((Invoke-Native $old) -ne 0){throw 'RC012_RECOVERY_HISTORICAL_REINSTALL_FAILED'}
$restored=Read-Tree $install
Assert-TreeEquals $before $restored
if((Read-Registration) -cne $registration){throw 'RC012_RECOVERY_RESTORED_REGISTRY_CHANGED'}
Assert-NoNativeOwner
Write-Output (@{status='RC012_DISPOSABLE_NATIVE_UNINSTALL_REINSTALL_RECOVERY_PASS';historicalFilesRestored=$restored.files.Count;candidatePayloadFilesVerified=$candidateReference.files.Count;registryRestored=$true;syntheticMarkersPreserved=$true;inPlaceUpgradeVerified=$false;liveOwnerProfilePreservationVerified=$false;ownerTaskPreservationVerified=$false;stablePromotionAllowed=$false}|ConvertTo-Json -Compress)
