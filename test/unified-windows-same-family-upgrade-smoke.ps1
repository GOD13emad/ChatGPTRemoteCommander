#requires -Version 7.0
# Disposable GitHub-hosted Windows ONLY. Default: prove standalone upgrade denial.
# The distinct positive same-family cycle is opt-in and remains unqualified.
param(
 [Parameter(Mandatory)][string]$OldInstaller,
 [Parameter(Mandatory)][string]$CandidateInstaller,
 [switch]$ExpectGuardedDenial,
 [switch]$QualifyHostedOneShotHandoff
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
if($QualifyHostedOneShotHandoff -and -not $ExpectGuardedDenial){
 throw 'RC012_NSIS_HOSTED_POSITIVE_REQUIRES_NEGATIVE_BASELINE'
}
if($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_OS -ne 'Windows' -or
 $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:CI -ne 'true' -or
 [string]::IsNullOrWhiteSpace($env:GITHUB_WORKSPACE) -or
 [string]::IsNullOrWhiteSpace($env:RUNNER_TEMP)){
 throw 'RC012_NSIS_SAME_FAMILY_HOSTED_ONLY'
}
if((git -C $env:GITHUB_WORKSPACE rev-parse HEAD).Trim() -cne $env:GITHUB_SHA){
 throw 'RC012_NSIS_EXACT_SOURCE_CHANGED'
}
$contract=Get-Content -LiteralPath (Join-Path $env:GITHUB_WORKSPACE 'installer/universal-install-contract.json') -Raw | ConvertFrom-Json
$baseline=$contract.nativeTransactionalEngine.migrationBaseline
$oldVersion=[string]$baseline.version
$oldAsset=$baseline.assets.windows
if($baseline.qaOnly -ne $true -or $oldVersion -notmatch '^0\.12\.0-dev\.[1-9][0-9]*$' -or
   $oldAsset.file -cne "Remote-Commander-Unified-$oldVersion-Windows-x64.exe" -or
   $oldAsset.sha256 -cnotmatch '^[a-f0-9]{64}$' -or $oldAsset.bytes -le 0){
 throw 'RC012_MIGRATION_BASELINE_CONTRACT_INVALID'
}
$newVersion=(node -p 'require(process.argv[1]).version' (Join-Path $env:GITHUB_WORKSPACE 'package.json')).Trim()
$expectedVersion=(node -p 'require(process.argv[1]).sourceVersion' (Join-Path $env:GITHUB_WORKSPACE 'docs/release-train-0.12.json')).Trim()
if($newVersion -cne $expectedVersion -or $newVersion -notmatch '^0\.12\.0-dev\.[1-9][0-9]*$'){throw 'RC012_NSIS_EXPECTED_CANDIDATE_CHANGED'}
if([bigint]($newVersion.Split('.')[-1]) -le [bigint]($oldVersion.Split('.')[-1])){throw 'RC012_NSIS_EXPECTED_CANDIDATE_CHANGED'}
$old=Get-Item -LiteralPath $OldInstaller -ErrorAction Stop
$new=Get-Item -LiteralPath $CandidateInstaller -ErrorAction Stop
if($old.FullName -ceq $new.FullName -or
 $old.Name -cne "Remote-Commander-Unified-$oldVersion-Windows-x64.exe" -or
 $new.Name -cne "Remote-Commander-Unified-$newVersion-Windows-x64.exe" -or
 $old.Length -ne $oldAsset.bytes -or $new.Length -lt 80000000){
 throw 'RC012_NSIS_NATIVE_ASSET_SET_INVALID'
}
$oldHash=(Get-FileHash $old.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
$newHash=(Get-FileHash $new.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
if($oldHash -cne $oldAsset.sha256 -or
 $newHash -eq $oldHash){throw 'RC012_NSIS_SOURCE_BYTES_UNVERIFIED'}
$install=Join-Path $env:LOCALAPPDATA 'Programs\remote-commander-unified'
$exe=Join-Path $install 'Remote Commander.exe'
$uninstallExe=Join-Path $install 'Uninstall Remote Commander.exe'
$registry='HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
$owner=Join-Path $env:LOCALAPPDATA 'ChatGPTRemoteCommander'
$tunnels=Join-Path $env:APPDATA 'tunnel-client'
$marker=Join-Path $owner 'RC012_CI_PRESERVE.txt'
$tunnelMarker=Join-Path $tunnels 'RC012_CI_SYNTHETIC_NO_SECRET.txt'
$baseline='RC012-CI-SYNTHETIC-OWNER-PRESERVE-NO-SECRETS'
function Read-Registrations {
 return @(Get-ItemProperty $registry -ErrorAction SilentlyContinue |
  Where-Object {$_.PSObject.Properties['DisplayName'] -and $_.DisplayName -like 'Remote Commander 0.12.0*'})
}
if(@(Read-Registrations).Count -ne 0 -or (Test-Path $install) -or
 (Test-Path $owner) -or (Test-Path $tunnels) -or
 @(Get-Process tunnel-client -ErrorAction SilentlyContinue).Count -ne 0){
 throw 'RC012_NSIS_DISPOSABLE_HOST_NOT_EMPTY'
}
New-Item -ItemType Directory -Path $owner,$tunnels -ErrorAction Stop | Out-Null
[IO.File]::WriteAllText($marker,$baseline,[Text.UTF8Encoding]::new($false))
[IO.File]::WriteAllText($tunnelMarker,$baseline,[Text.UTF8Encoding]::new($false))
$markerSha=(Get-FileHash $marker -Algorithm SHA256).Hash
function Assert-OwnerState {
 foreach($f in @($marker,$tunnelMarker)){
  if(!(Test-Path -LiteralPath $f -PathType Leaf) -or
   (Get-FileHash $f -Algorithm SHA256).Hash -ne $markerSha){
   throw 'RC012_NSIS_OWNER_SYNTHETIC_STATE_CHANGED'
  }
 }
 if(@(Get-Process tunnel-client -ErrorAction SilentlyContinue).Count -ne 0){
  throw 'RC012_NSIS_TUNNEL_PROCESS_UNEXPECTED'
 }
}
function Assert-Version([string]$version) {
 $installed=@(Read-Registrations)
 if($installed.Count -ne 1 -or $installed[0].DisplayVersion -cne $version -or
  !(Test-Path $exe -PathType Leaf) -or
  !(Test-Path $uninstallExe -PathType Leaf) -or
  !(Test-Path (Join-Path $install 'resources\core') -PathType Container)){
  throw "RC012_NSIS_INSTALLED_IDENTITY_OR_NATIVE_CORE_FAILED_$version"
 }
 Assert-OwnerState
}
function Invoke-Installer([string]$file,[string]$version) {
 $proc=Start-Process -FilePath $file -ArgumentList '/S' -PassThru -NoNewWindow
 try {
  if(!$proc.WaitForExit(180000)){
   Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
   throw "RC012_NSIS_INSTALLER_TIMEOUT_$version"
  }
  if($proc.ExitCode -ne 0){throw "RC012_NSIS_INSTALLER_FAILED_$version"}
 } finally {$proc.Dispose()}
 Assert-Version $version
}
# No production identity, no user sign-in, no tunnel or Full Access grant.
# The hosted runner is disposable; real host process/installer never touched.
Invoke-Installer $old.FullName $oldVersion
$oldExeSha=(Get-FileHash $exe -Algorithm SHA256).Hash
Write-Output 'RC012_NSIS_INSTALLED_OLD_NATIVE_VERSION_PASS'
if($ExpectGuardedDenial){
 # Standalone NSIS must be denied before mutating ANY native package bytes,
 # protected owner markers, registration or uninstaller. This is explicitly
 # NOT a successful, owner-approved package upgrade or a rollback test.
 function ExactInstallInventory {
  $entries=@(Get-ChildItem -LiteralPath $install -Force -Recurse -File -ErrorAction Stop | Sort-Object FullName)
  if($entries.Count -eq 0){throw 'RC012_NSIS_EMPTY_OLD_INSTALL_INVENTORY'}
  $tokens=[Collections.Generic.List[string]]::new()
  foreach($item in $entries){
   if(([int]$item.Attributes -band [int][IO.FileAttributes]::ReparsePoint) -ne 0){
    throw 'RC012_NSIS_INSTALL_INVENTORY_ALIAS'
   }
   $rel=$item.FullName.Substring($install.Length).ToLowerInvariant()
   $tokens.Add($rel+'|'+$item.Length+'|'+(Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash)
  }
  return [string]::Join("`n",$tokens)
 }
 $before=ExactInstallInventory
 $proc=Start-Process -FilePath $new.FullName -ArgumentList '/S' -PassThru -NoNewWindow -ErrorAction Stop
 try{
  if(-not $proc.WaitForExit(180000)){
   Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
   throw 'RC012_NSIS_STANDALONE_DENIAL_TIMEOUT'
  }
  $denied=($proc.ExitCode -ne 0)
 }finally{$proc.Dispose()}
 if(-not $denied){throw 'RC012_NSIS_STANDALONE_UPGRADE_WRONGLY_ADMITTED'}
 Assert-Version $oldVersion
 if((ExactInstallInventory) -cne $before -or
    (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash -cne $oldExeSha){
  throw 'RC012_NSIS_STANDALONE_DENIAL_OLD_PACKAGE_CHANGED'
 }
 Write-Output 'RC012_NSIS_STANDALONE_UPGRADE_BLOCKED_OWNER_AND_BYTES_PRESERVED_PASS'
 if(-not $QualifyHostedOneShotHandoff){
  Write-Output 'RC012_NSIS_POSITIVE_UPGRADE_ROLLBACK_NOT_QUALIFIED'
  return
 }
}
if($QualifyHostedOneShotHandoff){
 $receipt=@(& node test/rc012-hosted-nsis-handoff-runner.mjs $new.FullName $newHash 2>&1)
 $nodeStatus=$LASTEXITCODE
 if($nodeStatus -ne 0 -or
    @($receipt|Where-Object {$_ -ceq 'RC012_HOSTED_SYNTHETIC_OWNER_NSIS_HANDOFF_PASS_NO_PROMOTE'}).Count -ne 1){
  throw 'RC012_NSIS_HOSTED_ONE_SHOT_HANDOFF_NOT_VERIFIED'
 }
 Assert-Version $newVersion
 Write-Output 'RC012_HOSTED_ONE_SHOT_BROKER_INSTALLED_CANDIDATE_PASS'
}else{
 Invoke-Installer $new.FullName $newVersion
}
Write-Output 'RC012_NSIS_REAL_SAME_FAMILY_UPGRADE_OWNER_PRESERVE_PASS'
Invoke-Installer $old.FullName $oldVersion
if((Get-FileHash $exe -Algorithm SHA256).Hash -ne $oldExeSha){
 throw 'RC012_NSIS_OLD_BINARY_NOT_RESTORED'
}
Write-Output 'RC012_NSIS_REAL_SAME_FAMILY_DOWNGRADE_AND_OWNER_PRESERVE_PASS'
Write-Output ('RC012_NSIS_QA_DIGESTS old='+$oldHash+' new='+$newHash)
Write-Output 'RC012_NSIS_NATIVE_CYCLE_QA_PASS_NO_PROMOTE'
if($QualifyHostedOneShotHandoff){Write-Output 'RC012_NSIS_HOSTED_SYNTHETIC_APPROVAL_ONLY_NOT_OWNER_ACCEPTANCE'}
