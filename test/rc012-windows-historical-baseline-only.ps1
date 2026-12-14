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
