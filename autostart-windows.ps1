param(
  [ValidateRange(2,300)][int]$IntervalSeconds = 5,
  [switch]$SelfTest,
  [string]$SelfTestProfile = '',
  [switch]$CredentialSelfTest,
  [string]$SelfTestOutput = '',
  [string]$OwnerUserProfile = '',
  [ValidateSet('CurrentUser','LocalMachine')][string]$CredentialScope = 'CurrentUser',
  [string]$NpmPath = '',
  [string]$NodePath = '',
  [switch]$BootCore
)
$ErrorActionPreference = 'Stop'
# Never inherit an isolated MCP config into the global supervisor. Primary startup
# uses the app's normal config selection; isolated instances set their config explicitly.
Remove-Item Env:REMOTE_COMMANDER_CONFIG -ErrorAction SilentlyContinue

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $Root 'windows-supervisor-runtime.ps1')
$runtime = Initialize-WindowsSupervisorRuntime $Root $OwnerUserProfile ([bool]$BootCore)
$OwnerUserProfile = $runtime.OwnerUserProfile
$VarDir = Join-Path $Root 'var'
$CredDir = $runtime.CredDir
$ProfileDir = $runtime.ProfileDir
$InstanceRoot = $runtime.InstanceRoot
New-Item -ItemType Directory -Force -Path $VarDir,$CredDir,$InstanceRoot | Out-Null

function Write-SupervisorLog([string]$Message) {
  $line = "$(Get-Date -Format o) $Message"
  Add-Content -LiteralPath (Join-Path $VarDir 'autostart.log') -Value $line -Encoding utf8
}

$created = $false
$mutex = $null
if (-not $SelfTest) {
  $mutex = [Threading.Mutex]::new($false, 'Local\ChatGPTRemoteCommanderSupervisor', [ref]$created)
  if (-not $created) { exit 0 }
}
function Get-McpHealth([int]$Port) {
  try { return Invoke-RestMethod "http://127.0.0.1:$Port/health" -TimeoutSec 2 }
  catch { return $null }
}
function Test-McpHealth([int]$Port,[string]$ExpectedConfigSha='',[string]$ExpectedProfile='') {
  $h = Get-McpHealth $Port
  if (-not $h -or -not $h.ok -or $h.name -ne 'chatgpt-remote-commander') { return $false }
  if ($ExpectedConfigSha -and [string]$h.configSha256 -ne $ExpectedConfigSha) { return $false }
  if ($ExpectedProfile -and [string]$h.instance.profile -ne $ExpectedProfile) { return $false }
  return $true
}
function Test-PrimaryOwnerCoreReady([int]$ProtectedPort) {
  if ($ProtectedPort -lt 49152 -or $ProtectedPort -gt 65535) { return $false }
  try {
    $core = Join-Path $OwnerUserProfile 'AppData\Local\Programs\remote-commander-unified\resources\core'
    if ($ProtectedPort -eq 53202) {
      $mode = 'canary'
      $configPath = Join-Path $OwnerUserProfile 'AppData\Roaming\ChatGPTRemoteCommander\unified-profiles\default\config.json'
      $expectedCorePort = 53201
    } elseif ($ProtectedPort -eq 53198) {
      $mode = 'production'
      $configPath = Join-Path $OwnerUserProfile 'AppData\Roaming\ChatGPTRemoteCommander\private-pair\default\production-config.json'
      $expectedCorePort = 53199
    } else { return $false }
    $manifestPath = Join-Path $core 'source-manifest.json'
    $packagePath = Join-Path $core 'package.json'
    foreach ($filePath in @($configPath,$manifestPath,$packagePath)) {
      $file = Get-Item -LiteralPath $filePath -Force -ErrorAction Stop
      if ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { return $false }
    }
    $config = Get-Content -LiteralPath $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $package = Get-Content -LiteralPath $packagePath -Raw -Encoding UTF8 | ConvertFrom-Json
    $corePort = [int]$config.port
    if ($config.host -cne '127.0.0.1' -or $corePort -ne $expectedCorePort -or
        $config.instance.profile -cne 'default' -or $manifest.schema -ne 2 -or
        $manifest.head -cnotmatch '^[a-f0-9]{40}$' -or $null -eq $manifest.files -or
        [string]$package.version -notmatch '^\d+\.\d+\.\d+(?:-dev\.\d+)?$') { return $false }
    if ($mode -eq 'canary') {
      $native = $config.nativeOwnerService
      if ($config.requireTrustedIngress -ne $true -or $config.instance.isolated -ne $true -or
          $native.schema -cne 'rc012-windows-owner-canary-v1' -or
          $native.tunnelProfile -cne 'chatgpt-remote-commander' -or
          $native.sourceHead -cne $manifest.head -or
          [int]$native.httpsPort -ne $ProtectedPort -or
          $config.autoUpdate.enabled -ne $false -or $config.powerMode.enabled -ne $false) { return $false }
    } else {
      if ($config.deviceName -ine [System.Net.Dns]::GetHostName() -or
          $config.capabilityProfile.tier -notin @('FULL_POWER','FULL_ACCESS') -or
          $config.capabilityProfile.explicitlyAuthorized -ne $true -or
          $config.powerMode.enabled -ne $true -or $config.powerMode.allowShell -ne $true -or
          $config.powerMode.fullFilesystem -ne $true -or
          $config.durableWorkflows.enabled -ne $true) { return $false }
    }
    $configSha = (Get-FileHash -LiteralPath $configPath -Algorithm SHA256).Hash.ToLowerInvariant()
    return (Test-McpHealth $corePort $configSha 'default')
  } catch { return $false }
}


