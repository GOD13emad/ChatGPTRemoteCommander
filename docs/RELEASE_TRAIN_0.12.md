# Release Train 0.12 — 0.12.0-dev.84 source candidate (NoPromote)

## Dev.84 installer CI Ubuntu source parity repair (2026-11-29)

Exact dev.83 `6e05257098fe600e3a2f1bd47574d00784363cca` hosted CI exposed two distinct problems: `test/unified-packaging.test.mjs` and `test/universal-install-contract.test.mjs` still asserted `ubuntu-latest` despite the accepted job-specific signed Noble (`ubuntu-24.04`) runner, causing Windows/Linux matrix contract test failures. The hosted Ubuntu 24.04 APT prefetch still failed `Could not wait for server fd - select (11: Resource temporarily unavailable)` using separately hard-coded `https://archive.ubuntu.com`/`security.ubuntu.com` source lists. Dev.84 preserves Ubuntu 24.04 source pin plus distribution Codename/ID check; it instead requires the hosted OS-authored `/etc/apt/sources.list.d/ubuntu.sources` to advertise signed Noble and the Ubuntu archive keyring, uses that official OS source configuration without overriding it, and requires `APT::Update::Error-Mode=any` and signature-enforced package installation. Source regression assertions now track the actual matrix. Dev.83 local full test had a 65s process-supervisor `spawnSync ETIMEDOUT` for Linux owner recovery batch15 part2; an independent exact batch15 re-run passed both original 50s/60s fixture budgets without relaxed assertions. This was a runner resource delay, not a tested product correctness PASS for the full npm suite. All source/host changes remain NoPromote until exact-head full local suite, hosted Linux/Windows checks, protected Signed Worker operation continuity and rollback pass. Installed native Labtop remains dev.82 and primary 0.11 ChatGPT Tunnel unchanged.

## Dev.83 unified MMZ provider closures, native proof attribution and CI Ubuntu matrix correction (2026-11-29)

The exact MMZ PR #699 snapshot `30093d9fb41fb80f741a6f82a6e799a84c276b9c` is integrated via non-force two-parent merge with prior owner dev.82. Its read-only dependency discovery now includes official .NET/Codex platform artifact sets and conservatively retains empty artifact arrays after discovery errors; no system-wide updates or implicit install authority.

Native dev.82 Trial29 registered J01 and exact Worker grants, made four valid Signed Worker auto-renewal passes but still intermittently rejected protected operations (`V2_GRANT_REQUIRED`, transport attestation and missing mutation requestId) and recorded `RC012_EVIDENCE_WORKER_KEY_UNCLASSIFIED`. Stable E2E failed and local rollback to original 0.11 ChatGPT Tunnel and native read-only scope passed. Dev.83 adds only redacted, finite component-stage error codes within the independently enforced native Worker key evidence path (OS owner pre/post, pinned Tunnel, sealed capsule, Tunnel witness) and fail-closed regression, without leaking secrets or changing granted capabilities.

GitHub unified installer Ubuntu CI on dev.82 used `ubuntu-latest` (actually Ubuntu 26.04 runner image) but hard-coded signed `noble` (24.04) APT sources. It failed twice in apt index network (`select (11: Resource temporarily unavailable)`) then missing packages; the Windows job passed. Dev.83 pins only the installer Ubuntu matrix leg to `ubuntu-24.04`, asserts OS id/version/codename before Signed-By keyring checks and maintains unchanged signature policy. This is a CI runner/base-image correction, not a product release or Stable proof. Exact-head CI and live native E2E must pass separately. Labtop native dev.82 installed, original 0.11 route healthy.

## Dev.82 MMZ latest installer provenance and Signed Worker evidence-path diagnosis (2026-11-29)

Merged MMZ PR #699 snapshot `8a185d698a454497d9939e33d9d00605ba25aa3f` (four further commits after dev.81 source) into the owner dev.81 baseline, preserving both parents, adding upstream release discovery and pinned artifact SHA validation to the system-wide read-only dependency plan. No machine installation or OS-wide version upgrade has been authorized by this plan.

Trial 28 on installed native dev.81 verified initial J01/owner policy/Worker registration, exact direct ChatGPT `system_status` on port 51933, two overlapping signed renewals and original-route rollback. It also observed repeated `V2_GRANT_REQUIRED`, occasional `TUNNEL_ATTESTATION_REJECTED`, unclassified post-signer evidence read failures, and one request lacking `RC012_PRODUCTION_MUTATION_ID_REQUIRED`. Thus native operational Full Access and Stable cutover remain OPEN. Dev.82 separates previously opaque read-only native attestation boundaries into bounded constant machine codes (`RC012_EVIDENCE_*_UNCLASSIFIED`) without recording exception text, native identities or private evidence. No grants are auto-issued, no owner session is extended or bypassed, and denied reads remain denied; focused negative and successful retry regression included. The production root cause is still unproven until further live qualifying observations. Labtop installed dev.81 and healthy legacy primary Tunnel remain intact during source qualification.

## Dev.81 signed Worker same-binding renewal atomic expiry transition (2026-11-29)

Trial 27 on Emad Labtop used installed dev.80: native J01 and exact grants PASS, protected `system_status` returned dev.80 on port 51933, initial signer registration PASS and one auto-renew PASS, but protected operations still denied `V2_GRANT_REQUIRED`. New safe stage telemetry observed `RC012_RENEW_POST_SIGN_EVIDENCE_UNCLASSIFIED` and `WORKER_IDENTITY_REGISTRY_WRITE_FAILED`. One failed registry write was logged at 11:01:32 local against a prior signed enrollment that expired at 11:01:29, consistent with an ACTIVE-to-EXPIRED CAS race. Source now uses a narrowly scoped `RENEWABLE_SAME_BINDING` state predicate that accepts either ACTIVE or EXPIRED **inside the SQLite transaction**, but only for the same signed binding, same immutable owner/policy/keys, unchanged grant, monotonic newer issue/expiry and nonce, and within the existing 75-second renewal window; REVOKED remains denied. Other grant and authorization contracts are untouched. Deterministic replay/expiry regression and existing tests PASS; live stable cutover remains UNPROVEN until repeat real Signed Worker and exact operation continuity. Trial27 original owner Tunnel and Native read-only bootstrap scope were restored, dev.80 remains installed. NoPromote.

## Dev.80 latest MMZ required-capability preflight (2026-11-29)

Integrated exact MMZ PR #699 commit `2c722c0b986983a216bca4da98d9f8de8178838d` (five additive commits after the dev.79 MMZ parent) into a separate clean candidate worktree. The combined installer now inventories all 27 owner-requested software capabilities, groups shared machine providers and keeps system-wide dependency effects explicitly unaccepted; no environment upgrade or privileged package-manager mutation is implied by this preflight. Preserve protected Core 0.12 dev.79 installed on the owner Labtop and the healthy legacy primary ChatGPT Tunnel while new source and live Signed Worker admission are qualified. The original internet interruption was a power outage affecting the modem; the connected Labtop later recovered on an alternate network (`POCO X7 Pro`), both user services remained active. Dev.80 is NoPromote until exact-head Linux/Windows CI plus real continuous signed Worker and fleet/cutover gates pass.

## Dev.79 integrated MMZ system-wide dependency planning (2026-11-29)

Latest exact MMZ PR #699 HEAD `b713aea87f798634eeca23ef5683c1ecac5a38e7` merges non-force with owner's dev.78 CI assertion repair (`af8c5a35dd37fb93ad422607481317063b1a76fc`). New dependency preflight is read-only; policies explicitly deny unrelated OS upgrade, require fresh qualified inventory, native owner consent and machine-scope verification before any eventual effect. It does not install packages or authorize auto-updates. MMZ durable Transfer Mesh journal observation fix prevents a stale worker-exit snapshot from overwriting a newer terminal record. MMZ source-pinned public prerequisite package tests are included. Source remains NoPromote; multi-host rollout, installer system-wide prerequisites, full OS CI and uninterrupted native Signed Worker live J01 cutover remain separate OPEN acceptance gates. A 512 MiB crash-resume QA on the Emad Labtop stalled on 81%-used tmpfs but passed in 2.2s on owner-local SSD without changing the original production Transfer Mesh code or the test timeouts; full suite re-run uses a private SSD TMPDIR to discriminate resource pressure from product failure.

## Dev.78 exact-head Linux CI regression reconciliation (2026-11-29)

Hosted Linux `dev.77` full test and clean-container qualification each failed in the *same test-only* historical assertion in `test/v101-private-pair-native-owner-stack.test.mjs` (test 86, `owner-pair J01 binding does not enable signed Worker, native lease or Core effect`). That test was still scanning the individual platform source files for owner consent text that is now centralized in `native-owner-consent-summary.mjs`. The new regression verifies the shared consent content and both platform callers while retaining the hard-deny bootstrap checks; targeted native owner-pair J01 test PASS. No grant, signer TTL, native owner authority, installed package, service or tunnel behavior is changed by the CI regression fix. The exact dev.78 source remains NoPromote until hosted Linux/Windows tests and live signed Worker continuity pass.

## Dev.77 compact cross-platform J01 owner consent and no-op policy authorization (2026-11-29)

