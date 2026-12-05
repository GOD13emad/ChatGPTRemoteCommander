# Remote Commander v0.12.1 — first Stable candidate (unreleased)

**Status: NoPromote — NOT PUBLISHED.** This is a draft of version-specific
release notes, not an announcement, installation receipt, signature waiver,
accepted release manifest, or permission to create a Git tag or GitHub Release.
The canonical development source remains `0.12.0-dev.98` until an independently
qualified Stable build and exact source commit are approved.

## Intended contents

The first public release is planned to consolidate the cross-platform Commander
Core, MCP connection, browser integration, control interface, native owner-scoped
operations, unified installers, update admission and recovery controls. Feature
readiness must be established from the same exact release source; a component's
presence in the source tree is not evidence that it passed installed acceptance.

## Security and distribution requirements

**No unsigned waiver for v0.12.1.** The historical, version-scoped unsigned
Windows exception for `v0.12.0` does not transfer to this release. Windows
Authenticode signing or a separate exact-version, recorded owner authorization
is required under the applicable release policy. GitHub attestations and
SHA-256 checksums establish artifact provenance/integrity, not an Authenticode
publisher identity; no user or operator should bypass operating-system security.

Before any tag, release, installer deployment or automatic update, independently
verify the exact source and its Windows/Linux CI, valid CodeQL findings,
HTTPS/mTLS, Native Owner G01/J01, Signed Worker, Release Provenance,
permission boundaries, installer/update acceptance and applicable rollback or
rescue/recovery behavior. Obtain an independent review and any mandatory native
owner approvals. Reconcile all eight known host identities and preserve existing
profiles and credentials. Do not treat skipped tests, draft PRs, CI artifacts,
partial host checks, or an unreachable host as successful production acceptance.

The native package integrity gate targets only the exact `v0.12.1` annotated
tag and a matching Windows x64 and Linux amd64 pair. Each artifact must match
its expected SHA-256, source commit, repository, signing/provenance identity,
and platform. Inventory or attestation output alone does not authorize publication.
Any released binaries, checksums and signing receipts must be derived afresh
from the approved immutable release source, not from development test fixtures.

## Release admission

`docs/release-train-0.12.json` is presently a development NoPromote manifest:
`INTEGRATION_CANDIDATE_NOT_FINAL`, with publication, installed promotion, and
autoupdate approval set to `false`. The legacy `Release Sync` job retains the
`RC012_NATIVE_RELEASE_PIPELINE_REQUIRED` hard denial; it is **not** the approved
native publisher for v0.12.1. Any future publication requires a separately
qualified native release workflow with explicit acceptance and signed evidence.

**Do not publish, tag, change Latest, enable unattended fleet updates, or claim
Stable acceptance based on this document.** Update this note with exact accepted
source SHA, validated asset hashes, independent review and OS/host receipts only
after they have been independently obtained and verified.
