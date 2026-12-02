# Remote Commander developer / agent routing

**Single source of truth:** [docs/RELEASE_AUTHORITY.md](docs/RELEASE_AUTHORITY.md), section **2026-12-02 — ACTIVE owner decision: personal-first development, Stable-first organizational sync**.

Every contributor and agent working on this product must use `GOD13emad/ChatGPTRemoteCommander` as the sole active development and release source. All proposals, PRs, integration, CodeQL fixes, qualification and final Stable release work occur in the personal repository first; `main` accepts only reviewed/tested changes. The organization `TandemVector-Labs/ChatGPTRemoteCommander` is a downstream fork and may receive the verified Stable snapshot **only after** the personal Stable GitHub Release has been published and independently accepted. Do not push development builds or advance organization `main` in the interim.

Before merging, reconcile concurrent developer branches with SHA-pinned diffs, review and exact-head test evidence. Keep one coordinating writer per shared root. Preserve historical history and uncommitted changes. A Draft, CI artifact, passing scanner, manifest flag, or version-number increment is never release admission. When this file conflicts with a historical document, apply the dated active owner decision in the release authority and preserve the historical document as provenance.