A single portable presentation helper now provides short owner-pair bind and revoke prompts on Linux and Windows, even for bounded-but-long host/profile/owner identities. Label shortening is display-only and includes a SHA-256 prefix to distinguish long identities; route, owner, binding and OS session are still verified in full before and after actual native approval. Separate owner-policy authorization returns with no new consent only when all exact trusted policy rows already exist as ENABLED under the SAME Worker/J01 binding, unchanged expiration and valid parent; expired, altered, partly missing, newly requested or revoked scope must pass the existing native approval. The 125-operation policy review and new grant consent remain intact. This eliminates redundant GUI prompts on safe repeated local-admin actions without granting more authority, granting OS Administrator/Root or establishing unattended remote enrollment. Bounded Linux/Windows owner binding/revoke tests and native owner policy retry/revoke tests are required for acceptance. GitHub issue #704 remains the distinct, unimplemented user goal: one owner-enrolled, time-bounded, revocable remotely authenticated delegated authorization that survives reconnect/restart without physical presence. Installed dev.74 and legacy Tunnel remain unchanged; NoPromote source-only candidate until all signed Worker continuity, fleet and CI gates pass.

## Dev.76 native consent usability (2026-11-29)

The owner reported native approval dialogs extending beyond the display and excessive confirmation prompts when operating the remote commander. Native Linux grant approval now displays a bounded summary: host, profile, exact action, scope count, scope fingerprint, abbreviated Worker identity and UTC expiration, not the 125 raw operation names. Actual validation of all exact operations and hashes is unchanged. Zenity is width 480 and height 300 with wrapping and default denial, not `--no-wrap`. Windows consumes the same short approval body. Targeted Linux owner provider + streamed-dialog tests: 59 PASS. No unattended authority is inferred from the display change. A future owner-approved **limited-scope, time-bounded delegated session** must be separately developed and tested, with one initial consent bound to the real native owner, exact host/route/capability digest, expiration, revocation and full audit log; no OS privilege elevation and no acceptance of cross-host authorization solely from chat text. Until proven, native consent for new grants remains required. Live `dev.74` stays installed with legacy Tunnel; this is source-only NoPromote.

## Dev.75 bounded Signed Worker renewal diagnostics (2026-11-29)

Trial 25 on owner-installed dev.74 verified J01, exact 125-policy grants, Ed25519 Worker registration and at least one protected ChatGPT system_status, but signed renewals had a 34.911-second uncovered interval (previous signed expiry 08:00:01.922 and next registration 08:00:36.833 local), with V2_GRANT_REQUIRED during the gap. The worker renew log used UNCLASSIFIED, obscuring diagnosis. This NoPromote source-only revision logs only allowlisted fixed failure stages for UNCLASSIFIED: OWNER_EVIDENCE, PARENT_POLICY, SIGNED_REGISTRY_READ or SIGNED_REGISTER. No secret, stack trace, raw input, signed witness or identity may be logged. No automatic authorization, TTL extension, signer bypass or renewal retry is added. Tests prove fixed stage taxonomy and redaction. Live renewal resilience is NOT accepted. The dev.74 installed package remains distinct and previously approved.

## Dev.74 integrated MMZ Transfer Mesh / Doctor QA (2026-11-29)

Merged the exact MMZ candidate `e9c67328519aa46c4c73af449d08938b0a5ef6a1` with the dev.73 Signed Worker source in a separate integration worktree. Preserves original parentage and tests of both contributors. Release remains `NoPromote`: merging source does not approve native owner J01, signed live Worker admission, fleet installations or Stable publication. Exact-head integrated tests and package provenance are separate acceptance gates.

## Dev.73 signed-registry renewal consistency (2026-11-29)

NoPromote integration candidate following installed dev.72. Native owner grants, Tunnel trust, J01 and revocation remain unchanged. Exact Worker admission may revalidate once when an Ed25519 renewal replaces the signature during the two registry reads or within the worker authority; the retry starts with fresh route, owner and signed-grant checks. Repeated changes, changed grant epoch and revocation deny. This is source-only and not a proven repair for the observed intermittent live `V2_GRANT_REQUIRED` at 07:18:38/07:19:21; no stable cutover or fleet acceptance.

## Dev.60 cross-platform clean-installer fixture source-closure repair — NoPromote

Exact dev.59 source CI reported Server Install Canary failure on both Linux and Windows: the isolated agent extension HTTP test copied server-v0.3.mjs but omitted its new direct import v012-private-mutation-identity.mjs and that module’s dependency v2-routing-contract.mjs. Both files are now explicitly included in the existing minimal test fixture. This changes neither installed runtime privileges nor release controls; the source closure fix is verified by running the real child HTTP fixture, not by concealing or skipping a failing test. Dev.59 signed Worker and native Production source changes remain unchanged. The source must pass new exact-head hosted Windows and Linux CI before any promotion.


## Dev.59 native pinned Production Bootstrap and bounded signed Worker renewal — NoPromote

Adds a separate opt-in owner-installed production bootstrap using the SAME private account/host mTLS Tunnel, native J01 session, Ed25519 Worker authority, SQLite owner grant registry, host-global lease and Core dispatch (no second core/gateway or fallback authentication). It derives the full 125-tool catalogue and trusted owner-configured Workflow root from the pinned Core configuration, exposes one native-owner approved tool/target policy and dynamically verified per-operation identities. Native owner production J01/parent grant are bounded to one hour; the original Canary stays at five minutes. Signed Worker enrollments remain capped at 120 seconds and are renewed under the SAME still-active owner-approved binding with unchanged key/policy/grant revision using an append-only, verified journal; refresh is guarded by existing exact registration permission and stops on grant expiry/revocation. A production-only 15s owner-local timer checks renewal need without issuing consent or new grants. All direct external HTTP remains mTLS protected; no OS elevation or unauthenticated Full Power endpoint. Real owner-pinned source Bootstrap preflight on Emad passed with 125 tools, one configured Workflow root and valid signed Tunnel; NO listener/OS grant was changed in that preflight. Actual ChatGPT Cutover, signed package install, first-host owner approval, stable GitHub release and fleet single-install remain OPEN. Prior dev.58 progress follows.


## Dev.58 exact dynamic signed Worker route / mutation Core identity — NoPromote

Trusted Native Owner produces a fresh operation identity per read and an exact owner/epoch/tool/requestId-scoped durable identity for each mutation. This identity is now propagated as an optional, validated operationRoute through the existing Ed25519 WorkerAuthority, native grant adapter, private signed verifier, and Core effect requestId mapper. The signed Worker and native J01 are still independently required; existing static Canary behaviour is unchanged. A synthetic, disposable Native Worker registration + approved specific target policy authorizes multiple operation IDs, rejects forged operations and revocation in tests. **Not a Production Bootstrap:** no live owner grant issued, no Worker renewal, no registered workflow roots, and no public or fleet cutover. Dev.54 owner-local FULL_POWER service remains the only deployed new developer Core; old 0.11 remains the connected ChatGPT runtime. Prior dev.57 admin history follows.


## Dev.57 explicit owner-local operation policy approval — NoPromote

The native owner admin Unix socket and CLI now accept fixed actions for approval and revocation of one complete trusted tool/target policy. The policy scopes are supplied only by a trusted bootstrap callback, not MCP or caller JSON; the existing read-only Canary does not supply that callback and therefore rejects these new actions. The owner-bound registry requests a single real OS consent and checks current Worker/owner epoch before and after. No automatic issuance, activation, Tunnel change, or operating system elevation occurs. Runtime Production Bootstrap and renewal remain open.


## Dev.56 native, bounded Worker operation policy — NoPromote

Adds one explicitly native-owner-confirmed, atomic collection of named tool/target permissions bound to an active signed Worker epoch, with revocation, expiry, distinct operation identities and no wildcard. Stores the scope in the existing v2 registry under a reserved policy operation identity, keeping user_version 3 and old exact grants compatible. A policy can only be changed by the owner-local trusted admin authorizer and only after current owner binding checks. This does not grant access automatically, update any installed system or finish the production Bootstrap/Worker renewal. Earlier dev.55 identity-contract evidence follows.


## Dev.55 pre-grant production operation identity — NoPromote

Source-only contract now prepares independently unique operation identities for approved direct-read invocations and deterministic per-request mutation IDs scoped to the exact attested owner, binding and tool. This is deliberately not the Production Bootstrap: signed Worker policy-grant renewal and enrolled canonical workflow roots remain unmet; no untrusted origin can automatically issue any grant. No installed service or Tunnel changed. Previous dev.54 owner-local developer state remains operational.


## Dev.54 owner-local FULL_POWER developer transport — NoPromote

Explicit non-root Linux Unix socket serves existing Core tools to the same owner under the already authorized FULL_POWER profile. No public listener, no privileged legacy HTTP, no root elevation, no native J01 bypass on the remote Tunnel. Private runtime directory, socket mode 0600, checked cleanup and stale-socket recovery. OS token, schemas and tool capability enforcement remain. Local development bypasses only the unfinished remote Worker canary workflow, not production authorization. Prior dev.53 integration history follows.


## Dev.53 local integrated development candidate — NoPromote

Local Emad integration of the pinned PR680 dev.52 carrier, PR685 Transfer Mesh root and preflight trust fixes, and PR686 native ownerContext route repair. This source candidate is not installed or released; production Bootstrap, owner approval, and end-to-end tool acceptance remain open. Previous source history follows unchanged.


