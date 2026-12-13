# RC: unsigned distribution, owner-local signing, and future automatic updates

**Authority:** TandemVector Labs is the project's public brand, not an assertion that the brand is a registered legal entity or a publicly trusted Windows Authenticode publisher. Original author: **Aliakbar Emadoddin (@GOD13emad)**. Co-author: **Mohammad Mohammadzadeh (@mohammadmohammadzadeh19960-code)**. Retain both in package metadata and release notes.

## Two independent artifact identities

1. **Public distribution:** An unsigned Windows NSIS installer is eligible only after GitHub source-commit and immutable release asset identity, independent Sigstore/GitHub Actions attestation, the release train's Stable approval, mandatory security checks, and rollback qualification. Windows can still show **Unknown publisher**, SmartScreen, or Smart App Control blocks. The branding in the version-info fields is display metadata, **not** a certificate or trust signal.
2. **Owner-local edition:** On each intended Windows owner device, a *separate owner-authorized action* may sign the exactly verified unsigned artifact using an owner-held code-signing key with the certificate subject `CN=TandemVector Labs`. Signing changes file bytes and SHA-256; preserve both the unsigned upstream digest and the signed local digest, the exact Git SHA/release version, source-attestation witness and the signer certificate thumbprint. Never overwrite the immutable public release asset. The locally signed copy is not a replacement for independent upstream integrity verification.

## Initial owner enrollment

Enrollment is **not yet done**. The owner must consciously approve the one-time per-user signer trust decision using the native Windows interface and account context. A self-signed certificate in `CurrentUser\My` alone is **untrusted**; enrollment into the appropriate per-user trust stores is a separate high-impact choice and must never be silently automated or broadened to `LocalMachine`. Keep the signing private key private and owner-scoped; do not export or upload it to GitHub, Notion, CI or other machines.

Run the **read-only** readiness check:

```powershell
pwsh -NoProfile -File .\tools\universal-install\owner-local-signing-readiness-windows.ps1
```

Readiness is not authorization to sign, install, or add trust. The current local QA output is `PENDING_NATIVE_OWNER_APPROVAL`: a single eligible user-local signer and SignTool are present; `CurrentUser\Root` and `CurrentUser\TrustedPublisher` do not yet contain this signer.

After owner enrollment and **separate signing** of an immutable, originally source-verified copy, use the **read-only native Authenticode witness** on the resulting changed bytes:

```powershell
pwsh -NoProfile -File .\tools\universal-install\owner-local-signed-artifact-verify-windows.ps1 \
  -CandidatePath 'C:\owner-private-stage\verified-signed-copy.exe' \
  -ExpectedSignedSha256 '<64-character SHA-256 of signed copy>' \
  -ExpectedSignerThumbprint '<40-character owner-pinned certificate thumbprint>'
```

The witness rejects wrong bytes, symlinks/reparse ancestors, unsigned/untrusted/mismatched/expired certificates, missing per-user Root and TrustedPublisher enrollment, and changed bytes during signature observation. It explicitly returns `AutoInstallAuthorized:false`, `UpstreamSigstoreVerifiedByThisHelper:false` and `RollbackQualifiedByThisHelper:false`; its inputs alone do not establish those separate prerequisites. Never run this verification as permission to sign, to enroll trust, to install or to bypass SmartScreen.


## Requirements for low-friction owner-scoped updates

- Only after the initial owner and deployment admission gates are genuinely closed, retain an **explicit host-and-account-scoped standing approval** for user-level Stable updates of the exact installed product. This is **not** a blanket device-control or trust grant.
- Each update still requires: newer authorized Stable version, exact source and release attestation, original unsigned asset hash, owner-local signing of those same verified bytes, OS Authenticode verification of the signed result against the **pinned thumbprint**, owner identity and installed location unchanged, a current rollback image, and a qualified atomic/reversible installer transaction. Reject a new or expired signer, wrong profile, cross-account port, partial signature, changed hash, unexpected elevation, source mismatch, or downgraded/unsigned candidate.
- Do not allow automatic installation until the actual trusted updater has been implemented and independently tested to perform the above checks **after** all download/signing effects. The current `managed-updates.mjs` can discover and stage qualifying releases, **not** silently install them. The current policy remains `stableAutoUpdateAllowed:false` and `Security Hold/NoPromote` for unaccepted Native candidates.
- Windows per-user packages are configured for `asInvoker`, `perMachine:false`, `allowElevation:false`. These settings reduce ordinary elevation requirements but cannot override UAC, SmartScreen, Smart App Control or an enterprise administrator's policy. A self-signed certificate **does not build public SmartScreen reputation** and automatic installation without further OS prompts is **not guaranteed**.

## Next implementation gate

Accept a source-aligned Native candidate using the required Windows/Linux CI and a source-pinned unsigned release with independent GitHub Sigstore provenance; demonstrate owner-local file signing on a qualified **disposable QA artifact** with its original and signed SHA-256 receipts; have the owner explicitly enroll the exact signing identity if appropriate; prove reversible same-account per-user update in a disposable Windows environment. Only then enable and qualify actual automatic installation and close `stableAutoUpdateAllowed` via an explicit new release decision. Do not treat this plan as a completed rollout.
