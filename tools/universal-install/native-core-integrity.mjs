// Shared read-only Core source integrity: installed package identity,
// publisher trust, G01 and native owner consent are separate security gates.
import fs from 'node:fs';
import {readPinnedFileSync} from '../../src/pinned-file-read-sync.mjs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {hashBoundNativeCandidate} from './signed-native-provenance.mjs';

const SHA40 = /^[0-9a-f]{40}$/;
const SHA64 = /^[0-9a-f]{64}$/;
const PRIVATE = /coucou|personalization-project-skills|mmz-scientific-skills|private-extensions|research-domain-agents|(^|\/)extensions(\/|$)/i;
const check = (condition, reason) => { if (!condition) throw Error(reason); };

function trustedRegularFile(file, maxSize) {
  const stat = fs.lstatSync(file,{bigint:true});
  check(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1n &&
    stat.size > 0n && stat.size <= BigInt(maxSize), 'NATIVE_CORE_UNTRUSTED_FILE');
  return readPinnedFileSync(file,maxSize,stat,'NATIVE_CORE_UNTRUSTED_FILE');
}

function safeRelative(file) {
  return typeof file === 'string' && file.length > 0 && file.length <= 260 &&
    !file.includes('\\') && !file.startsWith('/') &&
    file.split('/').every(bit => bit !== '' && bit !== '.' && bit !== '..' &&
      /^[A-Za-z0-9._+@-]+$/.test(bit)) && !PRIVATE.test(file);
}

function verifyCompiledCoreFromBytes({ coreRoot, expectedManifestBytes, expectedCommit, allowMutableRuntimeState=false }) {
  check(typeof coreRoot === 'string' && path.isAbsolute(coreRoot) &&
    Buffer.isBuffer(expectedManifestBytes) &&
    SHA40.test(expectedCommit), 'NATIVE_CORE_BAD_ARGUMENTS');
  const root = path.resolve(coreRoot);
  const rootStat = fs.lstatSync(root);
  check(rootStat.isDirectory() && !rootStat.isSymbolicLink(), 'NATIVE_CORE_BAD_ROOT');

  const expectedBytes = expectedManifestBytes;
  const actualBytes = trustedRegularFile(path.join(root, 'source-manifest.json'), 1024 * 1024);
  check(actualBytes.equals(expectedBytes), 'NATIVE_CORE_SOURCE_MANIFEST_CHANGED');
  const manifest = JSON.parse(actualBytes.toString('utf8'));
  check(manifest?.schema === 2 && manifest.head === expectedCommit &&
    SHA40.test(manifest.tree) && Number.isSafeInteger(manifest.count) &&
    manifest.count > 0 && manifest.count <= 10000 &&
    manifest.files && typeof manifest.files === 'object' &&
    !Array.isArray(manifest.files), 'NATIVE_CORE_BAD_MANIFEST');
  const expected = new Map(Object.entries(manifest.files));
  check(expected.size === manifest.count, 'NATIVE_CORE_BAD_COUNT');
  const caseFolded = new Set();
  for (const [name, sha] of expected) {
    check(safeRelative(name) && SHA64.test(sha), 'NATIVE_CORE_UNSAFE_MANIFEST_PATH');
    const key = name.toLowerCase();
    check(!caseFolded.has(key), 'NATIVE_CORE_CASE_COLLISION');
    caseFolded.add(key);
  }
  for (const required of ['package.json','config.json','src/server-v0.3.mjs']) {
    check(expected.has(required), 'NATIVE_CORE_REQUIRED_SOURCE_MISSING');
  }

  let checked = 0, totalBytes=0, mutableExcluded=0;
  const seen = new Set();
  function inspect(directory, prefix = '') {
    const entries = fs.readdirSync(directory, { withFileTypes: true });
    for (const entry of entries) {
      const relative = prefix + entry.name;
      check(safeRelative(relative), 'NATIVE_CORE_UNSAFE_EXTRACTED_PATH');
      const full = path.join(directory, entry.name);
      const stat = fs.lstatSync(full,{bigint:true});
      check(!stat.isSymbolicLink(), 'NATIVE_CORE_SYMLINK_REFUSED');
      if (entry.isDirectory()) {
        check(stat.isDirectory(), 'NATIVE_CORE_UNEXPECTED_DIRECTORY');
        inspect(full, relative + '/');
      } else {
        check(entry.isFile() && stat.isFile() && stat.nlink === 1n,
          'NATIVE_CORE_UNEXPECTED_FILE_TYPE');
        if (relative === 'source-manifest.json' && prefix === '') continue;
        // One exact mutable owner Runtime state file is outside the source manifest.
        // Never hash it as signed code or trust its unverified contents.
        if (allowMutableRuntimeState && relative === 'var/mcp-runtime.json'
          && !expected.has(relative)) {
          check(stat.isFile() && stat.nlink===1n && stat.size>=0n
            && stat.size<=16384n,'NATIVE_CORE_MUTABLE_RUNTIME_INVALID');
          mutableExcluded++;continue;
        }
        check(expected.has(relative), 'NATIVE_CORE_UNLISTED_FILE');
        check(!seen.has(relative), 'NATIVE_CORE_DUPLICATE_FILE');
        // Bound memory use for an untrusted installed tree before allocating a buffer.
        check(stat.size<=64n*1024n*1024n && totalBytes+Number(stat.size)<=256*1024*1024,
          'NATIVE_CORE_FILE_SIZE_INVALID');
        totalBytes+=Number(stat.size);
        const hash = createHash('sha256').update(readPinnedFileSync(full,Number(stat.size),stat,'NATIVE_CORE_UNTRUSTED_FILE')).digest('hex');
        check(hash === expected.get(relative), 'NATIVE_CORE_SHA256_MISMATCH');
        seen.add(relative);
        checked++;
      }
    }
  }
  inspect(root);
  check(checked === manifest.count, 'NATIVE_CORE_MISSING_FILE');
  return Object.freeze({ status: 'COMPILED_NATIVE_CORE_HASH_PASS',
    commit: manifest.head, tree: manifest.tree, files: checked,
    ...(allowMutableRuntimeState?{mutableRuntimeExcludedFiles:mutableExcluded}:{}),
    publisherSignatureVerified: false, liveInstallationVerified: false });
}


