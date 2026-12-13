# Core 0.12 — owner-local FULL_POWER development (dev.54)

This path supports developing all local Core tools before production
Tunnel/J01/Worker cutover. It uses the host owner's already-authorized
FULL_POWER configuration.

- Linux non-root only, HTTP host must be 127.0.0.1.
- Explicit owner-pinned config opt-in: "ownerLocalDevelopmentIpc": {"enabled": true}, in the OS-owner-controlled configuration file. Ambient REMOTE_COMMANDER_OWNER_LOCAL_DEV_IPC is no longer an authorization source and cannot enable the socket.
- Unix socket: /run/user/<uid>/rc012-owner-dev-<profile>.sock.
- Same-UID private socket permissions 0600, private user runtime directory.
- Calls use normal Core tools/list and tools/call: schema/capability/OS-token
  gates remain. Mutating tool calls need unique requestId values.
- Privileged legacy TCP /mcp stays quarantined (403).
- No public/Tunnel endpoint, OS elevation, worker auto-grant, signer override,
  native owner impersonation or fleet promotion.
- Normal stop removes only its own inode-checked socket. Crash restart
  recovers only an already-dead same-UID Unix socket.
- Self-contained real Linux host acceptance:
  tools/qa-owner-local-full-power-dev-linux.sh.
  It launches a disposable Core and verifies the real tool catalog,
  system_status, a benign run_shell, and TCP denial.

## Owner-directed standalone architecture (2026-12-14)

No phone, Bluetooth, external FIDO device or second computer is a required
dependency for the local product. Prefer existing OS-native, owner-scoped
mechanisms and a single revocable standing authorization where valid. Keep
local preview, explicitly enrolled local development access, remote access
and privileged trust changes distinct. A remote outage must not be reported
as denial of the unprivileged local preview. Existing native authorization,
artifact checks, OS-token restrictions and rollback remain enforced.
Windows remote policy is separate from local access; Linux remote owner
confirmation remains unqualified. No new authority is conferred by this
document or the read-only UI.

### Native GUI sandbox packaging

Linux dev.147 sandbox acceptance used the exact Electron profile with
a root-owned executable and the kernel user-namespace sandbox enabled.
The next candidate stages that same profile as a Debian conffile at
`/etc/apparmor.d/remote-commander-unified`. The package deliberately
does not import Electron maintainer hooks or load policies during build.
The source-pinned native configure hook loads only the qualified stock
profile on an active AppArmor host, preserving administrator overrides,
disabled/complain markers and alternate dpkg roots. Missing prerequisites
or modified conffiles report a deferred state; actual parser failures are
not masked. The hook never starts a service, changes sysctls or reloads
global policy. Actual install, downgrade and removal remain separate QA
gates. No generated local override is created or removed; existing admin
policy is retained on remove and kernel state reconciled by native OS policy
management. The package does not forcibly unload policy from running apps.

This is a LOCAL developer transport, not proof that the production Core is
cut over. Production requires authenticated signed/revocable Worker policy,
release checks and real first-host acceptance before fleet migration.
