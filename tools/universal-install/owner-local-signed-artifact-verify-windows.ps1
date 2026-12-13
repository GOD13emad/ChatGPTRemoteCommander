param(
  [Parameter(Mandatory=$true)][string]$CandidatePath,
  [Parameter(Mandatory=$true)][string]$ExpectedSignedSha256,
  [Parameter(Mandatory=$true)][string]$ExpectedSignerThumbprint
)
$ErrorActionPreference='Stop'
# Native signature witness only. An authentic signature is not a release or install approval.
if(-not $IsWindows){throw 'RC012_LOCAL_SIGNED_ARTIFACT_WINDOWS_ONLY'}
if(-not [IO.Path]::IsPathFullyQualified($CandidatePath) -or
   -not $CandidatePath.EndsWith('.exe',[StringComparison]::OrdinalIgnoreCase) -or
   $ExpectedSignedSha256 -cnotmatch '^[0-9a-fA-F]{64}$' -or
   $ExpectedSignerThumbprint -cnotmatch '^[0-9a-fA-F]{40}$'){
  throw 'RC012_LOCAL_SIGNED_ARTIFACT_INPUT_INVALID'
}
$file=Get-Item -LiteralPath $CandidatePath -ErrorAction Stop
if($file.PSIsContainer -or $file.Length -le 0 -or $file.Length -gt 536870912 -or
   ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){
  throw 'RC012_LOCAL_SIGNED_ARTIFACT_PATH_UNTRUSTED'
}
# No linked ancestors, including the staging path. Never authorize a path substitution.
$parent=$file.Directory
while($null -ne $parent){
  if(($parent.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){
    throw 'RC012_LOCAL_SIGNED_ARTIFACT_PATH_UNTRUSTED'
  }
  $parent=$parent.Parent
}
$expectedSha=$ExpectedSignedSha256.ToLowerInvariant()
$expectedThumb=$ExpectedSignerThumbprint.ToUpperInvariant()
$before=(Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
if($before -cne $expectedSha){throw 'RC012_LOCAL_SIGNED_ARTIFACT_DIGEST_MISMATCH'}
$sig=Get-AuthenticodeSignature -LiteralPath $file.FullName -ErrorAction Stop
if($sig.Status -ne [System.Management.Automation.SignatureStatus]::Valid -or
   -not $sig.SignerCertificate){
  throw 'RC012_LOCAL_SIGNED_ARTIFACT_AUTHENTICODE_UNTRUSTED'
}
$cert=$sig.SignerCertificate
if($cert.Thumbprint.ToUpperInvariant() -cne $expectedThumb -or
   $cert.Subject -notmatch '(^|,\s*)CN=TandemVector Labs(,|$)' -or
   $cert.Subject -notmatch '(^|,\s*)O=TandemVector Labs(,|$)' -or
   $cert.NotBefore -gt (Get-Date) -or $cert.NotAfter -le (Get-Date) -or
   -not (@($cert.EnhancedKeyUsageList | ForEach-Object {$_.ObjectId}) -contains '1.3.6.1.5.5.7.3.3')){
  throw 'RC012_LOCAL_SIGNED_ARTIFACT_SIGNER_MISMATCH'
}
if(-not(Test-Path -LiteralPath ('Cert:\CurrentUser\Root\'+$expectedThumb)) -or
   -not(Test-Path -LiteralPath ('Cert:\CurrentUser\TrustedPublisher\'+$expectedThumb))){
  throw 'RC012_LOCAL_SIGNED_ARTIFACT_OWNER_TRUST_MISSING'
}
$after=(Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
if($after -cne $expectedSha -or $before -cne $after){
  throw 'RC012_LOCAL_SIGNED_ARTIFACT_RACE_DETECTED'
}
[pscustomobject]@{
  Schema='rc012-owner-local-authenticode-witness-v1'
  NativeSignatureVerified=$true
  SignedArtifactSha256=$after
  SignerThumbprint=$expectedThumb
  Publisher='TandemVector Labs'
  UpstreamSigstoreVerifiedByThisHelper=$false
  OwnerConsentGrantedByThisHelper=$false
  RollbackQualifiedByThisHelper=$false
  AutoInstallAuthorized=$false
  DidSign=$false
  DidImportTrust=$false
  DidInstall=$false
}|ConvertTo-Json -Compress -Depth 3