export function verifyCompiledCore({coreRoot,sourceManifest,expectedCommit}) {
  check(typeof sourceManifest==='string' && path.isAbsolute(sourceManifest),
    'NATIVE_CORE_BAD_ARGUMENTS');
  const bytes=trustedRegularFile(sourceManifest,1024*1024);
  return verifyCompiledCoreFromBytes({
    coreRoot,expectedManifestBytes:bytes,expectedCommit
  });
}

const samePath=(left,right)=>process.platform==='win32'
  ?left.toLowerCase()===right.toLowerCase():left===right;

function canonicalLocalPath(file) {
  check(typeof file==='string'&&path.isAbsolute(file)
    &&file===path.resolve(file)&&file.length<=4096&&!file.includes('\0'),
  'NATIVE_CORE_PIN_PATH_INVALID');
  const resolved=path.resolve(file),parsed=path.parse(resolved);
  const parts=resolved.slice(parsed.root.length).split(path.sep).filter(Boolean);
  check(parts.length>0&&parts.length<=64,'NATIVE_CORE_PIN_PATH_INVALID');
  let current=parsed.root;
  for(const part of parts){
    const st=fs.lstatSync(current);
    check(st.isDirectory()&&!st.isSymbolicLink(),
      'NATIVE_CORE_PIN_PARENT_UNTRUSTED');
    current=path.join(current,part);
  }
  check(samePath(fs.realpathSync.native(resolved),resolved),
    'NATIVE_CORE_PIN_PATH_ALIAS');
  return resolved;
}

/**
 * Verify local Core bytes against a separately stored manifest whose digest
 * is independently pinned by the owner/release authority. Does not verify
 * that the OS registered this installation or that the referenced manifest
 * was signed, nor does it grant route/ChatGPT/Worker/owner authorization.
 *
 * The source manifest is read ONCE from a descriptor; its exact pinned
 * bytes (not a second pathname read) are the reference for the full scan.
 */
