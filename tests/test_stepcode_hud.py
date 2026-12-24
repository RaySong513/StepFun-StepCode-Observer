import base64
import struct
import importlib.util
import shutil
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "stepcode_hud_patch.py"
SPEC = importlib.util.spec_from_file_location("stepcode_hud_patch", SCRIPT)
patch = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(patch)


class AssetTests(unittest.TestCase):
    def test_release_assets(self):
        assets = patch.build_assets(ROOT)
        self.assertEqual(set(assets["frames"]), {"idle", "eat", "grin", "xd", "wait"})
        for source in assets["frames"].values():
            self.assertTrue(source.startswith("data:image/png;base64,"))
            png = base64.b64decode(source.split(",")[1])
            self.assertEqual(struct.unpack_from(">II", png, 16), (540, 540))
            offset = 8
            while offset < len(png):
                length, kind = struct.unpack_from(">I4s", png, offset)
                self.assertNotIn(kind, (b"eXIf", b"zTXt", b"iTXt", b"tEXt"))
                offset += length + 12
        sounds = {f"{name}_{event}" for name in ("boing", "nya", "duck")
                  for event in ("press", "release")}
        self.assertEqual(set(assets["sounds"]), sounds | {"combo_chime"})


class TransformTests(unittest.TestCase):
    def test_vendor_is_rewired_for_stepcode(self):
        main, preload = patch.load_payloads()
        self.assertIn(patch.BEGIN_MARKER, main)
        self.assertIn(patch.BEGIN_MARKER, preload)
        self.assertNotIn("require('electron')", preload)
        self.assertIn("createStepCodeNekoIpc(import_electron.ipcRenderer", preload)
        self.assertNotIn("/*@include", preload)
        self.assertIn(".st-track", preload)
        self.assertIn("function pollSession()", preload)
        for name in ("renderThoughtBubbleContent", "spawnParticles", "handleCharacterLeftClick",
                     "handleBubbleLeftClick", "syncPanelVisibility", "renderTelemetryCard", "renderSettingsPanel"):
            self.assertEqual(preload.count(f"function {name}("), 1, name)
        self.assertIn("StepThesis 余额", preload)
        self.assertIn('type="password"', preload)
        self.assertNotIn("猫娘", preload)
        self.assertIn("refreshTelemetry('manual')", preload)

    def test_generated_javascript_syntax(self):
        if not shutil.which("node"):
            self.skipTest("node is not available")
        main, preload = patch.load_payloads()
        ok, message = patch.validate_javascript(
            ("import { ipcMain } from 'electron';\n" + main).encode(),
            ("var import_electron = require('electron');\n" + preload).encode(),
        )
        self.assertTrue(ok, message)


class ArchiveTests(unittest.TestCase):
    def original_asar(self):
        installed = Path("/Applications/StepCode.app/Contents/Resources/app.asar")
        if installed.exists():
            data = installed.read_bytes()
            _, files = patch.extract_asar(data)
            if patch.BEGIN_MARKER.encode() in files["dist/main.js"]:
                return (installed.parent / patch.BACKUP_NAME / "app.asar").read_bytes()
            if patch.OLD_BEGIN_MARKER.encode() not in files["dist/main.js"]:
                return data
        backup = installed.parent / ".stepseis-observer-backup" / "app.asar"
        if backup.exists():
            return backup.read_bytes()
        self.skipTest("a supported original StepCode app.asar is not available")

    def test_integrity_matches_original_electron_plist(self):
        resources = Path("/Applications/StepCode.app/Contents/Resources")
        info = resources / patch.BACKUP_NAME / "Info.plist"
        if not info.exists():
            info = resources.parent / "Info.plist"
        if not info.exists():
            self.skipTest("StepCode is not installed")
        plist = patch.plistlib.loads(info.read_bytes())
        expected = plist["ElectronAsarIntegrity"]["Resources/app.asar"]["hash"]
        self.assertEqual(patch.asar_integrity_hash(self.original_asar()), expected)

    def test_original_build_can_be_patched(self):
        main_inject, preload_inject = patch.load_payloads()
        patched, metadata = patch.inject_asar(
            self.original_asar(), main_inject, preload_inject, verify_hashes=True
        )
        _, files = patch.extract_asar(patched)
        self.assertIn(patch.BEGIN_MARKER.encode(), files["dist/main.js"])
        self.assertIn(patch.BEGIN_MARKER.encode(), files["dist/preload.cjs"])
        self.assertIn(b"data:image/png;base64,", files["dist/preload.cjs"])
        self.assertEqual(metadata["preload_size"], len(files["dist/preload.cjs"]))
        ok, message = patch.validate_javascript(files["dist/main.js"], files["dist/preload.cjs"])
        self.assertTrue(ok, message)

    def test_legacy_patch_is_rejected_with_clear_error(self):
        header, files = patch.extract_asar(self.original_asar())
        files["dist/main.js"] += b"\n" + patch.OLD_BEGIN_MARKER.encode()
        legacy = patch.serialize_asar(header, files)
        main_inject, preload_inject = patch.load_payloads()
        with self.assertRaisesRegex(patch.PatchError, "uninstall"):
            patch.inject_asar(legacy, main_inject, preload_inject)


if __name__ == "__main__":
    unittest.main()
