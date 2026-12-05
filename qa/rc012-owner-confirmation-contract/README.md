# Issue #704 — detached owner-confirmation contract QA (NoPromote)

**Status: source-only adversarial fixture, not an accepted owner-authentication design.**

This directory deliberately contains **no** production imports, enrollment service, grant
issuer, OS UI, credential access, live Worker, host installation or grant mutation. It
models only the *cryptographic verifier side* of a hypothetical device-local owner
confirmation after **separate, independently accepted secure enrollment**.

## Run

    node --test qa/rc012-owner-confirmation-contract/owner-challenge-verifier.test.mjs

Uses Node built-in crypto/node:test only (Node >= 22), generates test-only Ed25519
keys in memory, no network/credential/logind/GUI calls. Synthetic acceptance proves
**only** that a pinned test key signed exact canonical challenge bytes and an in-memory
simulated nonce ledger accepted one use. It does **not** prove human review or any real
owner consent; no signed Worker authority is granted.

## Bound fields and red cases

The signature covers an unambiguous canonical JSON with issuer, short-lived one-time
nonce, trusted enrollment key ID, owner and device IDs, host, profile, exact chat
principal, capability/policy/operation digests, revocation epoch and validity window.
The verifier rejects changed scope/account/device/route, replay, stale epoch, invalid
key/signature, noncanonical/duplicate fields, expired/future/long-lived challenge,
absent protected-review enrollment assurance and unavailable atomic nonce consumption.
Five additional adversarial regressions verify that an observed revocation epoch,
operation-policy or enrollment-key drift during the asynchronous nonce-consumption
window, an expired challenge, or an unavailable *fresh post-consumption authority
read* fails closed. A recheck callback must read current protected state rather
than echoing stale request/initial snapshots.

## **Unimplemented authoritative prerequisites (block deployment)**

1. A distinct owner-controlled and **trusted transaction confirmation display** must
   show the exact intended scope to the human (including target device/account and
   non-wildcard operations), and that property must be independently attested during
   secure enrollment. A generic FIDO2 presence/UV bit or same-host X11/Wayland GUI
   click does **not** prove the human inspected this operation. The
   EXTERNAL_PROTECTED_DISPLAY_ATTESTED marker is *only* test data; never accept it
   from the request, unprotected database, or from the controlled host itself.
2. Production must verify the actual authenticator's protocol (such as WebAuthn
   RP ID, origin, flags, challenge, sign counter/backup policy, device attestation if
   required). This fixture uses raw Ed25519 to **simulate** a protected device and is
   **not** a WebAuthn or CTAP verifier.
3. Trusted enrollment/expected scope/time must be read from authoritative protected
   state, not caller objects. Nonce consumption must be **durable and atomic** across
   processes and restarts, atomically compare the live enrollment epoch/policy
   against the signed challenge **inside the nonce-consumption transaction**,
   and independently read current trust after consumption. Re-reading alone
   cannot guarantee atomicity or prevent revocation between check and grant.
   The test Set and fresh-state callback are in-memory simulations only.
   Crash/reboot, persistence and multi-host CAS are **NOT RUN**.
4. Positive real device consent, live ChatGPT account/tunnel principal, existing
   WorkerIdentityAuthority, short-lived signed Worker lease, renewal/revocation,
   reinstall/rollback and independent human security review are **NOT RUN**. Do not
   integrate this verifier into the main authentication path based on these tests.

Primary references: [W3C WebAuthn Level 3](https://www.w3.org/TR/webauthn-3/),
[FIDO Metadata Statement / transaction confirmation displays](https://fidoalliance.org/specs/mds/fido-metadata-statement-v3.1-ps-20250521.html),
[polkit architecture](https://polkit.pages.freedesktop.org/polkit/polkit.8.html),
and [Chromium X11 threat model](https://chromium.googlesource.com/chromium/src/+/main/docs/security/x11-threat-model.md).

**Release status: PRIVATE / SOURCE_ONLY / NO_MERGE / NO_INSTALL / NO_PROMOTE.**
