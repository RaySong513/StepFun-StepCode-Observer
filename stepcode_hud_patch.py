#!/usr/bin/env python3
"""Install or remove the StepThesis Observer HUD in StepCode 1.1.1."""

import argparse
import base64
import copy
import hashlib
import json
import os
import plistlib
import re
import shutil
import stat
import struct
import subprocess
import sys
import tempfile
import time
from pathlib import Path


PATCH_VERSION = "0.3.2"
STEPCODE_VERSION = "1.1.1"
BEGIN_MARKER = "// ===== STEPCODE_ANTIGRAVITY_OBSERVER_BEGIN ====="
END_MARKER = "// ===== STEPCODE_ANTIGRAVITY_OBSERVER_END ====="
OLD_BEGIN_MARKER = "// ===== STEPSEIS_OBSERVER_BEGIN ====="
EXPECTED_MAIN_SHA256 = "9f1f008066282c48a6634adbfefa25466f6f79e370148f64feb8ae815440ee69"
EXPECTED_PRELOAD_SHA256 = "d7d34bc9aa19c656825aa9ae0d4421b519e0bdc2d9b35d3e3b6e51fd15437ea5"
BACKUP_NAME = ".stepcode-antigravity-observer-backup"


class PatchError(Exception):
    pass


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def parse_asar(data):
    if len(data) < 16:
        raise PatchError("app.asar is too small")
    header_buf_len = struct.unpack_from("<I", data, 4)[0]
    if header_buf_len > len(data) - 8:
        raise PatchError("app.asar header extends beyond the archive")
    header_buf = data[8:8 + header_buf_len]
    if len(header_buf) < 8:
        raise PatchError("app.asar header is truncated")
    payload_size = struct.unpack_from("<I", header_buf, 0)[0]
    json_len = struct.unpack_from("<I", header_buf, 4)[0]
    if payload_size != len(header_buf) - 4 or 8 + json_len > len(header_buf):
        raise PatchError("app.asar header pickle is invalid")
    try:
        header = json.loads(header_buf[8:8 + json_len].decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise PatchError("app.asar header is not valid JSON") from exc
    if not isinstance(header, dict) or not isinstance(header.get("files"), dict):
        raise PatchError("app.asar root header is invalid")
    return header, 8 + header_buf_len


def iter_file_entries(node, prefix=()):
    for name, entry in node.get("files", {}).items():
        path = "/".join(prefix + (name,))
        if "files" in entry:
            yield from iter_file_entries(entry, prefix + (name,))
        elif "link" in entry:
            raise PatchError(f"Unsupported ASAR link: {path}")
        else:
            yield path, entry


def extract_asar(data):
    header, data_start = parse_asar(data)
    files = {}
    for path, entry in iter_file_entries(header):
        if entry.get("unpacked"):
            raise PatchError(f"Unsupported unpacked ASAR file: {path}")
        offset = int(entry["offset"])
        size = int(entry["size"])
        start = data_start + offset
        if start < 0 or start + size > len(data):
            raise PatchError(f"ASAR file extends beyond the archive: {path}")
        files[path] = data[start:start + size]
    return header, files


def update_integrity(entry, content):
    integrity = entry.get("integrity")
    if not isinstance(integrity, dict):
        return
    block_size = int(integrity.get("blockSize", 4194304))
    if block_size <= 0:
        raise PatchError("Invalid ASAR integrity block size")
    integrity["algorithm"] = "SHA256"
    integrity["hash"] = sha256(content)
    integrity["blocks"] = [
        sha256(content[index:index + block_size])
        for index in range(0, len(content), block_size)
    ] or [sha256(b"")]


def serialize_asar(header, files):
    header = copy.deepcopy(header)
    parts = []
    offset = 0
    for path, entry in iter_file_entries(header):
        if path not in files:
            raise PatchError(f"Missing ASAR file while packing: {path}")
        content = files[path]
        entry["size"] = len(content)
        entry["offset"] = str(offset)
        update_integrity(entry, content)
        parts.append(content)
        offset += len(content)
    json_bytes = json.dumps(header, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    payload = struct.pack("<I", len(json_bytes)) + json_bytes
    payload += b"\0" * (-len(payload) % 4)
    header_buf = struct.pack("<I", len(payload)) + payload
    size_buf = struct.pack("<II", 4, len(header_buf))
    return size_buf + header_buf + b"".join(parts)


def inject_asar(data, main_inject, preload_inject, verify_hashes=True):
    header, files = extract_asar(data)
    main = files["dist/main.js"]
    preload = files["dist/preload.cjs"]
    if OLD_BEGIN_MARKER.encode() in main or OLD_BEGIN_MARKER.encode() in preload:
        raise PatchError(
            "Existing StepThesis Observer HUD patch detected; uninstall it before installing this port"
        )
    if verify_hashes:
        if sha256(main) != EXPECTED_MAIN_SHA256:
            raise PatchError("StepCode main.js does not match the supported 1.1.1 build")
        if sha256(preload) != EXPECTED_PRELOAD_SHA256:
            raise PatchError("StepCode preload.cjs does not match the supported 1.1.1 build")
    if BEGIN_MARKER.encode() in main or BEGIN_MARKER.encode() in preload:
        raise PatchError("StepThesis Observer markers already exist; use uninstall first")
    if BEGIN_MARKER not in main_inject or END_MARKER not in main_inject:
        raise PatchError("main inject payload is missing markers")
    if BEGIN_MARKER not in preload_inject or END_MARKER not in preload_inject:
        raise PatchError("preload inject payload is missing markers")
    # Register inside StepCode's own IPC setup to reuse its window and origin checks.
    anchor = b"function installDesktopIpc(options) {"
    if main.count(anchor) != 1:
        raise PatchError("Could not locate StepCode desktop IPC setup")
    patched_main = main.replace(anchor, anchor + b"\n" + main_inject.encode("utf-8") + b"\n", 1)
    patched_preload = (
        preload.rstrip(b"\r\n")
        + b"\n\n"
        + preload_inject.encode("utf-8")
        + b"\n"
    )
    files["dist/main.js"] = patched_main
    files["dist/preload.cjs"] = patched_preload
    patched = serialize_asar(header, files)
    _, verified = extract_asar(patched)
    if BEGIN_MARKER.encode() not in verified["dist/main.js"]:
        raise PatchError("main.js injection verification failed")
    if BEGIN_MARKER.encode() not in verified["dist/preload.cjs"]:
        raise PatchError("preload.cjs injection verification failed")
    return patched, {
        "main_size": len(patched_main),
        "preload_size": len(patched_preload),
        "main_sha256": sha256(patched_main),
        "preload_sha256": sha256(patched_preload),
        "asar_sha256": sha256(patched),
    }


def asar_integrity_hash(data):
    # Electron seals the exact JSON bytes in the header pickle.
    parse_asar(data)
    length = struct.unpack_from("<I", data, 12)[0]
    return sha256(data[16:16 + length])


def patch_plist(info_bytes, asar_bytes):
    try:
        plist = plistlib.loads(info_bytes)
    except plistlib.InvalidFileException as exc:
        raise PatchError("Info.plist is invalid") from exc
    integrity = plist.get("ElectronAsarIntegrity", {}).get("Resources/app.asar")
    if not isinstance(integrity, dict):
        raise PatchError("Info.plist does not contain the expected ASAR integrity entry")
    integrity["hash"] = asar_integrity_hash(asar_bytes)
    return plistlib.dumps(plist, fmt=plistlib.FMT_XML, sort_keys=False)


def validate_javascript(main_bytes, preload_bytes):
    node = shutil.which("node")
    if not node:
        return False, "node not found; JavaScript syntax check skipped"
    with tempfile.TemporaryDirectory(prefix="stepseis-hud-") as directory:
        main_path = Path(directory) / "main.mjs"
        preload_path = Path(directory) / "preload.cjs"
        main_path.write_bytes(main_bytes)
        preload_path.write_bytes(preload_bytes)
        for path in (main_path, preload_path):
            result = subprocess.run(
                [node, "--check", str(path)],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                timeout=30,
            )
            if result.returncode != 0:
                raise PatchError(f"JavaScript syntax check failed for {path.name}:\n{result.stderr.strip()}")
    return True, "node --check passed for main and preload"


def app_paths(app):
    app = Path(app).expanduser().resolve()
    contents = app / "Contents"
    resources = contents / "Resources"
    return {
        "app": app,
        "contents": contents,
        "resources": resources,
        "asar": resources / "app.asar",
        "info": contents / "Info.plist",
        "executable": contents / "MacOS" / "StepCode",
        "signature": contents / "_CodeSignature",
        "backup": resources / BACKUP_NAME,
    }


def read_app_version(paths):
    try:
        with paths["info"].open("rb") as handle:
            plist = plistlib.load(handle)
    except (OSError, plistlib.InvalidFileException) as exc:
        raise PatchError(f"Could not read Info.plist: {exc}") from exc
    return str(plist.get("CFBundleShortVersionString", ""))


def is_app_running():
    if sys.platform != "darwin":
        return False
    result = subprocess.run(
        ["pgrep", "-x", "StepCode"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return result.returncode == 0


def data_url(path, mime):
    return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode("ascii")


def build_assets(root):
    frame_keys = ("idle", "eat", "grin", "xd", "wait")
    frames = {key: data_url(root / "stepfun" / f"{key}.png", "image/png") for key in frame_keys}
    names = [f"{name}_{event}" for name in ("boing", "nya", "duck")
             for event in ("press", "release")]
    sounds = {
        name: base64.b64encode((root / "assets" / "sounds" / f"{name}.wav").read_bytes()).decode("ascii")
        for name in [*names, "combo_chime"]
    }
    return {"frames": frames, "sounds": sounds}


def build_preload_inject(root):
    payload = root / "payload"
    vendor = (root / "vendor" / "preload_hud.js").read_text(encoding="utf-8")
    compat = (payload / "compat.inject.cjs").read_text(encoding="utf-8")

    def include(match):
        return (payload / match.group(1)).read_text(encoding="utf-8").rstrip()

    vendor = re.sub(r"/\*@include ([a-z.]+)\*/", include, vendor)
    assets = build_assets(root)
    compat = compat.replace(
        "/*__STEPCODE_NEKO_ASSETS__*/",
        json.dumps(assets, ensure_ascii=False, separators=(",", ":")),
        1,
    )
    return BEGIN_MARKER + "\n" + compat + "\n" + vendor + "\n" + END_MARKER + "\n"


def load_payloads():
    root = Path(__file__).resolve().parent
    try:
        return (
            (root / "payload" / "main.inject.js").read_text(encoding="utf-8"),
            build_preload_inject(root),
        )
    except OSError as exc:
        raise PatchError(f"Could not read HUD payload: {exc}") from exc


def atomic_write(path, data, mode=0o644):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(prefix=path.name + ".", dir=str(path.parent))
    try:
        with os.fdopen(descriptor, "wb") as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(temporary, mode)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def create_backup(paths, original_asar, original_info, metadata):
    backup = paths["backup"]
    if backup.exists():
        raise PatchError(f"Backup already exists: {backup}")
    backup.mkdir(mode=0o700)
    atomic_write(backup / "app.asar", original_asar, 0o600)
    atomic_write(backup / "Info.plist", original_info, 0o600)
    executable_mode = stat.S_IMODE(paths["executable"].stat().st_mode)
    atomic_write(backup / "StepCode", paths["executable"].read_bytes(), 0o600)
    if paths["signature"].exists():
        shutil.copytree(paths["signature"], backup / "_CodeSignature")
    metadata.update({
        "original_asar_sha256": sha256(original_asar),
        "original_info_sha256": sha256(original_info),
        "original_executable_sha256": sha256(paths["executable"].read_bytes()),
        "original_executable_mode": executable_mode,
        "installed_at": time.time(),
    })
    atomic_write(
        backup / "metadata.json",
        json.dumps(metadata, ensure_ascii=False, indent=2).encode("utf-8"),
        0o600,
    )


def restore_backup_files(paths):
    backup = paths["backup"]
    atomic_write(paths["asar"], (backup / "app.asar").read_bytes(), 0o644)
    atomic_write(paths["info"], (backup / "Info.plist").read_bytes(), 0o644)
    if (backup / "StepCode").exists():
        mode = paths["executable"].stat().st_mode & 0o777
        atomic_write(paths["executable"], (backup / "StepCode").read_bytes(), mode)
    if paths["signature"].exists():
        shutil.rmtree(paths["signature"])
    if (backup / "_CodeSignature").exists():
        shutil.copytree(backup / "_CodeSignature", paths["signature"])


def get_entitlements(app):
    result = subprocess.run(
        ["codesign", "-d", "--entitlements", ":-", str(app)],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=30,
    )
    if result.returncode != 0 or not result.stdout:
        raise PatchError("Could not read StepCode code-signing entitlements")
    return result.stdout


def resign_app(app, entitlements):
    with tempfile.NamedTemporaryFile(prefix="stepseis-entitlements-", suffix=".plist", delete=False) as handle:
        handle.write(entitlements)
        entitlement_path = handle.name
    try:
        subprocess.run(
            ["codesign", "--force", "--sign", "-", "--entitlements", entitlement_path, str(app)],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=180,
            check=True,
        )
        subprocess.run(
            ["codesign", "--verify", "--deep", "--strict", str(app)],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=180,
            check=True,
        )
    except subprocess.CalledProcessError as exc:
        raise PatchError(f"Ad-hoc code signing failed: {exc.stderr.strip()}") from exc
    finally:
        os.unlink(entitlement_path)


def prepare_patch(paths):
    if read_app_version(paths) != STEPCODE_VERSION:
        raise PatchError(f"This patch supports StepCode {STEPCODE_VERSION} only")
    original_asar = paths["asar"].read_bytes()
    original_info = paths["info"].read_bytes()
    main_inject, preload_inject = load_payloads()
    patched_asar, metadata = inject_asar(original_asar, main_inject, preload_inject)
    patched_info = patch_plist(original_info, patched_asar)
    _, patched_files = extract_asar(patched_asar)
    javascript_ok, javascript_message = validate_javascript(
        patched_files["dist/main.js"], patched_files["dist/preload.cjs"]
    )
    return original_asar, original_info, patched_asar, patched_info, metadata, javascript_ok, javascript_message


def install(app, resign=True):
    paths = app_paths(app)
    if is_app_running():
        raise PatchError("StepCode is running. Quit StepCode completely before installing the HUD patch.")
    if paths["backup"].exists():
        raise PatchError(f"A patch backup already exists: {paths['backup']}")
    original_asar, original_info, patched_asar, patched_info, metadata, javascript_ok, javascript_message = prepare_patch(paths)
    entitlements = get_entitlements(paths["app"]) if resign and sys.platform == "darwin" else None
    create_backup(paths, original_asar, original_info, {
        "patch_version": PATCH_VERSION,
        "stepcode_version": STEPCODE_VERSION,
        **metadata,
    })
    try:
        atomic_write(paths["asar"], patched_asar, 0o644)
        atomic_write(paths["info"], patched_info, 0o644)
        if entitlements is not None:
            resign_app(paths["app"], entitlements)
    except Exception as exc:
        restore_backup_files(paths)
        raise PatchError(f"Installation failed and was rolled back: {exc}") from exc
    print(f"Installed StepThesis Observer HUD {PATCH_VERSION} into {paths['app']}")
    print(f"Backup: {paths['backup']}")
    print(f"New app.asar SHA-256: {sha256(patched_asar)}")
    print(f"JavaScript syntax: {'OK' if javascript_ok else 'SKIPPED'} ({javascript_message})")
    if entitlements is not None:
        print("Code signature: ad-hoc re-signed with preserved entitlements")


def uninstall(app):
    paths = app_paths(app)
    if is_app_running():
        raise PatchError("StepCode is running. Quit StepCode completely before uninstalling the HUD patch.")
    backup = paths["backup"]
    if not backup.exists():
        raise PatchError(f"No StepThesis Observer backup found at {backup}")
    metadata = json.loads((backup / "metadata.json").read_text(encoding="utf-8"))
    restore_dir = None
    moved_backup = None
    try:
        restore_backup_files(paths)
        if sha256(paths["asar"].read_bytes()) != metadata["original_asar_sha256"]:
            raise PatchError("Restored app.asar hash does not match the backup")
        if sha256(paths["info"].read_bytes()) != metadata["original_info_sha256"]:
            raise PatchError("Restored Info.plist hash does not match the backup")
        if sha256(paths["executable"].read_bytes()) != metadata["original_executable_sha256"]:
            raise PatchError("Restored StepCode executable hash does not match the backup")
        restore_dir = Path(tempfile.mkdtemp(prefix=".stepseis-observer-restore-", dir=str(paths["app"].parent)))
        moved_backup = restore_dir / "backup"
        backup.rename(moved_backup)
        if sys.platform == "darwin":
            subprocess.run(
                ["codesign", "--verify", "--deep", "--strict", str(paths["app"])],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                timeout=180,
                check=True,
            )
    except Exception as exc:
        if moved_backup is not None and moved_backup.exists() and not backup.exists():
            moved_backup.rename(backup)
        if restore_dir is not None and restore_dir.exists():
            shutil.rmtree(restore_dir)
        raise PatchError(f"Uninstall failed; backup kept at {backup}: {exc}") from exc
    if restore_dir is not None:
        shutil.rmtree(restore_dir)
    print(f"Removed StepThesis Observer HUD and restored {paths['app']}")


def check(app):
    paths = app_paths(app)
    version = read_app_version(paths)
    print(f"StepCode version: {version}")
    print(f"Backup present: {paths['backup'].exists()}")
    try:
        _, files = extract_asar(paths["asar"].read_bytes())
        main_patched = BEGIN_MARKER.encode() in files["dist/main.js"]
        preload_patched = BEGIN_MARKER.encode() in files["dist/preload.cjs"]
        legacy_patched = OLD_BEGIN_MARKER.encode() in files["dist/main.js"] or OLD_BEGIN_MARKER.encode() in files["dist/preload.cjs"]
        print(f"HUD markers: main={main_patched}, preload={preload_patched}, legacy={legacy_patched}")
        with paths["info"].open("rb") as handle:
            plist = plistlib.load(handle)
        expected_hash = plist.get("ElectronAsarIntegrity", {}).get("Resources/app.asar", {}).get("hash")
        print(f"ASAR integrity hash matches: {expected_hash == asar_integrity_hash(paths['asar'].read_bytes())}")
    except Exception as exc:
        print(f"ASAR check failed: {exc}")
    if sys.platform == "darwin":
        result = subprocess.run(
            ["codesign", "--verify", "--deep", "--strict", str(paths["app"])],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        print(f"Code signature valid: {result.returncode == 0}")
        if result.returncode != 0 and result.stderr.strip():
            print(result.stderr.strip())


def dry_run(app):
    paths = app_paths(app)
    original_asar, _, patched_asar, _, metadata, javascript_ok, javascript_message = prepare_patch(paths)
    print(f"Supported app: {paths['app']}")
    print(f"Original app.asar SHA-256: {sha256(original_asar)}")
    print(f"Patched app.asar SHA-256: {sha256(patched_asar)}")
    print(f"Patched sizes: main={metadata['main_size']}, preload={metadata['preload_size']}")
    print(f"JavaScript syntax: {'OK' if javascript_ok else 'SKIPPED'} ({javascript_message})")
    print("Dry run only; no files were changed.")


def main(argv=None):
    parser = argparse.ArgumentParser(description="Patch StepCode 1.1.1 with the StepThesis Observer HUD")
    parser.add_argument("command", choices=["install", "uninstall", "check", "dry-run"])
    parser.add_argument("--app", default="/Applications/StepCode.app", help="Path to StepCode.app")
    parser.add_argument("--no-resign", action="store_false", dest="resign", help="Do not ad-hoc re-sign after patching")
    args = parser.parse_args(argv)
    try:
        if args.command == "install":
            install(args.app, resign=args.resign)
        elif args.command == "uninstall":
            uninstall(args.app)
        elif args.command == "check":
            check(args.app)
        else:
            dry_run(args.app)
    except (PatchError, OSError, json.JSONDecodeError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
