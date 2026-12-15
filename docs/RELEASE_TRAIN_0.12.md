# Release Train 0.12 — one development candidate: 0.12.0.155 (`0.12.0-dev.155`)

**Status: NoPromote / `INTEGRATION_CANDIDATE_NOT_FINAL`.** No public Stable, installation promotion or unattended update is authorized. The canonical source and release authority is the [personal repository](https://github.com/GOD13emad/ChatGPTRemoteCommander). Organizational `main` is a **fast-forward exact-source mirror** under the 2026-12-14 owner consolidation decision, not an independent publication, Stable or update authority.

## Numbering contract

| Purpose | Current / next |
|---|---|
| Owner-facing development label | `0.12.0.155`; future builds increment monotonically |
| npm/Electron/Plugin SemVer | `0.12.0-dev.155`; future builds increment monotonically |
| First Stable release | `v0.12.1` in personal first |
| Future release train | `0.12.x` → `0.13.x` → qualified updates → `1.0.0` |

Both development labels represent one product, not two versions or two source branches. The machine-readable source-of-truth is [release-train-0.12.json](release-train-0.12.json).

## Consolidation and acceptance queue

1. **Personal integration:** both personal and organizational `main` were independently verified at one exact integrated source head on 2026-12-14. Continue with one coordinated writer, preserving previously reviewed branch/PR history, checking new deltas and CI before each non-force mirror. Historical [personal PR #797](https://github.com/GOD13emad/ChatGPTRemoteCommander/pull/797) and [organization PR #118](https://github.com/TandemVector-Labs/ChatGPTRemoteCommander/pull/118) remain reference evidence, not instructions for a blind replay.
2. **Security:** remediate CodeQL against exact integrated head; require official scanner verification and independent CODEOWNER review without dismissals or ruleset bypass.
3. **Functional and release gates:** cross-platform Core/GUI/Browser/Control Center, Windows/Linux/headless native installer/updater R157; owner G01/J01, protected HTTPS/mTLS, Signed Worker, Release Provenance, compatible pinned dependencies, native credential isolation and qualified fleet/recovery.
4. **Personal Stable:** freeze a single source commit, build and verify artifacts, publish and read back authorized first Stable `v0.12.1` in personal GitHub after independent gate acceptance.
5. **Downstream organization:** maintain the fast-forward exact-source mirror of reviewed `main` without separate tags, releases, updater feed, or owner-host installation. Personal Stable must be independently accepted before any deployment or release-asset distribution. Historical branches/repositories are not current update feeds.

**Linux owner-gate correction (2026-12-15):** The dev.153 unified DEB installed its root-owned Polkit action but omitted the Core-relative source copy read by the owner verifier; consequently genuine desktop approval failed before reaching the OS challenge. Dev.154 keeps the same single dpkg-owned action and pins its exact SHA-256 in the installed Core, with source-byte parity and mutation-denial tests. This is a packaging/runtime gate fix, **not** approval of a Native owner grant, Witness, ChatGPT connection cutover, Windows recovery or Stable promotion.

**Current objective is one 0.12.0.155 candidate, not claimed final integration.** Only a status supported by exact tests may be marked PASS. Historical tests never transfer to a new SHA. Earlier v0.12.0 release approval remains historical. The standing 2026-12-05 unsigned **distribution-mode** authorization applies to v0.12.1 and subsequent versions, but does not permit release before all remaining NoPromote acceptance gates pass.

See the [single owner release authority](RELEASE_AUTHORITY.md).
