param(
  [string]$InstallerPath = '',
  [string]$ExpectedUnsignedSha256 = ''
)
$ErrorActionPreference='Stop'
# Read-only inventory. No certificate enrollment, signing, install, or trust mutation.
if(-not $IsWindows){throw 'RC012_OWNER_LOCAL_SIGNING_WINDOWS_ONLY'}
$brand='TandemVector Labs'
$subject='TandemVector Labs'
$signer=@(Get-ChildItem Cert:\CurrentUser\My -ErrorAction Stop | Where-Object {
  $_.Subject -match '(^|,\s*)CN=TandemVector Labs(,|$)' -and
  $_.Subject -match '(^|,\s*)O=TandemVector Labs(,|$)' -and $_.HasPrivateKey -and
  $_.NotBefore -le (Get-Date) -and $_.NotAfter -gt (Get-Date) -and
  @($_.EnhancedKeyUsageList | ForEach-Object {$_.ObjectId}) -contains '1.3.6.1.5.5.7.3.3'
})
$exact=($signer.Count -eq 1)
$thumb=if($exact){$signer[0].Thumbprint.ToUpperInvariant()}else{''}
$inUserRoot=if($exact){Test-Path -LiteralPath ('Cert:\CurrentUser\Root\'+$thumb)}else{$false}
$inUserPublisher=if($exact){Test-Path -LiteralPath ('Cert:\CurrentUser\TrustedPublisher\'+$thumb)}else{$false}
$signtool=Get-Command signtool.exe -ErrorAction SilentlyContinue
if(-not $signtool){
  $sdk='C:\Program Files (x86)\Windows Kits\10\bin\10.0.26100.0\x64\signtool.exe'
  if(Test-Path -LiteralPath $sdk -PathType Leaf){$signtool=$sdk}
}
$artifactStatus='NOT_SELECTED'
$artifactSha=''
if($InstallerPath){
  if($ExpectedUnsignedSha256 -notmatch '^[A-Fa-f0-9]{64}$' -or
    -not [IO.Path]::IsPathFullyQualified($InstallerPath) -or
    -not $InstallerPath.EndsWith('.exe',[StringComparison]::OrdinalIgnoreCase)){
    throw 'RC012_OWNER_SIGNING_ARTIFACT_INPUT_UNTRUSTED'
  }
  $file=Get-Item -LiteralPath $InstallerPath -ErrorAction Stop
  if($file.PSIsContainer -or
    ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or
    $file.Length -le 0 -or $file.Length -gt 536870912){
    throw 'RC012_OWNER_SIGNING_ARTIFACT_UNTRUSTED'
  }
  $artifactSha=(Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
  if($artifactSha -cne $ExpectedUnsignedSha256.ToLowerInvariant()){
    throw 'RC012_OWNER_SIGNING_ARTIFACT_SHA_MISMATCH'
  }
  $artifactStatus=[string](Get-AuthenticodeSignature -LiteralPath $file.FullName -ErrorAction Stop).Status
}elseif($ExpectedUnsignedSha256){
  throw 'RC012_OWNER_SIGNING_SHA_WITHOUT_ARTIFACT'
}
$status=if(-not $exact){'CERTIFICATE_UNAVAILABLE_OR_AMBIGUOUS'}elseif(-not $inUserRoot -or
  -not $inUserPublisher){'PENDING_NATIVE_OWNER_APPROVAL'}elseif(-not $signtool){
  'SIGNING_TOOL_UNAVAILABLE'}else{'OWNER_TRUST_ENROLLED_PENDING_RELEASE_QUALIFICATION'}
[pscustomobject]@{
  Schema='rc012-owner-local-signing-readiness-v1'
  Brand=$brand
  Authors=@('Aliakbar Emadoddin','Mohammad Mohammadzadeh')
  Status=$status
  CodeSigningCertificatePresent=$exact
  SignerThumbprintPrefix=if($exact){$thumb.Substring(0,12)}else{''}
  CurrentUserRootTrusted=$inUserRoot
  CurrentUserTrustedPublisher=$inUserPublisher
  SigningToolAvailable=[bool]$signtool
  InstallerStatus=$artifactStatus
  InstallerSha256=$artifactSha
  ReadyForOwnerSigning=$false  # Requires separate release/owner approval; this is an inventory only.
  OwnerApprovalNeeded=$true
  SmartScreenNotGuaranteed=$true
  DidModifyTrust=$false
  DidSignInstaller=$false
  DidInstall=$false
}|ConvertTo-Json -Compress -Depth 3