$script:PrimaryHealthFailures = 0

function Find-TunnelExe {
  $stableAppRoot = Join-Path (Join-Path $OwnerUserProfile 'AppData\Local') 'ChatGPTRemoteCommander\app'
  $stateFile = Join-Path $stableAppRoot 'var\tunnel-client.json'
  if (-not (Test-Path -LiteralPath $stateFile -PathType Leaf)) {
    throw 'Pinned tunnel-client state missing; run install.ps1.'
  }

  $state = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
  $exe = [IO.Path]::GetFullPath([string]$state.path)
  if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) {
    throw 'Pinned tunnel-client executable missing.'
  }

  $actual = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($actual -ne ([string]$state.sha256).ToLowerInvariant()) {
    throw 'Pinned tunnel-client SHA256 mismatch.'
  }

  return $exe
}
function Get-InstanceRecord([string]$Profile) {
  if (-not (Test-RcProfileName $Profile)) { throw "invalid instance profile $Profile" }
  $dir = Join-Path $InstanceRoot $Profile
  $recordFile = Join-Path $dir 'instance.json'
  if (-not (Test-Path -LiteralPath $recordFile -PathType Leaf)) { return $null }
  $record = Get-Content -LiteralPath $recordFile -Raw | ConvertFrom-Json
  if ([int]$record.schema -ne 1 -or $record.enabled -ne $true -or $record.isolated -ne $true -or [string]$record.profile -ne $Profile) { throw "invalid instance record $Profile" }
  $port = [int]$record.mcpPort
  if ($port -lt 1024 -or $port -gt 65535 -or $port -eq 47831) { throw "invalid instance port $Profile" }
  $expectedConfig = [IO.Path]::GetFullPath((Join-Path $dir 'config.json'))
  $actualConfig = [IO.Path]::GetFullPath([string]$record.configPath)
  if ($actualConfig -ne $expectedConfig -or -not (Test-Path -LiteralPath $actualConfig -PathType Leaf)) { throw "invalid instance config path $Profile" }
  $sha = (Get-FileHash -LiteralPath $actualConfig -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($sha -ne [string]$record.configSha256) { throw "instance config hash mismatch $Profile" }
  $cfg = Get-Content -LiteralPath $actualConfig -Raw | ConvertFrom-Json
  if ([int]$cfg.port -ne $port -or [string]$cfg.instance.profile -ne $Profile -or $cfg.instance.isolated -ne $true) { throw "instance config identity mismatch $Profile" }
  return [pscustomobject]@{ Profile=$Profile; Port=$port; ConfigPath=$actualConfig; ConfigSha256=$sha; StateDir=$dir }
}
function Stop-OwnedMcpInstance($Instance, [int]$ListenerPid) {
  $markerFile = Join-Path $Instance.StateDir 'mcp-runtime.json'
  if (-not (Test-Path -LiteralPath $markerFile -PathType Leaf)) {
    throw "instance port $($Instance.Port) occupied without runtime marker; refusing to stop it"
  }
  $marker = Get-Content -LiteralPath $markerFile -Raw | ConvertFrom-Json
  $project = [IO.Path]::GetFullPath([string]$marker.projectDir)
  $expectedRoot = [IO.Path]::GetFullPath($Root)
  if ([int]$marker.pid -ne $ListenerPid -or [int]$marker.port -ne $Instance.Port -or
      [string]$marker.instance.profile -ne $Instance.Profile -or $project -ne $expectedRoot) {
    throw "instance listener ownership mismatch profile=$($Instance.Profile); refusing to stop it"
  }
  Stop-Process -Id $ListenerPid -Force -ErrorAction Stop
  foreach ($i in 1..20) {
    Start-Sleep -Milliseconds 250
    if (-not (Get-NetTCPConnection -State Listen -LocalPort $Instance.Port -ErrorAction SilentlyContinue)) { return }
  }
  throw "owned instance did not release port $($Instance.Port)"
}
function Start-McpInstance($Instance) {
  if (Test-McpHealth $Instance.Port $Instance.ConfigSha256 $Instance.Profile) { return }
  $listener = Get-NetTCPConnection -State Listen -LocalPort $Instance.Port -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($listener) {
    Stop-OwnedMcpInstance $Instance ([int]$listener.OwningProcess)
    Write-SupervisorLog "MCP_INSTANCE_RECYCLE profile=$($Instance.Profile) oldPid=$($listener.OwningProcess) port=$($Instance.Port)"
  }
  $node = if ($NodePath) { [IO.Path]::GetFullPath($NodePath) } else { (Get-Command node.exe -ErrorAction Stop).Source }
  if (-not (Test-Path -LiteralPath $node -PathType Leaf)) { throw 'node executable missing for supervisor.' }
  $server = Join-Path $Root 'src\server-v0.3.mjs'
  $psi = [Diagnostics.ProcessStartInfo]::new()
  $psi.FileName = $node
  $psi.WorkingDirectory = $Root
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  [void]$psi.ArgumentList.Add($server)
  $psi.Environment['REMOTE_COMMANDER_CONFIG'] = $Instance.ConfigPath
  $process = [Diagnostics.Process]::Start($psi)
  foreach ($i in 1..40) {
    Start-Sleep -Milliseconds 500
    if (Test-McpHealth $Instance.Port $Instance.ConfigSha256 $Instance.Profile) {
      Write-SupervisorLog "MCP_INSTANCE_READY profile=$($Instance.Profile) pid=$($process.Id) port=$($Instance.Port)"
      return
    }
    if ($process.HasExited) { break }
  }
  if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue }
  throw "instance MCP readiness failed profile=$($Instance.Profile)"
}
function Get-ManagedProfiles {
  if (-not (Test-Path -LiteralPath $ProfileDir)) { return @() }
  $items = @()
  foreach ($file in Get-ChildItem -LiteralPath $ProfileDir -Filter '*.yaml' -File -ErrorAction SilentlyContinue) {
    $profile = [IO.Path]::GetFileNameWithoutExtension($file.Name)
    if (-not (Test-RcProfileName $profile)) { Write-SupervisorLog "PROFILE_SKIPPED_INVALID name=$profile"; continue }
    $mcpPort = Get-RcProfileMcpPort $file.FullName
    if ($mcpPort -le 0) { continue }
    $instance=Get-RcQualifiedProfileInstance $OwnerUserProfile $profile $mcpPort $file.FullName
    $items += [pscustomobject]@{
      Profile=$profile
      File=$file.FullName
      Credential=(Get-RcCredentialPath $CredDir $profile $CredentialScope)
      HealthPort=(Get-RcProfileHealthPort $file.FullName)
      McpPort=$mcpPort
      Instance=$instance
    }
  }
  return $items
}
function Test-TunnelReady([int]$Port) {
  if ($Port -le 0) {
    return $false
  }
  try {
    $response = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/readyz" -UseBasicParsing -TimeoutSec 2
    return ($response.StatusCode -eq 200 -and ($response.Content.Trim() -eq 'ready' -or $response.Content.Trim().StartsWith('ready (mcp startup probe timed out:') -or $response.Content.Trim().StartsWith('ready (mcp initialize requires auth:')))
  } catch {
    return $false
  }
}
function Test-OwnerTunnelLive([int]$Port,$TunnelProcess) {
  if ($Port -le 0 -or $null -eq $TunnelProcess -or [int]$TunnelProcess.ProcessId -le 0) { return $false }
  try {
    $links=@(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop)
    if ($links.Count -ne 1 -or $links[0].LocalAddress -cne '127.0.0.1' -or
        [int]$links[0].OwningProcess -ne [int]$TunnelProcess.ProcessId) { return $false }
    $response=Invoke-WebRequest -Uri "http://127.0.0.1:$Port/healthz" -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
    return ($response.StatusCode -eq 200)
  } catch { return $false }
}
$script:TunnelControlPlaneNextCheck = @{}; $script:TunnelControlPlaneLastState = @{}; $script:PrimaryTunnelTransientSince = @{}; $script:PrimaryTunnelTransientAttempted = @{}; $script:PrimaryTunnelTransientGeneration = @{}
function Observe-TunnelControlPlane([string]$Profile,[int]$Port,$Process=$null) {
  if($Port -le 0){[void]$script:PrimaryTunnelTransientSince.Remove($Profile);[void]$script:PrimaryTunnelTransientGeneration.Remove($Profile);return}
  Update-RcPrimaryTunnelProcessGeneration $script:PrimaryTunnelTransientGeneration $script:PrimaryTunnelTransientSince $Profile $Process
  $now=[DateTimeOffset]::UtcNow; $next=$script:TunnelControlPlaneNextCheck[$Profile]
  if($next -and $now -lt [DateTimeOffset]$next){return}
  $script:TunnelControlPlaneNextCheck[$Profile]=$now.AddSeconds(30)
  try{$r=Invoke-RestMethod "http://127.0.0.1:$Port/health/control-plane" -TimeoutSec 2 -ErrorAction Stop}catch{[void]$script:PrimaryTunnelTransientSince.Remove($Profile);return}
  if($Profile -cne 'chatgpt-remote-commander' -or $script:PrimaryTunnelTransientGeneration.ContainsKey($Profile)){Record-RcPrimaryTunnelTransientObservation $script:PrimaryTunnelTransientSince $Profile $r $now}
  $previous=[string]$script:TunnelControlPlaneLastState[$Profile]
  if([string]$r.status -eq 'degraded') { $category=[string]$r.details.failure_category; if($category -notin @('http_error','network_error','timeout','auth_error','transport_error')){$category='other'}
    $http=[int]$r.details.http_status; if($http -lt 100 -or $http -gt 599){$http=0}
    $key="degraded/$category/$http"; if($previous -ne $key){Write-SupervisorLog "TUNNEL_CONTROL_PLANE_DEGRADED profile=$Profile category=$category http=$http"}
    $script:TunnelControlPlaneLastState[$Profile]=$key
  } elseif([string]$r.status -eq 'ok') { if($previous.StartsWith('degraded/')){Write-SupervisorLog "TUNNEL_CONTROL_PLANE_RECOVERED profile=$Profile"}
    $script:TunnelControlPlaneLastState[$Profile]='ok'
  }
}
function Get-TunnelProcess([string]$Profile, [string]$Exe) {
  $expected = [IO.Path]::GetFullPath($Exe)
  $escaped = [regex]::Escape($Profile)
  $profileRegex = '--profile(?:=|\s+)["'']?' + $escaped + '["'']?(?:\s|$)'

  return Get-CimInstance Win32_Process -Filter "Name='tunnel-client.exe'" -ErrorAction SilentlyContinue |
    Where-Object {
      $_.ExecutablePath -and
      [IO.Path]::GetFullPath([string]$_.ExecutablePath) -eq $expected -and
      $_.CommandLine -match $profileRegex
    } |
    Select-Object -First 1
}
function Start-TunnelProfile($Item) {
  if (-not (Test-Path -LiteralPath $Item.Credential -PathType Leaf)) {
    throw "credential not enrolled for profile $($Item.Profile)"
  }
  if ($Item.HealthPort -le 0) {
    throw "profile $($Item.Profile) has no valid loopback health port"
  }

  $exe = Find-TunnelExe
  $existing = Get-TunnelProcess $Item.Profile $exe
  if ($existing) {
    if (Test-TunnelReady $Item.HealthPort) {
      return
    }
    if (Test-OwnerTunnelLive $Item.HealthPort $existing) { return }
    throw "profile $($Item.Profile) process exists but readiness failed"
  }

  # Gate on the installed Core, not the protected HTTPS listener itself:
  # that listener is created by this Tunnel and checking it here would deadlock.
  if ($Item.Profile -ceq 'chatgpt-remote-commander') {
    if (-not (Test-PrimaryOwnerCoreReady -ProtectedPort ([int]$Item.McpPort))) {
      Write-SupervisorLog "TUNNEL_WAITING_FOR_OWNER_CORE profile=$($Item.Profile) port=$($Item.McpPort)"
      return
    }
  }
  $plain = Read-RcCredentialPlainText $Item.Credential $CredentialScope

  try {
    if ([string]::IsNullOrWhiteSpace($plain)) {
      throw 'decrypted credential is empty'
    }

    $log = Join-Path $VarDir ("tunnel-{0}.log" -f $Item.Profile)
    $rotationStatus = Join-Path $VarDir ("tunnel-{0}.log.rotation.json" -f $Item.Profile)
    $runner = Join-Path $Root 'tools\tunnel-log-runner.mjs'
    $node = if ($NodePath) { [IO.Path]::GetFullPath($NodePath) } else { (Get-Command node.exe -ErrorAction Stop).Source }
    $process = Start-RcTunnelWithRotatingLog $node $runner $exe $Root $Item.Profile $ProfileDir $log $rotationStatus $plain

    $ready = $false
    $localLive = $false
    foreach ($i in 1..40) {
      Start-Sleep -Milliseconds 500
      $ownedTunnel=Get-TunnelProcess $Item.Profile $exe
      if ($ownedTunnel -and (Test-OwnerTunnelLive $Item.HealthPort $ownedTunnel)) {
        $localLive = $true
        if (Test-TunnelReady $Item.HealthPort) { $ready = $true }
        break
      }
      if ($process.HasExited) { break }
    }

    # A valid local health listener may predate completion of the provider
    # long poll; /readyz 503 alone must not terminate an owned process.
    if (-not $ready -and -not $localLive) {
      $ownedTunnel = Get-TunnelProcess $Item.Profile $exe
      if ($ownedTunnel) {
        Stop-Process -Id ([int]$ownedTunnel.ProcessId) -Force -ErrorAction SilentlyContinue
      }
      if (-not $process.HasExited) {
        Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
      }
      throw "tunnel readiness failed for profile $($Item.Profile)"
    }

    if ($ready) {
      Write-SupervisorLog "TUNNEL_READY profile=$($Item.Profile) pid=$($process.Id) port=$($Item.HealthPort) logRotation=8MiB/3"
    } else {
      Write-SupervisorLog "TUNNEL_CONTROL_PLANE_PENDING profile=$($Item.Profile) port=$($Item.HealthPort) ownedLocalHealth=200"
    }
  } finally {
    $plain = $null
  }
}
. (Join-Path $Root 'supervisor-routing.ps1')