## Dev.52 Windows hosted QA reliability correction (28 November 2026) — NoPromote

Exact predecessor dev.51 SHA `483f7225c151a40a572684b5ed224445e6d654b7` exposed two isolated Windows source-pinned Installer test failures (hosted job `141049406229`): restricted preview Core `/health` did not become ready inside its previous fixed 9-second test budget; a repeated Python policy subprocess timed out after 12 seconds and returned status `null`. Native first-install/uninstall and core/Windows security preflight steps in that job passed. The regression fix changes only `test/unified-packaging.test.mjs`: Windows-only bounded preview readiness and Python process timeouts increase to 30s (Linux retains 9s/12s); the Python test now checks `result.error` before interpreting denial status. All existing allowlist, runtime /health, exact source SHA, native J01, path rejection and no-promotion assertions stay intact. Disposable Linux focused test 1 PASS/0 FAIL, diff check PASS. Dev.52 requires fresh exact-head Windows+Linux CI; performance-related hypothesis still requires Windows evidence. Previous dev.51 CI failure remains recorded rather than relabeled PASS. `publishApproved=false`, `autoupdateApproved=false` and `installedPromotionApproved=false` remain unchanged.


## Dev.51 integrated native recovery source candidate (28 November 2026) — NoPromote

The dev.51 source-only identity uniquely follows the dev.50 candidate after exact-head integration of the bounded signer PRECHECK (#681), independent Windows rollback qualification (#682), and Linux native Tunnel cold-start/same-owner recovery (#684) in the single Emad carrier. `#684` exact source CI completed 11 SUCCESS/2 SKIP/0 FAIL; its post-merge source QA on `0ebbc8b35a3bc5406c533d4e0d40c26a10a8a1d7` completed 26 PASS/0 FAIL/0 SKIP. This new version does not inherit package acceptance: the dev.51 exact-head CI, unique binary provenance, Native J01 and signed Worker, owner-approved protected cutover, eight-host/19-profile acceptance, parent #661 CodeQL, and Stable promotion remain OPEN. `publishApproved=false`, `autoupdateApproved=false` and `installedPromotionApproved=false` are preserved. Historical dev.50 evidence below remains explicitly predecessor-scoped.


## Dev.50 native signer diagnostic candidate (28 November 2026) — NoPromote

Dev.49 remains a source-only development baseline. This separate dev.50 candidate ports the exact fail-closed native signer stage classification from reviewed dev.45 diagnosis, retaining the same J01, per-tool and signed Worker enrollment authorization gates. No production signing, unsealing, native service replacement, fleet rollout or stable promotion is implied by a source build or CI green status. Windows deterministic tests verify sanitized error taxonomy (no key material, host-secret values, arbitrary stack traces, or raw exception text). Acceptance requires Linux native signed-key/Worker E2E tests, authenticated ChatGPT `system_status`, independent owner approval and verified safe Rollback before any subsequent cutover.


## Dev.38 historical release-train README assertion (28 November 2026) — NoPromote

Hosted dev.37 Linux CI and Linux clean-server bootstrap failed in
test/release-train-0.11.test.mjs because a historical release safety test
required the obsolete public README string claiming no accepted Stable
without distinguishing the new 0.12 integrated Stable target. Dev.38
preserves the 0.11 release and no-delete/no-promotion checks and additionally
asserts exact current 0.12 firstStable=0.12.0, publishApproved=false,
installedPromotionApproved=false, and explicit public README text separating
unpromoted CI artifacts from admitted installers. No release flags,
runtime authority or installer behavior are relaxed. The isolated original
regression and dev.37 onboarding assertions pass locally; full cross-OS
current-head qualification is required.


## Dev.37 onboarding qualification assertion correction (28 November 2026) — NoPromote

Hosted dev.36 Server Install Canary failed on both Windows and Linux because
the onboarding validator required an obsolete START_HERE intro phrase, while
the current guide distinguishes published historical installers from the
unpromoted 0.12 native NSIS/DEB pilot. For 0.12, the corrected validator checks
four specific boundaries: published-release scope, unpromoted native pilot,
no direct CI-artifact installation, and one native install per host. Earlier
non-0.12 trains retain their historical validation. No runtime permission or
release gate was weakened; local onboarding and version checks PASS.
Fresh current-head CI and independent provenance are still required.


## Dev.36 bounded J01 Worker grant lifetime (28 November 2026) — NoPromote

A live Emad Laptop dev.26 protected owner pair obtained genuine native J01,
read-only parent Worker and exact system_status grants; the actual protected
tool call remained HTTP 503 pending signed Worker registration. The separate
registration consent could not complete before the 60-second parent expiry,
and the owner-local readback confirmed workerActive=false without cutover.

Dev.36 changes only the read-only canary parent/tool grant time ceiling from
60 seconds to min(current J01 expiry, five minutes). Every operation still
requires verified same-owner/same-Tunnel/key evidence, exact tool scope,
native consent and existing revocation. This is not a persistent Full Access
grant or a general privilege escalation. An isolated regression first failed
on dev.35 at +65 seconds (RED 7 PASS / 1 FAIL), then succeeded with the
bounded correction (GREEN 9/9). Related Linux qualification of four suites
was 47 PASS / 0 FAIL. Full current-head CI, signed release assets, native
installation, real signed Worker execution, protected cutover, and production
rollback require separate acceptance. Keep Draft / NoPromote.


## Dev.35 asynchronous owner-admin Unix response (28 November 2026) — NoPromote

The same-owner fixed-action CLI no longer sends an immediate write half-close:
`socket.write(line)` retains the request socket until the broker replies after
slow native owner evidence checks and explicit consent. The real Emad Laptop
dev.26 owner-admin `inspect` returned empty bytes with the old CLI but correctly
reported `nativeOwnerBound=true` with the delayed-response-safe transport.
A new isolated child-process regression reproduced `RESPONSE_INVALID` (RED)
under a 60 ms asynchronous inspect, and after the fix the exact inspect and
slow native Worker approval tests plus fixed-action denial contracts passed.
Native J01 was observed on the live dev.26 protected candidate for the exact
owner pair; transient read-only Worker grant later expired before exact-tool
grant acceptance, so no protected production cutover or Worker action is
claimed. This is a new source candidate, not an authorized installed package;
release metadata remains NoPromote and all fleet/migration gates remain open.

## Dev.34 graceful protected Core shutdown (28 November 2026) — NoPromote

The opt-in protected server now traps SIGTERM and SIGINT and closes the
Core-owned HTTPS/mTLS runtime and exact owner-admin Unix socket before exit,
with bounded shutdown, fail-closed errors and no synthetic J01/Worker grant.
The Linux fixture first reproduced premature signal termination (RED), then
verified the actual entrypoint closes the protected runtime (GREEN). The
Unix-socket permission regression now sets its intended insecure fixture
permissions explicitly, independent of the host umask. This source candidate
is not a production cutover, installed-package upgrade or public release.
The active 0.11 Tunnel remains unchanged; J01 admission and accepted rollback
are separate release gates.

## Dev.13 upgrade qualification candidate

Dev.13 combines independently pinned rollback provenance and exact signer
checks with the scoped build-tool compatibility fix. Dev.12 (`46a8256`) is the
observed Windows baseline. The same source version identifies Core, Desktop,
NSIS, DEB, and plugin metadata. Hosted provenance for the candidate and
native owner consent are required before owner-host installation.

## Dev.12 source-only package closure candidate (23 November 2026)

This monotonic source revision is stacked on the exact owner Tunnel planner
import-closure fix in PR #558, SHA 889329f69d61e53c44ad6bb33397da67db8bee89.
It aligns Core, unified GUI/NSIS/DEB metadata, Desktop Assembly/FileVersion,
plugin templates, release-train manifest and exact-version tests.
This change alone does not build, install, authorize or publish an artifact.
Only a **newly signed** dev.12 package, accepted by an independent reviewer
and verified at its exact SHA, can be considered for owner-local QA installation.
The signed historic dev.11 package, running services and Tunnel remain unchanged.
J01/Worker consent, live mTLS migration, rollback, and Stable release are OPEN.


## Dev.11 upgrade-source proposal (23 November 2026)

The shared source identity advances Core, Desktop, NSIS, DEB and plugin templates to dev.11. Owner Linux already has dev.10 and must not be reinstalled with a same-version candidate. This proposal derives from tested PR 556 source 8240784705a4e2802a4c70be43e71f4922f52ed0.

Status remains INTEGRATION_CANDIDATE_NOT_FINAL, NoPromote. The new exact-source signed binaries, operator authorization, current-chat grants, service rollback and live cutover require independent validation. Historical Dev.10 evidence below is not transferred to the next SHA.

## Dev.10 source preparation (22 November 2026)

Candidate derived from independently approved/merged universal installer engine, merge commit `194c5e46229704273c465bd5e4d9fbc158b0c5de`. Monotonic dev.10 version aligns Core, desktop, unified NSIS/DEB, package lock and plugin template metadata. This branch remains **INTEGRATION_CANDIDATE_NOT_FINAL**: this source edit is not a built/pinned native artifact, owner-approved installation, positive J01/Signed Worker, live mTLS Cutover, package rollback, stable publication or fleet acceptance. Historical dev.9 evidence below remains scoped to its original source.

## Historical dev.9 checkpoint


## Current candidate checkpoint — 2026-11-22

The unified Linux native+GUI and Windows NSIS source candidate advances from the historical `0.12.0-dev.1` snapshot through source-pinned QA `dev.7` and installed `dev.8` to `0.12.0-dev.9` in the canonical Core, Electron lockfile, plugin templates, desktop version, runtime version and release-train manifest. This is a source-level update with separately testable changes, not a binary relabel. Emad Laptop has an installed Debian package `0.12.0~dev.6`; the new combined candidate must be built from the exact source commit and separately pass `dpkg` monotonicity, owner approval, installation and rollback tests. Status remains `INTEGRATION_CANDIDATE_NOT_FINAL`; publication, installed promotion and auto-update approvals remain false and accepted fleet hosts remain zero. The current dev.8 Preflight recognizes the actual per-profile encrypted six-file Linux capsules, verifies current source integrity and invokes the existing user-local disposable native TestRestore before accepting the scoped backup input. It does not approve live J01, an operational TLS Tunnel cutover, an OS package install or full Core-state rollback. Historical `dev.7` hosted CI and artifacts apply to their exact Git SHA only; dev.8 must be tested independently. Later sections describing `dev.1` preserve historical evidence and are not current release claims.


## Purpose

Create one unified development line for the cross-platform Remote Commander suite. This identity supersedes the local-only `0.11.0-dev.105` preview as the current development candidate; it does not erase or rewrite historical releases, branches, tags, or Commander 2 lineage.
## Owner-accepted private connectivity correction — 2026-11-12

**This is the current 0.12 PRIVATE enrollment architecture and supersedes older release-gate language below where it treated public OAuth/G1 as compulsory for existing private tunnels. Historical G1/J01 research and negative tests remain evidence; they do not become private-connection prerequisites solely because their candidate exists.**

For each distinct **(ChatGPT account, target host)** pair, create **exactly one independent ChatGPT Plugin/App and exactly one unique Secure MCP Tunnel**. No Tunnel ID is shared across accounts or hosts. A new pair normally gets its own Runtime API key; optional reuse of **the same user's own key** across their devices is supported without merging the Plugins/Tunnels or borrowing another person's credentials. Each host runs **one Commander installation** serving its authorized per-pair profiles. All enabled Core, Shell, GUI/Desktop, Browser, Workflow, Plugin and Full Access tools appear under **that pair's same Plugin/Tunnel**; creating separate tunnels for individual subsystems is outside the accepted design.

**No compulsory Keycloak/Auth0/Tailscale Funnel, second OAuth login, public MCP endpoint, or paid identity service** is needed for the normal private Secure MCP Tunnel connection. The V2 OAuth/JWKS/mTLS-protected G1 profile may be developed and qualified separately for an explicitly selected managed/public identity mode; do not silently disable existing protected-mode guards or assert that a healthy tunnel proves ChatGPT human identity. For Full Access, preserve the host owner's effective access policy, native OS privilege limits, GUI consent, audit and independent revocation. Operating-system administrator rights are not conferred by Full Access configuration, a Tunnel or an API key.

**Explicit acceptance:** Account A→PC1, A→Laptop2, B→PC1 means **three distinct ChatGPT Plugins and three distinct Tunnel IDs**, with one Commander installation on PC1. Default to separate Runtime keys; A may reuse its own key on both hosts. Prove per-pair isolation, unshared tunnel identity, complete eligible tool catalog on the one connection, preserved existing enrollments/credential references and reversible updates. Installed G1 alternative admission, native owner consent, source/provenance, package compatibility, rollback and fleet migration require their own positive evidence. **`0.12.0-dev.1` remains NoPromote** until the selected private product acceptance actually passes.

See the canonical `docs/PROJECT_BRAIN.md` record `RC012-PRIVATE-TUNNEL-NO-EXTRA-OAUTH-20261112`, source onboarding `README.md` and `START_HERE.md`, and the separate Commander 2 local product-intent Brain `RemoteCommanderV2/docs/PROJECT_BRAIN.md` (one active authority per project). Documentation changes and source tests are not installed acceptance.


## Owner-accepted stable baseline and expansion path — 2026-11-08

The accepted 0.12.0 target is the **first operational Stable Baseline**: all currently accepted core subsystems integrated from one pinned source with secure G1 authorization, owner-approved J01 GUI, durable same-conversation delivery/ACK, Windows/Linux/Headless installation, rollback and capability-scoped fleet acceptance. Later 0.12.x maintenance and incremental 0.13+ capability releases advance toward **1.0.0**, the major-product maturity target. This target decision does **not** promote today's 0.12.0-dev.1; candidate channel, release flags and publication remain NoPromote until evidence passes.

Large model and agent runtimes (e.g. Colibri, larger Ollama/llama.cpp weights, vLLM, optional Browser/Workflow integrations) are **Control-Center-managed opt-in components**, not compulsory Core downloads. Control Center must expose supported OS/hardware requirements, model/provider/license, artifact identity/hash/signature, disk/network size, permissions and expected impact **before** explicit owner installation. The signed per-host install service must support progress, cancel, resumed verified download, isolated per-profile install, health check, update, uninstall and rollback without mutating other profiles. No Cloud fallback, auto-elevation, silent model download or unconditional public package inclusion. Unqualified candidates remain visible as unavailable/planned, not falsely installable. Maintain one Installer/Optional Products Catalog authority; no parallel updater.

Coordination: this conversation is the overall Commander 1 integration/architecture lead; V1-01 (Security), V1-03 (GUI) and V1-04 (Browser) may proceed in separate delegated conversations, delivering SHA-pinned reviewed deltas to the one-writer canonical V1-00 integration branch. Independent lane QA is not integrated Release acceptance. Commander 2 remains distinct.

## Exact known-fleet coverage gate — 2026-11-08

Five generic fleet labels and the historic `fiveHostsRuntime` flag do **not** suffice for the owner requirement to qualify all known Commander 1 devices. The same authoritative release manifest now includes an eight-connector `fleetCoverage` contract: exact connector IDs, `mappingVerified=false`, empty `acceptedHostIds`, and `bootLoginAndRollbackVerified=false`. A release can pass this additional guard only after each connector is mapped to a real distinct host/profile target, authentic installed acceptance is recorded, the expected and accepted sets agree, and reboot/login plus rollback are verified. This is an admission guard, **not** evidence that all eight are deployed or even separate physical machines; explicit mapping resolves aliases before promoting. The pure verifier validates manifest state but cannot replace signature/issuer and live host evidence checks, which remain independent gate responsibilities. No GUI/RDP or host session changes.

## Live read-only release readiness report — 2026-11-08

Invoke `node tools/verify-v012-publish-readiness.mjs --report` from the exact release root to obtain bounded JSON with the 9 required component receipts, 9 acceptance gate receipts, 8 known connector IDs and missing host mapping/boot-login/rollback status. This reporting mode performs no install, tagging, migration, updater or credential operation and is not a publication authority. At the 0.12.0-dev.1 source snapshot all 9 component manifest `verified` flags are false, 9 acceptance flags are false, 0/8 connector admission receipts have been accepted, and the report correctly returns `manifestEligibilityOnly=false`. These numbers describe release acceptance, **not** completion percentages of independently tested development code.

## Integrated V1-04/V1-05/V1-06/V1-10 convergence — 2026-11-08

This is the single V1-08 integration source receipt, not a declaration of Stable and not a new release policy. All changes are in the **private**, one-writer `integration/v108-dev105-dev23-20261107` Git tree. Keep their exact source SHA and test scope separate:

- **V1-04:** `89f17a1` imported the nine SHA-matched, independent Playwright/Selenium/Commander Browser-Hybrid CLI files from V1-04 `a2dea258`. Owner-local real Playwright Chromium `doctor`, isolated HTTP fill/click/DOM/screenshot `PASS` without personal browser. `9aa9002` applied V1-04 guarded Owner Route and native Browser transfer patch (source `05783ea`, patch SHA256 `7e7ce0d24ef54fd11973d3cf97f53b43258934c6df438a4f595b349e8b8d7caa`). Route/profile 34/34, transfer guard 38/38, regression 34/34, integration 23/23 and native Chromium/Firefox transfer 2/2 `PASS`; these are owned canaries, not current-chat G1/J01 grants or an installed production browser.
- **V1-05/V1-09:** `4308c62` brought V1-05 owner-working-tree preimage into the isolated release base and then applied the SHA-validated `b493913a993b9e2c141dfdcbe2c8a62316681d27104c45a0cfd56eeb0fedd992` safety patch. Preserve durable `prepared.state` dispatch, no blind replay for deferred/uncertain receipts, and retain leased roots pending independent cessation proof. Integrated Workflow 314/314 and multi-profile 12/12 `PASS` (source-scope).
- **Browser test-harness root cause:** `43e9caf` cleared orphaned timeout handles from `Promise.race`; `test:browser-native` now completes with exit 0 (Chrome headless DOM/screenshot, EOF profile cleanup) rather than printing PASS while leaving Node running until the operation deadline.
- **V1-10:** `590b365` embedded existing `installer/products.json` as a Windows .NET 10 Control Center read-only resource and displayed eight `planned` noninstallable add-ons. Fresh Windows isolated QA .NET 10 Release Build `PASS`, 0 warnings and 0 errors; independent Assembly resource read returned 8 exact cards, `defaultAutoInstall=false`. Existing Linux GTK read-only Add-ons page and hash-pinned QA bundle remain in the same release source. Neither GUI is a provider installer nor a fleet acceptance.
- **V1-06:** `3b5d9f1619eaed24dcb4cb59d4fc4acd4bde3b22` imported 30 pristine SHA-matched final V1-06 files and semantically merged four divergent shared files (`package.json`, `async-operations.mjs`, `delivery-store.mjs`, `test/delivery-store.test.mjs`) from V1-06 `af5657a` through `e62b646`. Preserved **both** async `deliveryMode=transport-retry-only` and `originAdmissionId`, recovery of pending signed native handoffs, bound `bindingEpochHash` read filters, `TRANSPORT_RECEIPT` non-deliverable state and explicit transport reclassification without fabricated ACK; both historical and signed-epoch tests retained. Result: V1-06 merge Syntax `check:v1-06 PASS`; `delivery-store`+auth+chat 73/73, native sender/runtime 47/47, async-operations 19/19, async-continuation 4/4, 6 auxiliary Delivery MCP modules 63/63, signed origin 65/65 divided into 4 deterministic name partitions (12+12+36+5; split only to meet 30-second remote command deadline), host bootstrap 3/3, subscriber integration 29/29, and postmerge Workflow 314/314 `PASS`; `git diff --cached --check` `PASS`. An earlier unsplit large Origin command hit the 30s tool ceiling, **not** a test PASS, so the four full-coverage partitions replaced it with independent exit-0 evidence. No source-vs-installed equivalence claimed.
- **V1-04 Stagehand and optional local AI:** `4dfbed13388e69740fca79d11651313725764ea1` forward-ported V1-04 owner commits `e23f171` and `3a9662b` with SHA-verified patch `dcdbe1e6911ae469c9d8ef67daeaeff61ec3570bbb6155ad13b152faae55f83e`. Offline `npm ci --ignore-scripts` added 60 cached dependencies; `tools/browser-hybrid/test.mjs` **7/7 PASS**; isolated Stagehand 4.4 Chromium and independent Playwright loopback smoke **PASS** (4 DOM actions, screenshots, cleanup, no personal session). Exact local `qwen3.5:4b` Ollama Stagehand `observe()` selected a synthetic input which passed deterministic DOM click/fill verification (**PASS**, ~14.6 seconds inference; no cloud model). This is an optional candidate, not fleet installed AI or native GUI owner grant.
- **V1-07 handoff source convergence:** `46ab7db7a913805d8b5b81804dc19aa46738de57` semantically applied exact owner V1-07 `7eaaf2a2c14f9f5fa52df38f53c63f414f4b822c` guarded Windows handoff source SHA256 `44f6142027e3bd69ada2795b6bbc3ae15565f65532926e5342efa8dcc3c1fb78`, with exact SID/owner, SYSTEM explicit profile, config ambiguity, process state and tunnel profile matching controls. Linux source-contract tests 6/6 plus four legitimate Windows-only skips, and four mocked native PowerShell7 suites in isolated Windows QA **55/55 PASS** (7+21+20+7). No SYSTEM process killed, installed route switched or user desktop touched.
- **Full qualification for integrated source:** `npm run check:qualification` and `npm run test:qualification` both finished **exit 0** on exact code HEAD `46ab7db7a913805d8b5b81804dc19aa46738de57`; prior source fixes `8366135` and `d6afc30` amended isolated Browser/HTTP test fixtures to import new modules instead of false module-not-found failures. This attests the source's Linux/portable test matrix only. Native Windows tests above and a .NET 10 read-only Control Center build are separately scoped evidence; installed exact version, G1/J01 and same-original-chat signed display/ACK remain unverified.
- **Gates still OPEN:** Authenticated provider/ChatGPT ingress G1 with approved issuer and revocable per-task grants; J01 actual same-owner native GUI consent and negative tests; signed displayed-to-origin-chat evidence/ACK (a synthetic local Host signature is not a real current-chat ACK); exact installed Windows/Linux/Headless packages with signed artifact provenance; host/profiles mapping and native canary boot/login/rollback then authorized fleet upgrade. `0.12.0-dev.1` remains `NoPromote`; release manifest acceptance bits and `acceptedHostIds` must not be set by source tests.

## Source authority

- Exact recovered base commit: `40256873627780cc7b62359935e43bac5ef856b3` from the owner-local immutable `0.11.0-dev.23` release checkout.
- Current candidate worktree: `integration/v108-dev105-dev23-20261107`; the latest verified implementation checkpoint is `2dc5cf6f899b7d111a520437ad3586b7c67a6bec` (`0.12.0-dev.1`), including the accepted V1-05 integration and V1-08 candidate-version updater fix. The worktree was clean on 2026-11-08 at verification. This is a private QA candidate, not a signed or published release.
- The V1-05 accepted source commit is `110f25ceef30c2058a886c04dc2d0d699c549ec0`; it was integrated into this QA candidate as nine paths (+580/-30).
- Commander 2 / `0.11.0-dev.19` is a separate source lineage. Its capabilities must be selectively reconciled and tested; do not copy its whole repository or merge by directory replacement.
- V1-07 Windows Handoff ownership guard is adopted from accepted upstream commit `20e5577406644e620d7673fe3ae58d749c64a66a` (upstream worktree SHA-256 `922a55a2909cd3f0d933570adf6c8759ffb7cddeb8c80607a2ae2c52a32ee14f`). The V1-08 portable variant keeps `$env:USERPROFILE` as the default instead of the upstream machine-specific path, while preserving SID-qualified Router/Tunnel listener proof, uncertain-state fail-closed behavior and Headless service exclusion. Native mocked listener ownership was verified on Windows (15/15), not a real signed SYSTEM boot/login cutover.
- V1-00 retains sole ownership of canonical Main integration. V1-08 owns release metadata, immutable packaging, updater qualification and staged host migration.

## Integration contract

One canonical repository and one release manifest; native Windows and Linux payloads selected by host capability; shared capability and authorization contracts; reusable upstream browser, GUI, workflow, AI/provider, plugin and installer components where their source/provenance and security contracts pass. Each module owner supplies an accepted source delta and tests; V1-00 coordinates one-writer integration; V1-08 packages the exact frozen tree. Preserve OS-specific adapters and the distinction between STANDARD, FULL_POWER and operational FULL_ACCESS.

## Update policy

The existing updater mechanisms remain version-aware and rollback-capable, but this candidate does not authorize automatic installation. Keep auto-update approval false until signed/provenance-verified artifacts, opt-in channel semantics, host compatibility, protected negative/positive authorization, rollback and owner-approved canary are proven. Do not switch the public GitHub Latest channel to a prerelease. No background self-update or service restart is implied by this metadata.

## Acceptance status

`INTEGRATION_CANDIDATE_NOT_FINAL`; all release acceptance flags remain false. Previously recorded tests apply only to their exact source/test scope. Remaining owner gates include source reconciliation for V1-01 through V1-10, Commander 2 capability integration, exact Windows/Linux package parity, real OAuth/JWKS/client identity, native J01, signed same-chat ACK/grant/revocation, protected V2 listener, original-host boot/login, publisher provenance/signing, and controlled canary/rollback.

## Migration and retirement

Do not delete historical branches, release directories, tags or installed versions while they are active, referenced, dirty, or needed for rollback. Retire only after exact target version/hash is installed, health and permissions verified, rollback proven, and no process or route depends on the old source. Offline hosts remain pending; do not force-disconnect or overwrite them.

## Machine authority

See [release-train-0.12.json](release-train-0.12.json). It is the sole 0.12 release manifest. Update it semantically in place as owner gates close; do not create revision-suffixed competing manifests.


## V1-08 direct-installer version 12 defaults — 2026-11-08

The four direct desktop/server installers for Windows and Linux and their existing installer regression assertions have been changed on this 0.12 development candidate from pinned `v0.10.24` to the intended immutable `v0.12.0` Git ref. There is **no published `v0.12.0` tag** yet: an unqualified default direct install must reject/fail closed rather than silently install an older version. Explicit exact-commit source selection remains available for controlled QA and recovery. No installed fleet profile, GUI input permission, rollback evidence, public release or automatic update was changed.

Scope: 5 files, 11 additions / 11 removals; source bytes/readback verified, no unrelated changes. Linux `test/installer-check.mjs`, `bash -n` for both Linux scripts, `git diff --check`, release train + SemVer tests 6/6 PASS, and updater monotonic 1 PASS/7 Windows-only SKIP. Separate Windows QA on the same pre-edit file hashes demonstrated native installer contract PASS, Windows PowerShell parsing and Windows updater monotonic 8/8 PASS. These are scoped contracts, not 0.12 native installed product acceptance.

Verification snapshot for commit `2dc5cf6f`: Linux updater/installer contract 50 tests (46 PASS, 4 platform SKIP), capability/GUI tests 129/129 PASS, release-distribution/security 9/9 PASS; all were source-level/fixture acceptance, not live Windows/Server/fleet installation. `docs/release-train-0.12.json` remains `INTEGRATION_CANDIDATE_NOT_FINAL` with publication, autoupdate and installed promotion false; public `v0.12.0` tag absent on 2026-11-08. Operational FULL_ACCESS / mouse and keyboard per-user consent remains OPEN.

**Windows direct-compiler fail-closed repair:** `installer/RemoteCommander.iss` now errors at preprocessing if exact package version, source commit, or source ref are not provided by the build script; previously, direct ISCC invocations silently fell back to 0.10.18 development metadata. `installer/build-setup.ps1` rejects `-VersionOverride` that differs from `package.json`, preventing a newer build from being labeled as an older release. The historical 0.10.26 identity regression now checks version-scoped installer defaults without changing the historical unsigned-Preview policy. Focused Linux source QA: 24/24 unified-installer tests PASS and 6 PASS/1 Windows-only SKIP on historical release identity. No native Windows ISCC compile, signed package, installed fleet, or public 0.12 acceptance is claimed.

**Exact-head V1-08 QA closure (2026-11-08, NoPromote):** executable source HEAD `7a73b611c3a4e7514cc2044b0fde66c7e7034bf0`; native Linux `npm run check:qualification` exit 0 (op `30ff460d-86f9-4fcf-a605-caa4ca5d1084`), `npm run test:qualification` exit 0 (op `d3f723f6-2b8f-4965-ae18-6fb7212c5984`), `npm run audit` exit 0 with `SECURITY_AUDIT_PASS` (op `da00ff52-6052-4dbf-a82d-9c0c96768d22`). Native Windows QA on the exact two source-file SHA-256 values rejected all 3 missing Inno ISCC identities (op `2ecbd5a8-d595-4371-bfa9-c2047a3e74a5`) and rejected spoofed `-VersionOverride 0.10.18` (op `4918737e-30a1-4768-96f8-a9cfc041a995`); both temporary test roots were hash-gated and cleaned. Linux single-file QA artifact `outputs/one-install/v108-dev105-dev23-20261107/Remote-Commander-Linux-Setup-NOPROMOTE.run`, size 14743 bytes, SHA-256 `5400c93c55619d1b5fefda2307b0ff3370b8aae7d05400d53148c09ac1902730`, checksum and plan-only PASS; it is an ONLINE BOOTSTRAP, not an offline complete suite. The product catalog still marks Linux GTK Control Center unavailable and Browser conditional; all-product installation is NOT proven. Exact GitHub tag `v0.12.0` absent and release manifest still marks `publishApproved=false`, `autoupdateApproved=false`, `installedPromotionApproved=false`. These scoped PASS results do not establish G1/J01 signed-chat grants, native real-user mouse/keyboard, Windows/Linux/Server install, boot/login, multi-profile canary or fleet rollout.

**Native exact-source package qualification — 2026-11-08 (NoPromote).** On Emad PC Windows, a clean QA checkout of `f338f6cf019cbcc4a1ef7d0dabd0890c58b8012d` was reconstructed from a verified dev23 base and SHA-256-verified incremental Git bundle, without changing the installed/routed Commander. A full Git source bundle (2,364,186 bytes, SHA-256 `9ea34b8fe5bf856fec143f7100f7dc166f08091915b41f4aeae6fbed10378b70`) was embedded into a native Inno Setup package. Native exact-source Windows checks: installer/release 20/20 PASS, updater monotonic 8/8 PASS, owner handoff 6/6 PASS, capability/profile 23/23 PASS, updater contracts 38 PASS / 7 Windows-inapplicable SKIP, security audit PASS. Whole Windows `check:qualification` **TIMED OUT** after 240 s without final PASS; it is an open Windows acceptance gate. A standalone unbundled Browser QA Setup (37,917,756 bytes, SHA-256 `2ae36a66416e6b55929b3b249dd75e2a3a6fa770834cb05f3a6c02c9482d93d7`) compiled and its 116,279,488-byte Desktop EXE matched source SHA-256 `ef87ca00c00a192cd155cc036eafe578925c75b8b9472741b8072f5b84ee7956`. That redundant no-Browser QA Setup was retired after evidence verification.

**Windows Browser-bundled QA artifact:** `C:\Users\Aa.Emad\AppData\Local\Temp\rc-v108-windows-exact-qa-20261108\windows-with-browser-qa\Remote-Commander-Setup-v0.12.0-dev.1-with-browser-NOPROMOTE.exe`; 173,579,278 bytes; SHA-256 `ea664d38420a0af3c021908dc1f40bb4bff0e3dc12ee557b106569c6189d60eb`. Native Inno checksum test PASS. The extracted embedded Browser dependency, version **0.8.1**, has exactly 136,253,505 bytes and SHA-256 `dcf4c5bc5d0ca8788f803e469246512af3745c81f578411dbabf6ce2a97feca2`; the embedded Core bundle matches its source SHA-256 byte-for-byte. Innoextract reported 9 nonfatal timestamp warnings; no zero-warning claim. This QA Setup is **NotSigned**, NoPromote and not installed on any live host; the Browser remains an independently versioned dependency, not a signed new v12 Browser release. Hash-verified duplicate extracted payloads and tools were removed (178,974,715 bytes), while the single Browser-bundled QA Setup was retained.

**Linux isolated fresh-config canary:** The same exact source commit `f338f6c` was cloned into a new, user-local, noncanonical QA installation with an existing SHA/provenance-verified tunnel binary. A first test run completed source configuration and `check:qualification`/`test:qualification` but failed audit because the local transport clone of a shallow source omitted historical `.git/shallow` boundaries. The five verified upstream boundary commits were reconciled in the **QA clone only**, without rewriting source history, and `security-audit` subsequently PASS. Re-running the actual `install.sh` completed with exit 0, `INSTALL_PASS`, `Mode: FULL_POWER`, exact commit, and full source check/test/audit PASS (operation `4ce906e8-9be2-4caf-9bb7-a8be337de7c2`). No server process, autostart, named profile enrollment or live GUI input was activated; the production Linux route SHA-256 remained `f67ffdd36361312dce80c160abdf5bf63c4d51d2fab4dcb8cb5991ffb04ae2a7` throughout. After verifying its ownership and exact source, the 106,775,683-byte disposable Linux installation was removed. This is **isolated new-install acceptance**, NOT original-host operational admission or five-host rollout.

**Release boundary after these QA passes:** public immutable `v0.12.0` tag remains absent; `docs/release-train-0.12.json` is still `INTEGRATION_CANDIDATE_NOT_FINAL`, with publish, autoupdate and installed promotion all false. Real G1 authentication, J01 owner-mediated input approval/revocation, multi-account/full product coverage (notably Linux GTK Control Center), Windows/Server live install, protected rollback and fleet auto-update remain OPEN. Do not promote this unsigned QA build or copy GUI rights across other users' sessions.

**V1-08 v0.12 release workflow fail-closed gate (2026-11-08):** The existing GitHub `.github/workflows/release-sync.yml` had immutable tag/assets and Sigstore checks but no release-train admission check before accepting the tag or issuing `gh release create --draft`. An exact V1-08 helper `tools/verify-v012-publish-readiness.mjs` is now called twice (before release identity acceptance and immediately before Draft creation) only for version family `0.12.*`. It denies the current `0.12.0-dev.1` and any `v0.12.0` tagged source whose canonical manifest is still NoPromote. A future accepted `0.12.0` must have exact version/tag binding, release channel, all nine required components verified, all nine acceptance gates true including auth/GUI, rollback, signing/provenance and five-host runtime, all three publication/update/install approvals true, and public-acceptance metadata consistent. A synthetic in-process fully-approved fixture is a *contract test only*, not a real approval. Actual CI identity Bash with a synthetic annotated `v0.12.0` tag and the real NoPromote manifest failed closed; previous historical `v0.10.25` post-tag skip behavior and release asset contracts remained passing. Operations `decb07c4-e6dc-4c03-9489-04ad774d3de4` 3/3 PASS, `db2c4c12-86b5-4395-b0ed-287ddfcb1c98` 12 PASS /1 Windows-only SKIP, security audit `e6e1c350-7113-46e0-926a-d60d1fadf74a` PASS; CLI current-manifest denial PASS. No public tag, GitHub push, Draft, live updater, installed profile or owner input rights were changed. This gate is local candidate source until V1-00 integrates/publishes it.

**V1-08 Windows Server 0.12 development canary version routing (2026-11-08):** Both `server-install-windows.ps1` and its hosted `.github/workflows/server-install-canary.yml` previously recognized only `0.11.0-dev.*` as a SHA-pinned development candidate and hard-coded `docs/release-train-0.11.json`. This would wrongly direct `0.12.0-dev.1` toward the production allowlist or reject the staged package. The version-scoped resolver now accepts only the exact `0.11.0-dev.N` or `0.12.0-dev.N` train patterns, derives the matching `docs/release-train-0.<minor>.json`, and enforces matching train/version, development NoPromote status and all-false component/acceptance/installation/publication flags. Unrecognized development versions are denied. Linux `test/installer-check.mjs`, 13/13 focused component/release tests, Bash syntax and CI YAML parse passed (operations `a09fd3c6-b0c1-4d79-aad0-687444dd5ab6`, `b897422f-a69c-4e5e-a4f0-84c0654b814d`). These are source/contract tests; the native hosted Windows Server prerequisite-bootstrap/install and any elevation were NOT executed or accepted. Public release, auto-update and G1/J01 remain blocked. Native Windows server installer PowerShell parser and train-selection fixture: 3 accepted development patterns / 6 rejected version cases PASS (op 0c8c4894-4b8d-41e3-8d4b-2c09b33fef57), Installer native Windows 13/13 PASS (op 8b2f9dcf-aa8c-4781-8441-0cacb7023595). Linux full check:qualification exit 0 (op 7364a118-6fe8-48aa-ba90-f63983561adc) and full test:qualification exit 0 (op aa814170-383d-432e-b968-2e0e298382a0) on implementation commit 7b0dd6dd0c1abf054875bd8bbbb0314dee01593c. PR path filters in both release-sync and server-canary workflows now cover the canonical 0.11/0.12 train manifests; release-sync also covers the new publication policy helper and its regression tests. Focused workflow/installer regressions and both YAML parsers PASS (ops ca8acdda-0c81-4107-9952-73a9fa5136d1, 5525acc2-d75e-4e03-a279-e9a81b7ab7f2). This is source-level coverage, not a hosted CI run or live server admission.

Next: reconcile the exact candidate with V1-00 accepted authenticated source and owner deltas; prove G1/J01/same-chat grant+revoke, full Windows/Linux/headless product/GUI coverage, signed/provenance-verified installer and real protected native canary+rollback. After acceptance, publish immutable v0.12.0 and stage per-host/per-profile automatic updates with readback. Full Power does not supersede OS Administrator/root, SID/UID session bindings or owner consent.


## V1-06 worker-bound receipt and revocation-aware ACK — 2026-11-08 (NoPromote)

Candidate: branch `integration/v012-core-20261108`, parent HEAD `1cb09fd2545602b859f74c5abb0b911f566ef6de`. The V1-06 worker-bound delivery/ACK source delta and V1-05 workflow-scope integration remain uncommitted in this isolated integration worktree, preserving V1-00's explicit no-commit/no-push gate; no upstream is configured. The current working tree has 17 modified files across source, regressions and the active release/identity records. No package version or release-manifest approval flag changed. No push, install, service restart or promotion occurred.

- The original Host execution receipt now requires the exact enrolled worker tuple: `workerId`, `workerKeyId`, `workerGrantRevision`.
- `DeliveryStore` persists the tuple only when paired with a verified-origin receipt hash; malformed, missing or unbound worker identity is rejected.
- Signed presentation protocol v2 binds the worker tuple and uses a distinct signed domain/schema. Legacy pre-identity rows retain protocol v1; a v1 proof cannot ACK a worker-bound v2 result.
- V2 ACK requires the Host-only `assertWorkerIdentityCurrent` callback. It must verify the current V1-07 durable registration, exact key and grant revision, owner binding, expiry and revocation. Runtime composition fails closed if the callback is not wired. This check does not grant execution authority; V1-01 owner authorization remains separate.
- `WorkflowStore.call` now derives a frozen `workflowScope` from the same active root lease and canonical project root: `workflowId`, `stepId`, `operationId`, `rootFingerprint`, workflow `revision`, deterministic `leaseId`, and `fencingToken`. It persists the scope in the durable step and receipt, returns it in operation metadata, and passes it as the fourth internal Host-dispatch argument. `server-v0.3` exposes it as `ctx.workflowOperation`; pre/post dispatch checks recompute the root fingerprint and lease ID against the live lease row. When one-writer-per-root is explicitly disabled, no lease-bound scope is emitted.
- This scope is currently a local durable workflow binding, not a Host-signed execution receipt. The V1-06 origin publisher and presentation claims still bind the worker tuple only; the production Host signer must consume and sign the exact `workflowScope` before it can be treated as a cross-layer receipt.
- The callback is exercised with synthetic fixtures for active, revoked/regranted, missing-check and expiry-during-check cases. No production registry callback or Host issuer is configured.

**Verification on this candidate:**

- V1-06 syntax/origin/delivery: `check:v1-06` exit 0 (operation `7e9d8ad2-82fc-453a-a1a1-41ec0f5ffd3e`); signed-origin suite **68/68 PASS** (operation `becba845-6e15-426e-8620-72ad1a6efb2f`); complete delivery suite **220/220 PASS** (operation `8b70feaf-8a99-479d-b34c-8fc85b4d75ee`). Final V1-06 presentation, Host runtime, runtime-rotation and signed-chat tests **62/62 PASS** (operation `d6ce1235-060d-4d9c-9c69-43b0aeda60a5`).
- **V1-06 natural-exit regression — 2026-11-09:** In `test/async-signed-origin.test.mjs`, the stalled-issuer test's `Promise.race` retained an uncancelled 14.5s sleep after successful worker completion, making Node remain alive after all assertions. Replaced only that bound with the already-existing timer-cleaning `boundedTestWait`; existing worker-identity fixture changes are preserved. The **unforced** `node --test test/async-signed-origin.test.mjs` finished **65/65 PASS**, exit 0, 20.26s, durable operation `7cab86ce-1cf6-4401-bae3-44461d620598`; full `npm run test:v1-06-origin` **68/68 PASS** (20.09s), `npm run test:v1-06-delivery` **220/220 PASS** (3.75s) and `npm run audit` `SECURITY_AUDIT_PASS` (33,815,499 Git-history bytes) as one completed `term-35` command, exit 0. `git diff --check` PASS. These are exact local source assertions, not installed/current-ChatGPT authenticated ACK, fleet proof or Stable release approval. COS installed app/extension remain matching stable 2.1.50; the 2.1.51 changelog is development source, not an available stable installer, so no update was forced.
- Workflow-scope focused tests **42/42 PASS** (operation `6cb47688-3a19-43bc-975b-ef840dc41b38`); complete workflow suite **468/468 PASS**, zero skips (operation `951fdfed-3391-4e6d-8bf5-5300b90d1a62`).
- Current full qualification after the workflow-scope change: `npm run check:qualification` **186/186 PASS** (operation `546d37a9-b49a-475c-8b60-61e18b6a4071`); `npm run test:qualification` **207/207 PASS** (operation `53ad4c52-f26f-4bea-bedf-3ba1bc93e8a6`). `npm run audit` returned `SECURITY_AUDIT_PASS` over 33,798,055 Git-history bytes (operation `dc025289-52c5-44a4-ad12-efdbeb77467c`). `git diff --check` PASS. The audit covers Git history; it does not certify uncommitted files or production providers.
- The separate V1-05 feature worktree was inspected read-only: focused WorkflowStore/process-containment/multi-profile/workflow-tools tests **58 PASS / 3 Windows-only skips / 0 failures** (operation `b6c21086-6294-4bf7-87c9-cea5da900a83`), `git diff --check` PASS, and `npm run audit` returned `SECURITY_AUDIT_PASS` (operation `21d14bb4-09d0-4fcc-ad6b-8cfd1e869368`). That branch remains dirty and unintegrated; its broader process-containment/reconciliation delta was not merged.

**Still OPEN:** The current 0.12 source now derives and persists the exact workflow scope and passes it to Host dispatch, but the V1-06 signed original execution receipt does not yet bind those fields. The root-lease SQLite table still has no dedicated `lease_id` or `root_fingerprint` columns; these are deterministic hashes derived from the active lease row and canonical root and persisted in the workflow step/receipt. V1-05's broader process-containment and proof-based reconciliation implementation remains in a separate dirty worktree and requires selective integration; do not merge its entire branch because it overlaps V1-01/V1-07 worker-identity code and older package/release work. V1-07/Host must provide the production read-only worker-current/revocation callback and signed origin issuer; V1-01/J01 must provide real current-chat owner consent and authenticated ingress. Paired-host ACK, revoke/regrant, reconnect, replay and restart acceptance, installed runtime, canary/rollback and fleet promotion remain OPEN.

Release train remains `INTEGRATION_CANDIDATE_NOT_FINAL`; publication, autoupdate and installed promotion approvals remain false. No install, service restart, production worker enrollment, historical outbox replay, public tag or fleet mutation occurred.


## RC012-V102-TIER-RECHECK-20261109 — three-tier runtime forward-port into canonical integration (NoPromote)

The configured/effective access-tier guard, host-token rechecks, and hybrid G1 Keycloak/Auth0-broker source adapter are committed in the sole canonical integration branch as `7c6c0e8ffa468c8b66f8718fdb386843277d408b` (`44 files`, `1173 insertions`, `161 deletions`). The configured FULL_POWER → FULL_ACCESS ceiling regression was first restored as parent commit `1a890ab8de2e3758097fa98b6eee9b5af4d55ef6`. Focused three-tier/V102/worker/HTTP: 60 pass / 4 platform skips / 0 fail. Focused OAuth/G1/V1-01/V1-07/native owner-session/tunnel/worker-grant/HTTP: 109/109 pass. Dedicated hybrid OAuth: 26/26 pass. V1-02 runtime/worker: 62/62 pass. `npm run check:v1-02` and `npm run test:v1-01-worker-grants` exit 0; syntax and diff check PASS.

A full `check:qualification` attempt was terminated by the durable operation's 30-second limit after partial progress (test 252); no full-suite PASS is claimed. `test:qualification` was not run. Post-commit, two follow-on worktree edits appeared in `tools/run-bounded-test-script.mjs` and `test/ci-test-concurrency.test.mjs`; they were preserved and excluded from commit `7c6c0e8`. Their latest focused test run: 20 pass, 3 platform skips, 0 fail; syntax and `git diff --check` PASS. The local installed service remains 0.11.0-dev.23; no fleet installation or release promotion occurred. The protected V2 ingress is still not connected to `server-v0.3.mjs`. Production OAuth issuer/JWKS, server mTLS certificate/private key, native owner/session and consent providers, and device/tunnel/key attestors are not configured. Manifest stays `INTEGRATION_CANDIDATE_NOT_FINAL`; all acceptance/publication/update/install approvals remain false.

**Hybrid G1 identity decision:** use Keycloak as the single Commander OAuth/OIDC issuer; federate Auth0 as an upstream OIDC identity provider inside Keycloak. Commander accepts only Keycloak-issued access tokens. Auth0-issued upstream tokens are not a second trusted issuer and must not appear in the MCP resource's `authorization_servers` metadata. This avoids multi-issuer mix-up risk at the shared ChatGPT callback. Configure Keycloak Authorization Code + PKCE S256, the exact Commander audience, HTTPS issuer/JWKS, and an explicitly pinned access-token `typ` (`at+jwt` preferred; Keycloak's documented default is `JWT`). Create the `commander.workflow` client scope, mark `Include in OpenID Provider Metadata`, assign it to the Commander client, and add an Audience protocol mapper for the exact Commander resource URI.

