# RC012 phone Passkey -> J01 P-256 credential cryptographic bridge

Status: **source-only / no live enrollment / no Full Access / no install / no merge without review**.

The owner completed a **separate, temporary localhost phone WebAuthn registration and
authentication check** on Linux Emad Laptop on 2026-12-05; that check returned
registered=true, phase=auth-verified and grantIssued=false.
It was intentionally short-lived, deleted from the host, and is **not** a J01
credential or proof of its device class.

This isolated module demonstrates a verified webauthn.create response with
**ES256 P-256, UP+UV, exact RP ID, HTTPS origin, nonce and 90-second freshness**.
It extracts an SPKI public key compatible with the *existing*
src/gui-j01-webauthn-verifier.mjs, then exercises the exact J01
webauthn.get challenge/signature/replay logic with a synthetic
test-only P-256 key. It uses official @simplewebauthn/server@14.1.0 and
the isolated npm lockfile; it never loads private OS/ChatGPT credentials,
contacts real users, asks for a phone PIN or alters Commander.

## Local verification

    cd qa/rc012-phone-j01-credential
    npm ci --ignore-scripts --no-audit --no-fund
    npm test

The 14 fixture tests cover positive none-attestation registration and exact J01
signature interoperability; forged challenge, wrong origin, wrong RP hash,
missing UP/UV, unsupported key algorithm, malformed CBOR, mismatched credential
IDs, schema and expiry, plus one-time nonce replay. Tests use *synthetic P-256
keys*, not a real phone credential or an authorized owner grant.

## Mandatory independent blockers (NOT implemented here)

1. Human-reviewed initial enrollment with **OS-protected independent authority**
   must authenticate the real owner/host/account and pin a public credential
   outside the compromised same-UID remote agent. Attestation:none cannot
   prove a specific physical phone/hardware or physical user attendance.
2. Run an HTTPS RP on an independently trusted host origin. A WebAuthn passkey
   bound to the short-lived http://localhost test cannot be silently reused.
3. For each J01 operation, show the **exact operation/scope/host/chat** on a
   separately trusted *phone* UI (not Linux X11 or an ordinary Wayland prompt).
   Require a fresh webauthn.get with UV on the protected trusted origin; its
   challenge must be bound to the canonical J01 operation and approved
   independently. A generic Bluetooth/QR presence flag alone is insufficient.
4. Implement a privileged, authoritative, crash-safe nonce/credential-counter
   journal with atomic revocation/epoch and current owner-seat scope checks;
   integrate with existing J01 + Signed Worker, not a second authority.
5. Owner-attended restore/rollback of native DEB/NSIS on each host and an
   independently qualified security/rights review still gate fleet promotion.

**No production source is modified or imported by default.** Do not interpret
CRYPTO_VERIFIED_NO_OWNER_ENROLLMENT as authorization or deploy the test keys.
The existing Linux X11 and Wayland native-consent fail-closed paths stay intact.

References:
- https://www.w3.org/TR/2026/REC-webauthn-3-20260825/
- https://simplewebauthn.dev/docs/packages/server
- https://developers.google.com/identity/passkeys/use-cases