if ($SelfTest) {
  $result=$null
  try {
    $profiles = @(Get-ManagedProfiles | ForEach-Object {
      $credentialReady = if ($CredentialSelfTest) { Test-RcCredential $_.Credential $CredentialScope } else { Test-Path -LiteralPath $_.Credential -PathType Leaf }
      [pscustomobject]@{ profile=$_.Profile; mcpPort=$_.McpPort; healthPort=$_.HealthPort; isolated=[bool]$_.Instance; credentialReady=$credentialReady }
    })
    $instance = $null
    if ($SelfTestProfile) {
      if (-not (Test-RcProfileName $SelfTestProfile)) { throw 'Invalid SelfTestProfile.' }
      $instance = Get-InstanceRecord $SelfTestProfile
    }
    $routes=@(); foreach($p in @('default')+@($profiles.profile)){try{$r=Get-RouteState $p;if($r){$routes+=[pscustomobject]@{profile=$p;generation=$r.State.generation;active=$r.Active}}}catch{}}
    $result=[pscustomobject]@{ok=(@($profiles | Where-Object { -not $_.credentialReady }).Count -eq 0);bootCore=[bool]$BootCore;credentialScope=$CredentialScope;ownerUserProfile=$OwnerUserProfile;profiles=$profiles;instance=$instance;routes=$routes;autoUpdateScript=(Test-Path (Join-Path $Root 'auto-update-windows.ps1'));error=$null}
  } catch {
    $result=[pscustomobject]@{ok=$false;bootCore=[bool]$BootCore;credentialScope=$CredentialScope;ownerUserProfile=$OwnerUserProfile;profiles=@();instance=$null;routes=@();autoUpdateScript=(Test-Path (Join-Path $Root 'auto-update-windows.ps1'));error=$_.Exception.Message}
  }
  $json=$result | ConvertTo-Json -Depth 8 -Compress
  if ($SelfTestOutput) {
    $outPath=[IO.Path]::GetFullPath($SelfTestOutput)
    $outDir=Split-Path -Parent $outPath
    New-Item -ItemType Directory -Force -Path $outDir | Out-Null
    [IO.File]::WriteAllText($outPath,$json+[Environment]::NewLine,[Text.UTF8Encoding]::new($false))
  }
  Write-Output $json
  if (-not $result.ok) { exit 3 }
  exit 0
}
$missingLogged = @{}
$ownerUnknownLogged = @{}
try {
  Write-SupervisorLog "SUPERVISOR_STARTED pid=$PID root=$Root"
  while ($true) {
    try {
      $primaryReady=$true
      if (-not (Ensure-RoutedProfile 'default' 47831)) { $primaryReady=[bool](Start-PrimaryMcp) }
      $exe = Find-TunnelExe
      foreach ($item in Get-ManagedProfiles) {
        try {
          if ($item.Instance) {
            if (-not (Ensure-RoutedProfile $item.Profile $item.McpPort)) { Start-McpInstance $item.Instance }
          } elseif (-not $primaryReady) {
            Write-RoutingNotice ("profile-mcp|"+$item.Profile) "PROFILE_MCP_UNAVAILABLE profile=$($item.Profile) port=47831"
            continue
          } else {
            Clear-RoutingNotice ("profile-mcp|"+$item.Profile)
          }

          if (-not (Test-Path -LiteralPath $item.Credential -PathType Leaf)) {
            if (-not $missingLogged.ContainsKey($item.Profile)) {
              Write-SupervisorLog "CREDENTIAL_MISSING profile=$($item.Profile)"
              $missingLogged[$item.Profile] = $true
            }
            continue
          }
          [void]$missingLogged.Remove($item.Profile)
          $process = Get-TunnelProcess $item.Profile $exe
          $ready = Test-TunnelReady $item.HealthPort
          Observe-TunnelControlPlane $item.Profile $item.HealthPort $process
          if (-not $process -and $ready) {
            if (-not $ownerUnknownLogged.ContainsKey($item.Profile)) {
              Write-SupervisorLog "TUNNEL_OWNER_UNVERIFIED profile=$($item.Profile) port=$($item.HealthPort); skipping competing launch"
              $ownerUnknownLogged[$item.Profile] = $true
            }
            continue
          }
          [void]$ownerUnknownLogged.Remove($item.Profile)
          if (-not $process -or -not $ready) { Start-TunnelProfile $item }
          if (Invoke-RcPrimaryTunnelTransientRecovery $item $process $ready $exe $Root $NodePath $CredentialScope $script:PrimaryTunnelTransientSince $script:PrimaryTunnelTransientAttempted) { continue }
        } catch {
          Write-SupervisorLog "PROFILE_ITERATION_ERROR profile=$($item.Profile) $($_.Exception.Message)"
          continue
        }
      }
      Start-AutoUpdateIfDue
    } catch {
      Write-SupervisorLog "SUPERVISOR_ITERATION_ERROR $($_.Exception.Message)"
    }

    Start-Sleep -Seconds $IntervalSeconds
  }
} finally {
  Write-SupervisorLog 'SUPERVISOR_STOPPED'
  if ($created -and $mutex) {
    try { $mutex.ReleaseMutex() } catch {}
  }
  if ($mutex) { $mutex.Dispose() }
}