Source-only update: the JWKS verifier now accepts the operator-pinned `at+jwt` or `JWT` type, validates exact resource audience in string or bounded unique array form, and normalizes the verified audience for downstream checks. Provider preflight validates/returns the selected token type. New `src/v2-oauth-provider-discovery.mjs` performs pinned Keycloak OIDC discovery with HTTPS-only transport, redirect rejection, a 64 KiB body cap, bounded timeout, exact issuer and PKCE S256 checks, then builds the pinned JWKS verifier. Standard `check` and `test` scripts now include these files. Focused OAuth/G1/V1-01/V1-07/native owner-session/grant/tunnel/HTTP tests: **109/109 PASS**, 0 skipped, 0 failed; dedicated hybrid OAuth tests **26/26 PASS**; V1-02 runtime/worker qualification **62/62 PASS**; `npm run check:v1-02` **PASS**, including `SECURITY_AUDIT_PASS` over 34,424,660 Git-history bytes; `npm run test:v1-01-worker-grants` exit 0; syntax and `git diff --check`: PASS.

Production setup remains BLOCKED: no Keycloak runtime, Auth0 tenant/client details, public HTTPS issuer hostname, protected upstream client secret, server mTLS certificate/private key or native owner-consent provider is configured. Read-only checks found no Keycloak/PostgreSQL/reverse-proxy/tunnel stack on the inspected server hosts; the existing Secure MCP Tunnel is documented as private/testing, not a public identity endpoint. No production service/profile/fleet/release changes occurred. The full qualification run from the preceding tier-forward-port still timed out and is not a PASS. Release remains `INTEGRATION_CANDIDATE_NOT_FINAL`.

