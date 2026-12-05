# Remote Commander — active owner release authority

**Effective 2026-12-02 — single authoritative product and release policy.**

## Canonical line

The sole development, contributor integration, CodeQL remediation, source-build, review, validation and release repository is [`GOD13emad/ChatGPTRemoteCommander`](https://github.com/GOD13emad/ChatGPTRemoteCommander). Submit new developer work here. Integrate exact-SHA reviewed deltas in one coordinated source line; do not overwrite concurrent work or force-update protected `main`.

The organizational [`TandemVector-Labs/ChatGPTRemoteCommander`](https://github.com/TandemVector-Labs/ChatGPTRemoteCommander) must be **README-only before acceptance of the personal Stable**. It is not a second development or prerelease publisher. Historical organization PRs and refs are review inputs only. After publication and independent verification of the personal Stable, transfer only that accepted release snapshot to the organization through non-force protected review.

## Version and release contract

- **Current sole development candidate:** owner-facing `0.12.0.98`, with valid npm/Electron/Core/Plugin SemVer `0.12.0-dev.98`. Increment future development numbers consistently (`0.12.0.99` and `0.12.0-dev.99`). Both labels identify **one product build**.
- **First planned Stable:** `v0.12.1`, first published and independently accepted in personal GitHub. Historical v0.12.0 Stable plans and any version-specific unsigned waiver are **not approval** for v0.12.1.
- **Future product roadmap:** qualified `0.12.x` maintenance → `0.13.x` → successive validated updates → final `1.0.0`.
- **Current state:** `INTEGRATION_CANDIDATE_NOT_FINAL` / NoPromote. No automatic update, installed promotion, release tag or public stable authorization.

## Required acceptance

1. Inspect and reconcile every relevant active personal and organizational developer contribution by exact SHA/patch equivalence, retaining unique accepted security and functional changes. Preserve uncommitted changes and distinct history until verified replacement.
2. Run exact-head Windows, Linux and headless CI, source/build/integration tests, official CodeQL with no suppressed real findings, and independent CODEOWNER/security review.
3. Build from the latest **compatible, security-reviewed and pinned** dependencies; qualify Core, Browser/GUI, Control Center, transfer, installer/update/R157, native owner G01/J01, protected HTTPS/mTLS, Signed Worker, Release Provenance and credential isolation.
4. Verify authenticated installed profiles across all known authorized hosts, positive/negative access control, revocation, actual boot/login health and reversible recovery.
5. Freeze exact approved source tree, build and attest matching Windows/Linux artifacts, publish and read back personal Stable v0.12.1 only when all required gates pass. Synchronize exact accepted artifacts to the organization afterward.

The [release-train manifest](release-train-0.12.json) is the authoritative *machine-readable current state*; [Release Train 0.12](RELEASE_TRAIN_0.12.md) is the human-readable roadmap. Historical PRs/tags/CI receipts are not current install/update authority. Retire obsolete branches or pages only after all unique changes and evidence have been reconciled and removal cannot disrupt dependent systems; immutable Git history is not rewritten merely to reduce UI clutter.