export function verifyInstalledCoreAgainstPinnedManifest({
  coreRoot,sourceManifest,expectedManifestSha256,expectedCommit
}={}) {
  check(typeof expectedManifestSha256==='string'
    &&SHA64.test(expectedManifestSha256)
    &&typeof expectedCommit==='string'&&SHA40.test(expectedCommit),
  'NATIVE_CORE_INDEPENDENT_PIN_REQUIRED');
  const installed=canonicalLocalPath(coreRoot);
  const independent=canonicalLocalPath(sourceManifest);
  const relative=path.relative(installed,independent);
  check(relative!==''&&(relative==='..'||relative.startsWith('..'+path.sep)
    ||path.isAbsolute(relative)), 'NATIVE_CORE_INDEPENDENT_SOURCE_REQUIRED');
  const bytes=trustedRegularFile(independent,1024*1024);
  const digest=createHash('sha256').update(bytes).digest('hex');
  check(digest===expectedManifestSha256,
    'NATIVE_CORE_MANIFEST_OWNER_PIN_MISMATCH');
  const matched=verifyCompiledCoreFromBytes({
    coreRoot:installed,expectedManifestBytes:bytes,expectedCommit,allowMutableRuntimeState:true
  });
  check(samePath(fs.realpathSync.native(independent),independent)
    &&samePath(fs.realpathSync.native(installed),installed),
  'NATIVE_CORE_PIN_PATH_CHANGED');
  return Object.freeze({
    schema:'rc012-installed-core-local-pinned-manifest-v1',
    sourceCommit:matched.commit,sourceTree:matched.tree,
    filesVerified:matched.files,manifestSha256:digest,
    mutableRuntimeExcludedFiles:matched.mutableRuntimeExcludedFiles,
    mutableRuntimeBytesUnverified:matched.mutableRuntimeExcludedFiles>0,
    installedCoreFileBytesVerified:true,
    trustedInstalledPackageIdentityVerified:false,
    publisherSignatureVerified:false,
    currentChatConnectorVerified:false,
    ownerConsentGranted:false,routeChanged:false
  });
}


