// Source-only, deterministic migration plan for a separately enrolled
// operations Production Pilot. This is NOT Task control, permission, provenance,
// installation or a cutover. A caller must own the journaled native effects.
import {createHash} from 'node:crypto';

const HEAD=/^[a-f0-9]{40}$/;
const SHA=/^[a-f0-9]{64}$/;
const VERSION=/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-dev\.[1-9]\d*)?$/;
const deny=code=>{throw Object.assign(Error(code),{code});};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

function once(source,previous,replacement,code){
  if(!previous||source.split(previous).length!==2)
    deny(code);
  return source.replace(previous,replacement);
}

const OLD_PROCESS_LAUNCH=[
  '$child=Start-Process -FilePath $exe -ArgumentList (\'"\'+$entry+\'"\') -WorkingDirectory $core -WindowStyle Hidden -PassThru -Wait -RedirectStandardError (Join-Path $private \'rc012-dev123-j01-local-diagnostic.stderr\') -RedirectStandardOutput (Join-Path $private \'rc012-dev123-j01-local-diagnostic.stdout\') -ErrorAction Stop',
  'if($null -eq $child -or $null -eq $child.ExitCode){',
  "  Deny 'RC012_PRODUCTION_PILOT_CHILD_EXIT_UNKNOWN'",
  '}',
  'exit ([int]$child.ExitCode)'
].join('\n');
const NEW_PROCESS_LAUNCH=[
  '# The Task owns the Job handle in its own process; Task exit closes it.',
  '# Preserve owner-private stdout/stderr and retain no fixed process timeout.',
  '$argsJson=ConvertTo-Json -InputObject @($entry) -Compress',
  '& $jobRunner -Program $exe -WorkingDirectory $core -ArgumentsJson $argsJson -RunId \'rc012_owner_production_pilot_v012\' -PersistentOwnerTask -ChildStdoutFile (Join-Path $private \'rc012-dev123-j01-local-diagnostic.stdout\') -ChildStderrFile (Join-Path $private \'rc012-dev123-j01-local-diagnostic.stderr\')',
  '$code=$LASTEXITCODE',
  "if($null -eq $code){Deny 'RC012_PRODUCTION_PILOT_CHILD_EXIT_UNKNOWN'}",
  'exit ([int]$code)'
].join('\n');
const JOB_ENTRY="$jobRunner=Join-Path $core 'tools\\run-owned-process-tree-windows.ps1'";
const JOB_CHECK="  @('tools/run-owned-process-tree-windows.ps1',$jobRunner)";

