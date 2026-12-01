#!/usr/bin/env python3
"""Deterministic, non-installing Linux GTK Control Center QA preview bundle.

This builder NEVER writes to an installed Commander, XDG directory or host
configuration. A successful archive build is NOT native GUI or release approval.
"""
import argparse
import hashlib
import json
import os
import re
import stat
import subprocess
import sys
import time
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = (
    "desktop/linux-control-center/control_center.py",
    "desktop/linux-control-center/dashboard_ui.py",
    "desktop/linux-control-center/notion_panel.py",
    "installer/products.json",
)
LAUNCHER = """#!/bin/sh
set -eu
HERE=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd -P)
exec /usr/bin/python3 -B "$HERE/control_center.py" "$@"
"""


def checked_git(*args):
    result = subprocess.run(
        ["git", "-C", str(ROOT), *args],
        capture_output=True, text=True, timeout=12, check=True,
    )
    return result.stdout.strip()


def checked_native_preview_output(output: Path) -> tuple[Path, int]:
    # Bind every ancestor from the fixed root through descriptor-relative opens.
    # Reject symlinks in any path component (including intermediate parents),
    # and keep the exact final directory open throughout creation and fsync.
    if (not output.is_absolute() or output.name in ("", ".", "..")
            or ".." in output.parts or chr(0) in str(output)):
        raise ValueError("OUTPUT_PATH_UNTRUSTED")
    parent = output.parent
    dir_flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC
    directory_fd = None
    try:
        directory_fd = os.open("/", dir_flags)
        for component in parent.parts[1:]:
            child_fd = os.open(component, dir_flags, dir_fd=directory_fd)
            os.close(directory_fd)
            directory_fd = child_fd
        opened = os.fstat(directory_fd)
        current = os.stat(parent, follow_symlinks=False)
        if (not stat.S_ISDIR(opened.st_mode)
                or (opened.st_dev, opened.st_ino) != (current.st_dev, current.st_ino)
                or os.path.realpath(f"/proc/self/fd/{directory_fd}") != str(parent)):
            raise ValueError("OUTPUT_DIRECTORY_CHANGED")
        pinned = directory_fd
        directory_fd = None
        return output, pinned
    except OSError as exc:
        raise ValueError("OUTPUT_DIRECTORY_MISSING_OR_SYMLINK") from exc
    finally:
        if directory_fd is not None:
            os.close(directory_fd)