**Next gate:** establish the public HTTPS identity hostname and secret store, configure the Keycloak realm/client plus Auth0 upstream OIDC connection, then verify live discovery/JWKS and real access tokens. Only afterward wire the trusted Host bootstrap and staged direct-mTLS listener; retain NoPromote until end-to-end and owner-consent acceptance.


## 2026-11-10 — exact-head release qualification continuation (NoPromote)

Exact candidate source: `integration/v012-final-acceptance`, HEAD `0a1f6cf6f2e8ffd505eedb5a11dcd7daf6617243`, tracking `origin/integration/v012-unsigned-approval-20261110`. Draft PR [#449](https://github.com/GOD13emad/ChatGPTRemoteCommander/pull/449) remains open and mergeable. It has no submitted reviews or inline review threads. No merge, release tag, public publication, automatic-update enablement or installed fleet mutation occurred.

**Exact-head hosted evidence:**
- CI: Windows and Ubuntu jobs both completed SUCCESS on this exact SHA.
- Server Install Canary: clean Linux container and Windows Server bootstrap both completed SUCCESS on this exact SHA.
- Release Sync: Windows Setup and Linux single-file Bootstrap builds both completed SUCCESS. Exact QA outputs from run `42796767361` (source SHA `0a1f6cf6f2e8ffd505eedb5a11dcd7daf6617243`): Windows Setup payload 177,996,189 bytes, SHA-256 `b31fc7d75a17f5d0f14be14abb513b196b1d8692339e36927b19b2952c3be247`, final Authenticode status `NotSigned`, GitHub artifact ID `13753792114` (ZIP digest `f06de7ec1d1a51136d1cf2089d09db19f4d08446f84d58bf036a67e588aa6732`); Linux Bootstrap 16,511 bytes, SHA-256 `cb6e3a178b4a87ed9a6e66635808fbb917702b1ad1903943830bf9888dd356b7`, payload SHA-256 `9a8b6f2e0d9aa3054bb0ec24b97c86d01387bcd41d0af542c7a1cdf9eb95a67`, GitHub artifact ID `13753651961` (ZIP digest `e371ff72cd90429d45c581e4a6508dbc6c2cc8a92e3b4395044384503338ce56`). The Browser dependency is v0.8.1 and `NotSigned`. These are temporary QA artifacts for `0.12.0-dev.1`, not v0.12.0 Stable release assets or GitHub attestations. The publish job was SKIPPED for the pull request under NoPromote; no published release artifact is implied.
- R170 Linux real promotion/rollback and R173 Windows real promotion/rollback were intentionally SKIPPED by the pre-v1.0 policy. SKIPPED is not PASS and supplies no installed rollback receipt.
- R157 isolated Windows candidate-first updater: still IN PROGRESS at the time of this checkpoint; only the pinned native Job Object runner build/verification and exact-head private-state preflight had completed successfully.

**Local exact-checkout evidence:** `node test/security-audit.mjs` exit 0, `SECURITY_AUDIT_PASS`, 62,913,932 Git-history bytes scanned, no detected secret-key/tunnel-id/private-key/bearer/GitHub-token/tracked-local-config/developer-path finding. `git diff --check` exit 0. Read-only `node tools/verify-v012-publish-readiness.mjs --report` reports 0/9 verified components, 0/9 verified acceptance gates and 0/8 accepted known connectors, with external evidence required. This is intentionally a fail-closed release-evidence report; source/CI PASS must not set manifest acceptance bits or host receipts.

**Read-only connected-host inventory:** 7 of 8 expected Commander connectors responded; all seven report installed Core `0.11.0-dev.23`, capability tier `FULL_POWER`, and `disabledCapabilities=[]`. None reports the 0.12 candidate as installed or a `FULL_ACCESS` tier. `Saeid_PC` is unreachable because its tunnel-client has not been seen for 300 seconds. Read-only native OS-token checks further show: Windows `Emad_Server` and `Server_Amirreza` run with enabled Administrators SID and High Mandatory integrity; `Emad_PC_Ultimate` and `Server_103` have the Administrators SID marked deny-only and no High Mandatory integrity. Linux `Emad_PC_LIte`, `Emad_Labtop` and `MMZ_Labtop` run as UID 1000 (not root) and belong to the `sudo` group; group membership alone does not prove a usable sudo policy, and no sudo command or elevation prompt was invoked. This inventory is observation only; no host, profile, service, GUI, tunnel or permission was changed. It is not eight-host acceptance and does not prove FULL_ACCESS broker enrollment, same-owner GUI consent, broker persistence or rollback.

**Root-cause fixes included in the candidate:** exact checkout-scoped Git safe-directory handling for root-owned Linux QA and security history scanning; smoke/concurrency temporary fixtures moved outside root-owned source checkout; worker-provider test fixture isolated into a disposable temporary project. The resulting exact-head Windows/Ubuntu CI and both Server Install Canary jobs now pass. Earlier failed attempts remain historical evidence and are not rewritten as PASS.

**Release blockers remain:** production G1/J01 authenticated same-chat authorization and same-owner GUI consent; multi-user permission and three-tier FULL_ACCESS/broker acceptance; all-product Windows/Linux/headless builds and native Control Center/Browser acceptance; stable install roots; protected installed rollback; per-host boot/login and eight-connector mapping/receipts; signing or independently approved artifact provenance. Keep all existing hosts on their current installation until each exact candidate has an authorized reversible canary, health readback and rollback proof. Keep manifest status `INTEGRATION_CANDIDATE_NOT_FINAL`, all acceptance flags false, `acceptedHostIds=[]`, and publication/autoupdate/installed-promotion approvals false.

**Next action:** finish R157 and inspect its exact result; then continue only with independently provable acceptance work. Do not promote, merge the Draft, create `v0.12.0`, or enable fleet updates while the external evidence gates remain open.


## Dev.39 source identity and native server qualification corrections (28 November 2026) — NoPromote

The dev.39 release train retains development, draft, no-promotion and native-owner-admission gates. It carries the exact signed Worker 120-second enrollment TTL fix from integration PR #660. Seven source identities were normalized in PR #661; subsequent clean-server Windows and Linux bootstrap CI both exposed two further stale version fields in the Windows dashboard project (Version, FileVersion and AssemblyVersion), found in the exact-head source audit. This revision aligns those metadata fields to dev.39 / 0.12.0.39. It does not authorize release, automatic update, Full Access or live Tunnel cutover; new exact-head CI, independent installer/rollback provenance, native owner consent, installed positive Worker registration and protected Main Route acceptance remain required.
