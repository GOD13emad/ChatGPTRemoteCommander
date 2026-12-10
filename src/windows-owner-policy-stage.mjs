// Windows owner-policy atomic stage: one native handle with exact user SID.
// Parent-root identity is checked before invoking this helper. No promotion.
import { execFileSync } from 'node:child_process';
const POWERSHELL="C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";
const RECEIPT='RC_OWNER_POLICY_STAGE_CREATED_PRIVATE';
const SCRIPT="\n$ErrorActionPreference='Stop'\n$user=[Security.Principal.WindowsIdentity]::GetCurrent().User\n$allowed=@($user.Value,'S-1-5-18','S-1-5-32-544')\n$full=[Security.AccessControl.FileSystemRights]::FullControl\n$p=[string]$env:RC_OWNER_POLICY_STAGE_PATH\n$size=[Int64]::Parse($env:RC_OWNER_POLICY_STAGE_BYTES,[Globalization.CultureInfo]::InvariantCulture)\nif($size -lt 2 -or $size -gt 8388608 -or $p.Length -gt 4096 -or\n  $p -notmatch '^[A-Za-z]:[\\\\/]') {throw 'STAGE_PATH_INVALID'}\n$actual=[IO.Path]::GetFullPath($p)\nif(-not $actual.Equals($p,[StringComparison]::OrdinalIgnoreCase) -or\n  [IO.Path]::GetFileName($p) -notmatch\n  '^\\.owner-policy-effective-[A-Za-z0-9][A-Za-z0-9._-]{0,63}\\.json\\.tmp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'){\n  throw 'STAGE_PATH_INVALID'\n}\n$parent=[IO.Path]::GetDirectoryName($p)\n$item=Get-Item -LiteralPath $parent -Force -ErrorAction Stop\nif(-not $item.PSIsContainer -or\n  ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){\n  throw 'STAGE_PARENT_UNSAFE'\n}\n$security=New-Object Security.AccessControl.FileSecurity\n$security.SetOwner($user)\n$security.SetAccessRuleProtection($true,$false)\nforeach($sid in $allowed){\n  $ace=[Security.AccessControl.FileSystemAccessRule]::new(\n    ([Security.Principal.SecurityIdentifier]::new($sid)),$full,\n    [Security.AccessControl.InheritanceFlags]::None,\n    [Security.AccessControl.PropagationFlags]::None,\n    [Security.AccessControl.AccessControlType]::Allow)\n  $security.AddAccessRule($ace)\n}\n# FileMode.CreateNew is native CREATE_NEW / O_EXCL.\n# Never first create with the token's default owner and later fix by path.\n$stream=[IO.FileStream]::new($p,[IO.FileMode]::CreateNew,$full,\n  [IO.FileShare]::None,4096,[IO.FileOptions]::WriteThrough,$security)\ntry{\n  $stdin=[Console]::OpenStandardInput()\n  $buffer=New-Object byte[] 16384\n  $written=[Int64]0\n  while($written -lt $size){\n    $remaining=[int][Math]::Min($buffer.Length,$size-$written)\n    $read=$stdin.Read($buffer,0,$remaining)\n    if($read -le 0){throw 'STAGE_INPUT_SHORT'}\n    $stream.Write($buffer,0,$read)\n    $written+=$read\n  }\n  if($stdin.ReadByte() -ne -1){throw 'STAGE_INPUT_OVERSIZE'}\n  $stream.Flush($true)\n}finally{$stream.Dispose()}\n$info=[IO.FileInfo]::new($p)\nif(-not $info.Exists -or $info.Length -ne $size -or\n  ($info.Attributes -band [IO.FileAttributes]::ReparsePoint)){\n  throw 'STAGE_OUTPUT_INVALID'\n}\n$acl=$info.GetAccessControl([Security.AccessControl.AccessControlSections]'Owner,Access')\nif($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $user.Value -or\n  -not $acl.AreAccessRulesProtected){throw 'STAGE_OWNER_UNPROVEN'}\n$hasOwner=$false\nforeach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){\n  if($rule.AccessControlType -ne 'Allow' -or\n    $allowed -notcontains $rule.IdentityReference.Value){throw 'STAGE_DACL_UNPROVEN'}\n  if($rule.IdentityReference.Value -eq $user.Value -and\n    ($rule.FileSystemRights -band $full) -eq $full){$hasOwner=$true}\n}\nif(-not $hasOwner){throw 'STAGE_DACL_UNPROVEN'}\n[Console]::Out.Write('RC_OWNER_POLICY_STAGE_CREATED_PRIVATE')\n";
export function writeWindowsOwnerPolicyStage(file,bytes){
  if(process.platform!=='win32'||typeof file!=='string'||!Buffer.isBuffer(bytes)
    ||bytes.length<2||bytes.length>8388608)
    throw Error('PRIMARY_POLICY_OUTPUT_UNTRUSTED');
  try{
    const out=execFileSync(POWERSHELL,['-NoLogo','-NoProfile',
      '-NonInteractive','-Command',SCRIPT],{
      input:bytes,encoding:'utf8',windowsHide:true,timeout:45000,
      maxBuffer:4096,env:{...process.env,
        RC_OWNER_POLICY_STAGE_PATH:file,
        RC_OWNER_POLICY_STAGE_BYTES:String(bytes.length)}
    });
    if(out!==RECEIPT)throw Error('NATIVE_RECEIPT_INVALID');
  }catch{
    // Do not surface stderr, SIDs, paths or control-plane bytes.
    // Unknown stage outcome is retained for owner-only recovery.
    throw Object.assign(new Error('PRIMARY_POLICY_OUTPUT_UNTRUSTED'),
      {code:'PRIMARY_POLICY_OUTPUT_UNTRUSTED'});
  }
}
