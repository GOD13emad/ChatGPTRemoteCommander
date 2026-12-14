#requires -Version 5.1
# Embedded by the NSIS customInit guard. This client grants nothing itself.
# Without the short-lived, owner-approved Native transaction pipe, it denies.
$ErrorActionPreference='Stop'
$pipe=$null
try{
 $name=[string]$env:RC012_NATIVE_NSIS_PIPE
 $nonce=[string]$env:RC012_NATIVE_NSIS_NONCE
 if($name -cnotmatch '^rc012-native-nsis-[a-f0-9]{48}$' -or
    $nonce -cnotmatch '^[a-f0-9]{64}$'){exit 50}
 $pipe=[IO.Pipes.NamedPipeClientStream]::new('.',$name,[IO.Pipes.PipeDirection]::InOut)
 $pipe.Connect(12000)
 $writer=[IO.StreamWriter]::new($pipe,[Text.UTF8Encoding]::new($false))
 $writer.AutoFlush=$true
 $writer.WriteLine('RC012_NATIVE_NSIS_REQUEST_V1 '+$nonce)
 $reader=[IO.StreamReader]::new($pipe,[Text.Encoding]::UTF8)
 if($reader.ReadLine() -cne ('RC012_NATIVE_NSIS_ADMIT_V1 '+$nonce)){exit 51}
 [Console]::Out.Write('RC012_NSIS_HANDOFF_PASS')
 exit 0
}catch{exit 52}
finally{if($null -ne $pipe){$pipe.Dispose()}}