// A native owner can have pinned more than the historical route variants.
// This parser recognizes only literal SHA-256 arrays; migration never changes
// their bytes. Native admission separately verifies the existing launcher.
export function matchesOwnerTunnelPinDeclaration(line){
  if(typeof line!=='string')return false;
  const m=/^\$allowedPrimaryYamlSHA256=@\(('([a-f0-9]{64})'(?:,'[a-f0-9]{64}'){2,7})\)$/.exec(line);
  if(!m)return false;
  const pins=m[1].split(',').map(value=>value.slice(1,-1));
  const historical=['53aa7697ad5e701ca9f070469060a1871e963dbdbd11adbe5240d7e1614f26f5','707a3ddcb898f40aeadd57f6585247a51673f6cd1b7d906183ab4cbaedc00188','363f988de92c2d2f32c8e656c306f9f5eb426453cf0658e0c3b538bb1ea53ba8'];
  return historical.every((hash,index)=>pins[index]===hash)
    &&new Set(pins).size===pins.length;
}
function migrateWorkerLauncher(raw,oldVersion,oldHead,newVersion,newHead,
  oldExeSha,newExeSha){
  const currentExe="$wantExe='"+oldExeSha+"'";
  const currentHead="$wantHead='"+oldHead+"'";
  const currentVersion="$pkg.version -cne '"+oldVersion+"'";
  const pkgCheck="  @('src/rc012-owner-native-production-bootstrap-windows.mjs',$bootstrap)";
  const expectedPrelude="$bootstrap=Join-Path $core 'src\\rc012-owner-native-production-bootstrap-windows.mjs'";
  const countJob=(raw.match(/\$jobRunner=Join-Path \$core /g)||[]).length;
  const wasJobManaged=countJob===1
    &&raw.includes(JOB_ENTRY)&&raw.includes(JOB_CHECK)
    &&raw.includes(NEW_PROCESS_LAUNCH);
  // Guard exact executable statements, not substrings that a comment or
  // string literal could satisfy without exercising the owner's checks.
  const actualLines=new Set(raw.split('\n'));
  const pinnedDefinitions=(raw.match(/\$allowedPrimaryYamlSHA256=/g)||[]).length;
  const requiredLines=[
    "$env:RC012_OWNER_BOOTSTRAP_SCOPE='OWNER_PINNED_OPERATIONS_V1'",
    "$self=Join-Path $private 'owner-production-launch.ps1'",
    '$env:REMOTE_COMMANDER_CONFIG=$configFile',
    '$env:REMOTE_COMMANDER_PRIVATE_BOOTSTRAP_MODULE=$bootstrap',
    'if($InspectOnly){'
  ];
  if(countJob>1||(countJob===1&&!wasJobManaged)
    ||requiredLines.some(line=>!actualLines.has(line))
    ||!raw.includes('RC012_PRODUCTION_PILOT_OWNER_PRECHECK_PASS')
    ||!((pinnedDefinitions===0&&actualLines.has("$wantOld='53aa7697ad5e701ca9f070469060a1871e963dbdbd11adbe5240d7e1614f26f5'"))
      ||(pinnedDefinitions===1&&[...actualLines].some(matchesOwnerTunnelPinDeclaration)
        &&actualLines.has('  (Pinned $old) -cnotin $allowedPrimaryYamlSHA256){'))))
    deny('RC012_PILOT_LAUNCHER_SOURCE_UNTRUSTED');
  let out=raw;
  if(!wasJobManaged){
    // Work only on a known historical template; preserve all other private
    // owner and legacy Tunnel checks, plus the existing Task identity.
    out=once(out,expectedPrelude,
      expectedPrelude+'\n'+JOB_ENTRY,'RC012_PILOT_LAUNCHER_SCOPE_CHANGED');
    out=once(out,pkgCheck,pkgCheck+',\n'+JOB_CHECK,
      'RC012_PILOT_LAUNCHER_MANIFEST_BINDING_DRIFT');
    out=once(out,OLD_PROCESS_LAUNCH,NEW_PROCESS_LAUNCH,
      'RC012_PILOT_LAUNCHER_PROCESS_MODEL_CHANGED');
  }
  out=once(out,currentExe,"$wantExe='"+newExeSha+"'",
    'RC012_PILOT_LAUNCHER_EXE_PIN_DRIFT');
  out=once(out,currentHead,"$wantHead='"+newHead+"'",
    'RC012_PILOT_LAUNCHER_SOURCE_PIN_DRIFT');
  out=once(out,currentVersion,"$pkg.version -cne '"+newVersion+"'",
    'RC012_PILOT_LAUNCHER_VERSION_DRIFT');
  if(!out.includes(JOB_CHECK)||!out.includes(NEW_PROCESS_LAUNCH)
    ||out.includes('Start-Process -FilePath $exe')
    ||out.includes(currentHead)||out.includes(currentExe)||out===raw)
    deny('RC012_PILOT_LAUNCHER_MIGRATION_INVALID');
  return {updatedBytes:Buffer.from(out,'utf8'),wasJobManaged};
}

/** CAS-only plan. Never reads or writes a user's Task/script or touches
 * a native process. The caller independently authenticates installed and
 * proposed packages, owner session, and the exact source/head+EXE values. */
export function planWindowsProductionPilotLauncherMigration({
  originalBytes,fromVersion,toVersion,fromHead,toHead,
  fromExecutableSha256,toExecutableSha256
}={}){
  if(!Buffer.isBuffer(originalBytes)||originalBytes.length<1200
    ||originalBytes.length>65536||!VERSION.test(fromVersion??'')
    ||!VERSION.test(toVersion??'')||fromVersion===toVersion
    ||!HEAD.test(fromHead??'')||!HEAD.test(toHead??'')||fromHead===toHead
    ||!SHA.test(fromExecutableSha256??'')
    ||!SHA.test(toExecutableSha256??'')
    ||fromExecutableSha256===toExecutableSha256)
    deny('RC012_PILOT_LAUNCHER_MIGRATION_INPUT_INVALID');
  let raw;
  try{raw=new TextDecoder('utf-8',{fatal:true}).decode(originalBytes);}
  catch{deny('RC012_PILOT_LAUNCHER_ENCODING_INVALID');}
  if(raw.includes('\0')||raw.includes('\r')
    ||raw.split('\n').some(line=>line.length>2048))
    deny('RC012_PILOT_LAUNCHER_ENCODING_INVALID');
  const updated=migrateWorkerLauncher(raw,fromVersion,fromHead,
    toVersion,toHead,fromExecutableSha256,toExecutableSha256);
  return Object.freeze({
    schema:'rc012-windows-production-pilot-launcher-plan-v1',
    fromVersion,toVersion,fromHead,toHead,
    originalSha256:hash(originalBytes),
    updatedSha256:hash(updated.updatedBytes),
    updatedBytes:updated.updatedBytes,
    preservesExistingTask:true,
    requiresTaskStopAndNativeRollback:true,
    workerGrantIssued:false,mainChatCutover:false,
    wasJobManaged:updated.wasJobManaged
  });
}