// Narrow, read-only witness for a prospective same-family Windows upgrade.
// The inventory digest must be obtained from independent release authority,
// not from the downloaded installer or installed tree itself. This is NOT
// OS registration, Authenticode, an atomic snapshot, or installation consent.
export function verifyWindowsRollbackPayloadAgainstPinnedInventory({
  installRoot,inventoryPath,sourceManifest,rollbackArtifactPath,
  expectedInventorySha256,expectedRollbackSha256,expectedRollbackCommit,
  expectedRollbackVersion
}={}){
  const versionPattern=/^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-dev\.[1-9][0-9]*)?$/;
  check(typeof expectedInventorySha256==='string'&&SHA64.test(expectedInventorySha256)
    &&typeof expectedRollbackSha256==='string'&&SHA64.test(expectedRollbackSha256)
    &&typeof expectedRollbackCommit==='string'&&SHA40.test(expectedRollbackCommit)
    &&typeof expectedRollbackVersion==='string'&&versionPattern.test(expectedRollbackVersion),
    'RC012_ROLLBACK_PAYLOAD_INDEPENDENT_PINS_REQUIRED');
  const root=canonicalLocalPath(installRoot);
  const inventory=canonicalLocalPath(inventoryPath);
  const manifest=canonicalLocalPath(sourceManifest);
  const rollback=canonicalLocalPath(rollbackArtifactPath);
  const external=file=>{
    const rel=path.relative(root,file);
    return rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel);
  };
  const key=file=>process.platform==='win32'?file.toLowerCase():file;
  check([inventory,manifest,rollback].every(external)
    &&new Set([inventory,manifest,rollback].map(key)).size===3,
    'RC012_ROLLBACK_PAYLOAD_INDEPENDENT_FILES_REQUIRED');
  const inventoryBytes=trustedRegularFile(inventory,4096);
  check(createHash('sha256').update(inventoryBytes).digest('hex')===expectedInventorySha256,
    'RC012_ROLLBACK_PAYLOAD_INVENTORY_PIN_MISMATCH');
  const value=JSON.parse(inventoryBytes.toString('utf8'));
  const keys=['schema','version','sourceCommit','rollbackSha256','coreManifestSha256','guiExeSha256','guiAsarSha256'];
  check(value&&Object.getPrototypeOf(value)===Object.prototype
    &&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k))
    &&value.schema==='rc012-windows-rollback-payload-inventory-v1'
    &&value.version===expectedRollbackVersion&&value.sourceCommit===expectedRollbackCommit
    &&value.rollbackSha256===expectedRollbackSha256
    &&[value.coreManifestSha256,value.guiExeSha256,value.guiAsarSha256].every(v=>typeof v==='string'&&SHA64.test(v)),
    'RC012_ROLLBACK_PAYLOAD_INVENTORY_INVALID');
  check(path.basename(rollback)===`Remote-Commander-Unified-${expectedRollbackVersion}-Windows-x64.exe`,
    'RC012_ROLLBACK_PAYLOAD_ARTIFACT_NAME_INVALID');
  const artifact=hashBoundNativeCandidate(rollback);
  check(artifact.sha256===expectedRollbackSha256,'RC012_ROLLBACK_PAYLOAD_ARTIFACT_MISMATCH');
  const core=canonicalLocalPath(path.join(root,'resources','core'));
  const manifestBytes=trustedRegularFile(manifest,1024*1024);
  check(createHash('sha256').update(manifestBytes).digest('hex')===value.coreManifestSha256,
    'RC012_ROLLBACK_PAYLOAD_CORE_MANIFEST_MISMATCH');
  const matched=verifyCompiledCoreFromBytes({
    coreRoot:core,expectedManifestBytes:manifestBytes,expectedCommit:expectedRollbackCommit,
    allowMutableRuntimeState:true
  });
  const declared=JSON.parse(manifestBytes.toString('utf8'));
  const packageBytes=trustedRegularFile(canonicalLocalPath(path.join(core,'package.json')),1024*1024);
  check(createHash('sha256').update(packageBytes).digest('hex')===declared.files['package.json']
    &&JSON.parse(packageBytes.toString('utf8')).version===expectedRollbackVersion,
    'RC012_ROLLBACK_PAYLOAD_VERSION_MISMATCH');
  for(const [file,sha] of [
    [path.join(root,'Remote Commander.exe'),value.guiExeSha256],
    [path.join(root,'resources','app.asar'),value.guiAsarSha256]
  ]){
    const resolved=canonicalLocalPath(file);
    check(hashBoundNativeCandidate(resolved).sha256===sha,
      'RC012_ROLLBACK_PAYLOAD_GUI_MISMATCH');
  }
  // Recheck canonical paths; individual file reads were descriptor-bound.
  // This is intentionally not a claim of a whole-tree atomic snapshot.
  for(const file of [root,inventory,manifest,rollback,core])
    check(samePath(canonicalLocalPath(file),file),'RC012_ROLLBACK_PAYLOAD_PATH_CHANGED');
  return Object.freeze({
    schema:'rc012-windows-rollback-payload-witness-v1',
    version:expectedRollbackVersion,sourceCommit:matched.commit,sourceTree:matched.tree,
    rollbackArtifactSha256:artifact.sha256,inventorySha256:expectedInventorySha256,
    coreFilesVerified:matched.files,guiFilesVerified:2,
    mutableRuntimeExcludedFiles:matched.mutableRuntimeExcludedFiles,
    rollbackArtifactBytesVerified:true,selectedInstalledPayloadBytesVerified:true,
    fullInstalledPackageIdentityVerified:false,atomicSnapshotVerified:false,
    publisherSignatureVerified:false,ownerConsentGranted:false,
    upgradeAuthorized:false,nativeEffectsPerformed:false
  });
}
