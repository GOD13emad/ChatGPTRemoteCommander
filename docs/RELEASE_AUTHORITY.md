# Remote Commander — active owner release authority

**Effective 2026-12-02 — single authoritative product and release policy.**

## Canonical line

The sole development, contributor integration, CodeQL remediation, source-build, review, validation and release repository is [`GOD13emad/ChatGPTRemoteCommander`](https://github.com/GOD13emad/ChatGPTRemoteCommander). Submit new developer work here. Integrate exact-SHA reviewed deltas in one coordinated source line; do not overwrite concurrent work or force-update protected `main`.

The organizational [`TandemVector-Labs/ChatGPTRemoteCommander`](https://github.com/TandemVector-Labs/ChatGPTRemoteCommander) must be **README-only before acceptance of the personal Stable**. It is not a second development or prerelease publisher. Historical organization PRs and refs are review inputs only. After publication and independent verification of the personal Stable, transfer only that accepted release snapshot to the organization through non-force protected review.

## Version and release contract

- **Current sole development candidate:** owner-facing `0.12.0.98`, with valid npm/Electron/Core/Plugin SemVer `0.12.0-dev.98`. Increment future development numbers consistently (`0.12.0.99` and `0.12.0-dev.99`). Both labels identify **one product build**.
- **First planned Stable:** `v0.12.1`, first published and independently accepted in personal GitHub. Historical v0.12.0 Stable approval is not v0.12.1 release acceptance; the owner-wide standing unsigned distribution policy below applies to this version.
- **Future product roadmap:** qualified `0.12.x` maintenance → `0.13.x` → successive validated updates → final `1.0.0`.
- **Current state:** `INTEGRATION_CANDIDATE_NOT_FINAL` / NoPromote. No automatic update, installed promotion, release tag or public stable authorization.

## Publisher-signature policy — standing owner authorization (2026-12-05)

All owner-controlled products, including Remote Commander `v0.12.1` and subsequent versions, may be **distributed UNSIGNED** until a genuinely free, publicly trusted signing option has been independently qualified. This standing owner decision supersedes the earlier *version-only signature-waiver requirement*; no new per-version unsigned consent is required. An unsigned build is never claimed to have a trusted Windows publisher. Release notes must disclose `Unknown publisher`, SmartScreen, Smart App Control and enterprise-policy restrictions. No bypass or disablement of OS protections is permitted.

**Distribution-mode consent is not release acceptance.** Exact-source Windows/Linux CI, CodeQL, independent security/Code Owner review, GitHub Sigstore provenance and SHA-256 integrity, native owner G01/J01, HTTPS/mTLS, Signed Worker, installer/updater/R157, rollback/rescue, boot/login and complete fleet acceptance remain required. Do not tag, publish, retarget Latest or install/promote while `NoPromote` is in force. Revalidate actual code-signing trust before moving to free signed releases. The active machine-checkable Commander policy is [UNSIGNED_WINDOWS_RELEASE_POLICY.json](UNSIGNED_WINDOWS_RELEASE_POLICY.json); the version-specific v0.12.0 waiver remains historical.

## Practical device-independent security — owner correction 2026-12-06

The product must be useful on headless servers, older PCs, and machines
without Bluetooth, a smartphone, Windows Hello, or an active GUI. **Phone,
Bluetooth and stronger device-confirmation methods remain OPTIONAL
owner-selected enhancements**, never mandatory hardware requirements.
Do not delete existing optional phone/J01 research, supported connectors,
documentation or a future opt-in UI on this basis.

Use proportionate security rather than treating every action as an admin
transaction:

- **Tier A — Connection diagnostics:** authenticated pinned private mTLS
  transport and independently attested pair/conversation; read-only
  v2_private_status, discovery and bounded health. No repeat J01 prompt,
  phone or Worker grant. No privileged tool, arbitrary system_status
  metadata, filesystem, shell or process access at this level.
- **Tier B — Ordinary owner-token work (target behavior):** host-owner
  filesystem/project and permitted shell within an explicitly enrolled
  owner profile and current scoped authenticated session. Prefer one
  bounded owner session approval over repeated prompts, with action
  identifiers, revocation and audits. No Administrator/root implied.
  Existing signed Worker admission remains required until a separately
  reviewed per-session owner-token policy has passed real-host tests.
  This paragraph is a target, **not an authorization to bypass J01 now**.
- **Tier C — Elevated or destructive effects:** root/Administrator
  privilege, enrollment, delete/overwrite with high impact, security
  changes, public publish and irreversible routing require the relevant
  native OS permission and an exact, logged, revocable authorization.
  Never silence UAC/sudo, accept spoofable desktop prompts, or fabricate
  owner approval.
- **Optional stronger factors:** phone/Android Protected Confirmation,
  Bluetooth, platform WebAuthn, Windows Hello or an external key may be
  enabled when independently qualified and the owner chooses them.
  Their absence never blocks A or normal local owner-token workflows.
- **Headless/old-device fallback:** use existing OS account, owner-pinned
  private TLS/SSH credentials, an approved scoped machine identity, and
  recorded approval through a genuinely supported native remote operator
  workflow; do not require a local Windows Hello prompt or phone on a
  headless server. Admin operations remain blocked until a valid
  administrative authorization is received.

Rollout proceeds in independent gates: enable A without J01 once secure
pair identity is verified; independently qualify B on one owner host;
then C/rollback, installed artifacts and the fleet. NO_PROMOTE applies
to the existing blocked production cutover until the relevant exact
product and installer acceptance tests pass. No phone-only critical path.

## Product-first execution priority — owner decision 2026-12-06

The owner's accepted execution goal is a single **usable, unified Remote Commander product**, not an expanding count of commits, workflows, scanner passes, PRs or candidate versions. This decision directs execution order and testing cadence; it **does not waive** any independent identity, J01, security, live-host rollback, CodeOwner or release acceptance.

- **One writer and one source line.** Reuse the personal repository's existing coordinated RC012 integration PR and approved development root; preserve other contributors' dirty trees, exact provenance and historical commits. Do not start a parallel production implementation, new active branch, duplicate application, fleet installer or authority document merely to test one subsystem. Coordinate competing writers on the same root.
- **Vertical minimum deliverable first.** On one owner-attended Windows Emad profile, complete this actual chain in order: independently enrolled owner and protected **exact-operation** review -> current native J01/session binding -> short-lived signed Worker registration and per-tool grant -> system_status executed through the new private ChatGPT MCP ingress -> durable receipt -> immediate revocation/replay-denial and demonstrated rollback. Extend that *same verified binary* to Linux and other hosts only after the first real path passes. An existing Tunnel/process/mTLS check, an isolated Ed25519 signature or a synthetic WebAuthn fixture is not a replacement for this chain.
- **Separate required security authority.** A generic Windows Hello UV, typed desktop dialog, Wayland/X11 prompt, PIN, manager availability, artificial test signer, localhost registration or same-UID agent UI does **not** by itself prove independent protected display of the exact J01 operation. Use an independently owner-enrolled trusted origin/device or a genuinely qualified OS-protected transaction interface with an atomic revocation/nonce counter authority. No automatic enrollment, blanket Full Access, unreviewed privilege widening or test-only authority in production.
- **Batch by product behavior, not micro-fix.** Prioritize actual source wiring and a single end-to-end owner-host acceptance. Run focused local regressions while coding, but do not trigger repeated complete GitHub CI/installer/CodeQL on every small change. Freeze one coherent candidate and run exact-SHA hosted qualification/provenance/installer **once per materially changed integrated candidate**; targeted rerun only for evidenced environmental failures. Do not mistake a still-running workflow for accepted behavior.
- **Operational cutover.** Keep legacy working routes and available rollback bundles until the new authenticated end-to-end path is verified on each host. Only then change that host's route and read back installed source, signed admission, authorized tool, boot/login continuity and rollback. Never assert a fleet FINAL from a hosted CI fixture, a healthy Native Core, an unbound profile, or the user's general go-ahead.
- **Continuation contract.** At each new chat resume from this active authority plus the existing Project Brain/Notion P0 and current Git/host evidence; inspect only changed dependencies. Report verified product behavior, the single decisive remaining blocker and the next executable step. Avoid repeated whole-account or branch audits without a new dependency.

Success means **a real owner can approve one exact operation, ChatGPT can execute that operation on the new native product with a current revocable signed grant, and that host can restore the old route without loss**. This criterion applies before a Stable or Full Access claim, with the full required release gates below still mandatory.
### Current vertical proof boundary — 2026-12-06

The native-host J01 verification bridge and V2-registry atomic signed
receipt implementation exist as source only, scoped to legacy GUI
pointer/keyboard grant semantics. They require independently enrolled
trusted credentials and a host-owned native context resolver. The bridge
generates no approval and no Worker grant. The full signed public
assertion receipt remains auditable after revocation, with no second
permission DB. Locally tested synthetic ES256 evidence must never count
as owner attendance, independent transaction display, real ChatGPT
authorization, system_status approval or production cutover. The next
actual product dependency is protected owner-account/RP enrollment and a
reviewed exact action-specific signed Worker admission path.
## Required acceptance

1. Inspect and reconcile every relevant active personal and organizational developer contribution by exact SHA/patch equivalence, retaining unique accepted security and functional changes. Preserve uncommitted changes and distinct history until verified replacement.
2. Run exact-head Windows, Linux and headless CI, source/build/integration tests, official CodeQL with no suppressed real findings, and independent CODEOWNER/security review.
3. Build from the latest **compatible, security-reviewed and pinned** dependencies; qualify Core, Browser/GUI, Control Center, transfer, installer/update/R157, native owner G01/J01, protected HTTPS/mTLS, Signed Worker, Release Provenance and credential isolation.
4. Verify authenticated installed profiles across all known authorized hosts, positive/negative access control, revocation, actual boot/login health and reversible recovery.
5. Freeze exact approved source tree, build and attest matching Windows/Linux artifacts, publish and read back personal Stable v0.12.1 only when all required gates pass. Synchronize exact accepted artifacts to the organization afterward.

The [release-train manifest](release-train-0.12.json) is the authoritative *machine-readable current state*; [Release Train 0.12](RELEASE_TRAIN_0.12.md) is the human-readable roadmap. Historical PRs/tags/CI receipts are not current install/update authority. Retire obsolete branches or pages only after all unique changes and evidence have been reconciled and removal cannot disrupt dependent systems; immutable Git history is not rewritten merely to reduce UI clutter.