def pack(output: Path):
    version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    stable_semver = re.fullmatch(r"\d+\.\d+\.\d+", version)
    dev_semver = re.fullmatch(r"0\.(11|12)\.0-(?:dev|rc)\.[1-9][0-9]*", version)
    if dev_semver:
        release_train_path = ROOT / f"docs/release-train-0.{dev_semver.group(1)}.json"
        if not release_train_path.is_file():
            raise ValueError("INVALID_SOURCE_VERSION")
        release_train = json.loads(release_train_path.read_text(encoding="utf-8"))
        if (
            release_train.get("sourceVersion") != version
            or release_train.get("status") != "INTEGRATION_CANDIDATE_NOT_FINAL"
            or release_train.get("channel") != "development"
            or release_train.get("isStable") is not False
            or release_train.get("publishApproved") is not False
            or release_train.get("autoupdateApproved") is not False
            or release_train.get("installedPromotionApproved") is not False
        ):
            raise ValueError("UNACCEPTED_DEV_RELEASE_TRAIN")
    elif not stable_semver:
        raise ValueError("INVALID_SOURCE_VERSION")
    # A QA artifact claiming an immutable HEAD cannot silently contain uncommitted
    # source, lifecycle or manifest bytes. Unrelated owner files remain untouched.
    exact_inputs = list(SOURCES) + [
        "tools/build-linux-control-center-preview.py",
        "tools/manage-linux-control-center-qa.py",
        "package.json",
        str(release_train_path.relative_to(ROOT)) if dev_semver else "package.json",
    ]
    if checked_git("status", "--porcelain", "--", *exact_inputs):
        raise ValueError("UNCOMMITTED_BUNDLE_INPUTS")
    commit = checked_git("rev-parse", "HEAD^{commit}")
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("INVALID_SOURCE_COMMIT")
    # Only historical commit time: no wall-clock timestamp in artifact bytes.
    epoch = max(315532800, int(checked_git("show", "-s", "--format=%ct", "HEAD")))
    timestamp = time.gmtime(epoch)[:6]
    prefix = f"Remote-Commander-Control-Center-Linux-v{version}-preview/"
    entries = {}
    for src in SOURCES:
        path = ROOT / src
        info = path.lstat()
        if not stat.S_ISREG(info.st_mode) or info.st_size > 1024 * 1024:
            raise ValueError("UNSAFE_SOURCE_FILE " + src)
        entries[Path(src).name] = path.read_bytes()
    entries["manage-userlocal.py"] = (ROOT / "tools/manage-linux-control-center-qa.py").read_bytes()
    entries["run-control-center.sh"] = LAUNCHER.encode("utf-8")
    entries["README.txt"] = (
        f"Remote Commander Linux Control Center v{version} (QA SOURCE PREVIEW)\n"
        f"Exact repository source commit: {commit}\n"
        "This is a portable read-only preview, NOT a public Linux installer.\n"
        "Optional QA lifecycle (explicit consent): python3 manage-userlocal.py --install --ack-qa-only\n"
        "After QA: python3 manage-userlocal.py --uninstall --ack-qa-only\n"
        "Interrupted QA rename recovery: python3 manage-userlocal.py --recover --ack-qa-only\n"
        "Rollback previous QA slot: python3 manage-userlocal.py --rollback --ack-qa-only\n"
        "No service, desktop entry, credential, profile, system file or auto-update is installed.\n"
        "Run: sh ./run-control-center.sh --audit (no native GUI required).\n"
        "For manual GTK4/Adwaita testing: sh ./run-control-center.sh\n"
        "Requirements: Linux, /usr/bin/python3, PyGObject, GTK4 and libadwaita.\n"
        "The Notion panel requires independent owner opt-in and the separately qualified Core.\n"
        "Never claim authenticated GUI control or native release acceptance from archive checks.\n"
    ).encode("utf-8")
    manifest = {
        "schema": 1,
        "product": "remote-commander-linux-control-center-qa-preview",
        "version": version,
        "sourceCommit": commit,
        "installationPerformed": False,
        "nativeGuiAccepted": False,
        "files": {name: hashlib.sha256(raw).hexdigest()
                  for name, raw in sorted(entries.items())},
    }
    entries["MANIFEST.json"] = (json.dumps(manifest, sort_keys=True, indent=2) + "\n").encode("utf-8")
    entries["SHA256SUMS.txt"] = "".join(
        f"{hashlib.sha256(raw).hexdigest()}  {name}\n"
        for name, raw in sorted(entries.items())
    ).encode("utf-8")
    output, directory_fd = checked_native_preview_output(output)
    try:
        # Open the leaf relative to the already pinned directory, not the
        # caller's path. Exclusive creation forbids replacement or overwrite.
        try:
            fd = os.open(output.name, os.O_RDWR | os.O_CREAT | os.O_EXCL
                         | os.O_NOFOLLOW | os.O_CLOEXEC,
                         0o600, dir_fd=directory_fd)
        except FileExistsError as exc:
            raise ValueError("OUTPUT_EXISTS_OR_IS_SYMLINK") from exc
        with os.fdopen(fd, "w+b") as stream:
            with zipfile.ZipFile(stream, "w", compression=zipfile.ZIP_DEFLATED,
                                 compresslevel=9) as dest:
                for name, raw in sorted(entries.items()):
                    info = zipfile.ZipInfo(prefix + name, date_time=timestamp)
                    info.compress_type = zipfile.ZIP_DEFLATED
                    info.external_attr = (0o755 if name.endswith(".sh") else 0o644) << 16
                    info.create_system = 3
                    dest.writestr(info, raw, compress_type=zipfile.ZIP_DEFLATED,
                                  compresslevel=9)
            stream.flush()
            os.fsync(stream.fileno())
            stream.seek(0)
            digest = hashlib.sha256(stream.read()).hexdigest()
            actual = os.fstat(stream.fileno())
            current = os.stat(output.name, dir_fd=directory_fd, follow_symlinks=False)
            if (actual.st_dev, actual.st_ino) != (current.st_dev, current.st_ino):
                raise ValueError("OUTPUT_FILE_CHANGED")
        parent_now = os.fstat(directory_fd)
        parent_actual = output.parent.lstat()
        if (parent_now.st_dev, parent_now.st_ino) != (parent_actual.st_dev,
                                                     parent_actual.st_ino):
            raise ValueError("OUTPUT_DIRECTORY_CHANGED")
    finally:
        os.close(directory_fd)
    print(
        f"LINUX_CONTROL_CENTER_QA_BUNDLE_PASS version={version} commit={commit}"
        f" members={len(entries)} sha256={digest}"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        pack(Path(os.path.abspath(args.output)))
    except (OSError, ValueError, subprocess.CalledProcessError, subprocess.TimeoutExpired) as e:
        print("LINUX_CONTROL_CENTER_QA_BUNDLE_FAIL " + str(e), file=sys.stderr)
        sys.exit(2)
