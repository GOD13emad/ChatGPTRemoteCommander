#!/bin/sh
# Only the OS package manager may configure the installed, exact RC profile.
# No live policy changes at build time, no service starts, no global reload.
set -eu
[ "${1:-}" = configure ] || exit 0
[ "${DPKG_MAINTSCRIPT_PACKAGE:-}" = chatgpt-remote-commander ] || exit 1
[ "$(/usr/bin/id -u)" = 0 ] || exit 1
# An alternate dpkg root must not alter the running host kernel.
case "${DPKG_ROOT:-}" in ''|/) ;; *) exit 0;; esac
profile=/etc/apparmor.d/remote-commander-unified
exe='/opt/Remote Commander/remote-commander-unified'
defer() { printf '%s\n' "RC012_APPARMOR_DEFERRED_$1"; exit 0; }
# Respect explicit administrator choices, including dangling marker links.
for marker in /etc/apparmor.d/disable/remote-commander-unified /etc/apparmor.d/force-complain/remote-commander-unified; do
    if [ -e "$marker" ] || [ -L "$marker" ]; then defer ADMIN_POLICY; fi
done
[ -x /usr/bin/aa-enabled ] && [ -x /usr/sbin/apparmor_parser ] || defer OS_HELPER_UNAVAILABLE
/usr/bin/aa-enabled --quiet 2>/dev/null || defer OS_POLICY_UNAVAILABLE
# Only the previously qualified stock profile and root-controlled attachment
# may be loaded automatically. Local conffile changes remain admin-owned.
for entry in /etc /etc/apparmor.d /opt '/opt/Remote Commander' "$profile" "$exe"; do
    [ -e "$entry" ] && [ ! -L "$entry" ] || defer PATH_UNAVAILABLE
    [ "$(/usr/bin/stat -c %u:%g "$entry")" = 0:0 ] || defer PATH_OWNER
    mode=$(/usr/bin/stat -c %a "$entry")
    if [ "$((0$mode & 022))" -ne 0 ]; then
        printf '%s\n' "RC012_APPARMOR_UNSAFE_FIXED_PATH $entry mode=$mode"
        defer PATH_WRITABLE
    fi
done
[ -f "$profile" ] && [ -f "$exe" ] && [ -x "$exe" ] || defer PATH_TYPE
# Do not interpret an administrator's nonempty local policy or follow its
# aliases. The native administrator remains responsible for loading it.
local_policy=/etc/apparmor.d/local/remote-commander-unified
if [ -e "$local_policy" ] || [ -L "$local_policy" ]; then
    [ ! -L "$local_policy" ] && [ -f "$local_policy" ] && [ ! -s "$local_policy" ] || defer ADMIN_LOCAL_POLICY
    [ ! -L /etc/apparmor.d/local ] && [ "$(/usr/bin/stat -c %u:%g /etc/apparmor.d/local)" = 0:0 ] || defer ADMIN_LOCAL_POLICY
    mode=$(/usr/bin/stat -c %a /etc/apparmor.d/local)
    [ "$((0$mode & 022))" -eq 0 ] || defer ADMIN_LOCAL_POLICY
    [ "$(/usr/bin/stat -c %u:%g "$local_policy")" = 0:0 ] || defer ADMIN_LOCAL_POLICY
    mode=$(/usr/bin/stat -c %a "$local_policy")
    [ "$((0$mode & 022))" -eq 0 ] || defer ADMIN_LOCAL_POLICY
fi
[ "$(/usr/bin/sha256sum "$profile" | /usr/bin/cut -d ' ' -f 1)" = 855c0a71685d3cb4cee174f0c103491672af9eb712cfc7e99cbdee3ba594ff72 ] || defer ADMIN_CONFFILE
# Load only this file, without clearing the global cache or restarting AppArmor.
# Failure is not a successful configured state on an active AppArmor host.
/usr/sbin/apparmor_parser -r -T -K "$profile"
printf '%s\n' RC012_APPARMOR_PROFILE_CONFIGURED
