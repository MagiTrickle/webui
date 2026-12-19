"""Exercise the full release -> lock PR -> offline package boundary without GitHub writes."""
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import bundles
import install
import update


class PinUpdate(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.backend = self.root / "backend"
        self.backend.mkdir()
        self.release_dir = self.root / "release"
        self.version = "v1.2.10"
        self.pin = self.backend / "webui.lock"
        self.repo = "MagiTrickle/mt-c"

        def sample(dist, target):
            icon = "favicon.png" if target == "magitrickle" else "favicon.svg"
            return {icon: b"logo", "manifest.json": b"{}",
                    "index.html": b'__PACKAGE_VERSION__ __PACKAGE_IS_DEV__',
                    "assets/app.js": f"{target} {self.version}".encode()}

        with patch("bundles.verify", side_effect=sample):
            bundles.package(self.root, self.release_dir, self.version)
        self.release = {
            "tag_name": self.version, "draft": False, "prerelease": False,
            "assets": [{"name": f.name, "digest": "sha256:" + hashlib.sha256(f.read_bytes()).hexdigest()}
                       for f in self.release_dir.iterdir()],
        }
        self.downloads = []

        def download(url, timeout):
            prefix = f"{install.RELEASES}/{self.version}/"
            self.assertTrue(url.startswith(prefix))
            name = url[len(prefix):]
            self.downloads.append(name)
            return io.BytesIO((self.release_dir / name).read_bytes())

        for name in ("update.urlopen", "install.urlopen"):
            replacement = patch(name, side_effect=download)
            replacement.start()
            self.addCleanup(replacement.stop)

    def test_each_consumer_gets_just_its_own_archives_and_builds_offline(self):
        for repo, product in update.PRODUCTS.items():
            root = self.backend / product
            root.mkdir()
            self.downloads.clear()
            self.assertEqual(update.prepare(repo, self.release, root), self.version)
            targets = install.TARGETS[product]
            self.assertEqual(self.downloads, [product + ".lock"] + [f"webui-{t}.tar.gz" for t in sorted(targets)])
            self.assertEqual((root / "webui.lock").read_bytes(), (self.release_dir / (product + ".lock")).read_bytes())
            cache = root / ".build" / "webui" / self.version
            cache.mkdir(parents=True)
            for target in targets:
                name = f"webui-{target}.tar.gz"
                (cache / name).write_bytes((self.release_dir / name).read_bytes())
                args = ["make", "-f", str(bundles.ROOT / "integrations/webui.mk"), f"WEBUI_TARGET={target}",
                        "FRONTEND_OUT_DIR=dist", "WEBUI_OFFLINE=1", "PKG_VERSION_DISPLAY=1.2.0 (abc1234)",
                        "PKG_VERSION_PRERELEASE=1.2.0", "download_frontend", "build_frontend"]
                subprocess.run(args, cwd=root, check=True, stdout=subprocess.PIPE)
                self.assertEqual((root / "dist/index.html").read_text(), "1.2.0 (abc1234) true")
                self.assertEqual((root / "dist/assets/app.js").read_text(), f"{target} {self.version}")

    def test_no_pr_for_rc_draft_same_version_or_downgrade(self):
        for changes in [{"prerelease": True}, {"draft": True}, {"tag_name": "v1.2.11-rc.1"}, {"tag_name": "main"}]:
            self.assertIsNone(update.prepare(self.repo, {**self.release, **changes}, self.backend))
        self.assertFalse(self.pin.exists())
        self.assertEqual(self.downloads, [])
        self.assertEqual(update.prepare(self.repo, self.release, self.backend), self.version)
        self.assertIsNone(update.prepare(self.repo, self.release, self.backend))
        self.assertIsNone(update.prepare(self.repo, {**self.release, "tag_name": "v1.2.9"}, self.backend))

    def test_same_version_cannot_change_digests(self):
        update.prepare(self.repo, self.release, self.backend)
        previous = json.loads(self.pin.read_text())
        previous["sha256"]["mt-c"] = "0" * 64
        self.pin.write_text(json.dumps(previous))
        with self.assertRaisesRegex(ValueError, "existing pin"):
            update.prepare(self.repo, self.release, self.backend)
        self.assertEqual(json.loads(self.pin.read_text()), previous)

    def test_missing_variant_never_updates_partial_pin(self):
        self.release["assets"] = [f for f in self.release["assets"] if "keenetic" not in f["name"]]
        with self.assertRaisesRegex(ValueError, "disagree"):
            update.prepare(self.repo, self.release, self.backend)
        self.assertFalse(self.pin.exists())

    def test_tampering_fails_before_a_write(self):
        (self.release_dir / "webui-mt-c-keenetic.tar.gz").write_bytes(b"wrong")
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            update.prepare(self.repo, self.release, self.backend)
        self.assertEqual(list(self.backend.iterdir()), [])
        (self.release_dir / "mt-c.lock").write_bytes(b"wrong")
        with self.assertRaisesRegex(ValueError, "Invalid release asset"):
            update.prepare(self.repo, self.release, self.backend)
        self.assertEqual(list(self.backend.iterdir()), [])
