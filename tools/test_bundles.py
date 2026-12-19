import base64
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from bundles import COMMON, C_ONLY, GO_ONLY, KN_ONLY, ROOT, archive, verify
from install import fetch_archive, install, parse_lock, unpack


class Packages(unittest.TestCase):
    version = "v1.2.3"
    target = "mt-c"
    files = {
        "index.html": b'<meta content="__PACKAGE_VERSION__" data-dev="__PACKAGE_IS_DEV__">',
        "assets/app.js": b"test",
        "favicon.svg": b"logo",
        "manifest.json": b"{}",
    }

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.data = archive(self.files, self.target, self.version)
        self.digest = hashlib.sha256(self.data).hexdigest()

    def test_reproducible(self):
        self.assertEqual(archive(dict(reversed(list(self.files.items()))), self.target, self.version), self.data)

    def test_backend_pin(self):
        lock = {"version": self.version, "product": self.target,
                "sha256": {"mt-c": self.digest, "mt-c-keenetic": "a"*64}}
        self.assertEqual(parse_lock(json.dumps(lock), self.target), (self.version, self.digest))
        with self.assertRaises(ValueError):
            parse_lock(json.dumps(lock), "magitrickle")
        for invalid in ["main", "latest", "", "v1.2.3/../other"]:
            with self.assertRaises(ValueError):
                parse_lock(json.dumps(dict(lock, version=invalid)), self.target)

    def test_download_cache_and_tamper(self):
        with patch("install.urlopen") as url:
            url.return_value.__enter__.return_value.read.return_value = self.data
            for offline in (False, True):
                self.assertEqual(fetch_archive(self.root, self.target, self.version, self.digest, offline), self.data)
            url.assert_called_once()
            (self.root/self.version/"webui-mt-c.tar.gz").write_bytes(b"wrong")
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                fetch_archive(self.root, self.target, self.version, self.digest, True)

    def test_wrong_variant_and_wrong_version(self):
        for target, version in [("mt-c-keenetic", self.version), ("magitrickle", self.version), ("mt-c", "v1.2.4")]:
            with self.assertRaises(ValueError):
                unpack(self.data, target, version, "0.9.1", False)

    def test_reject_unexpected_files(self):
        data = archive({**self.files, "../extra": b"x"}, self.target, self.version)
        with self.assertRaises(ValueError):
            unpack(data, self.target, self.version, "0.9.3", True)

    def test_repackage_and_clean_old_assets(self):
        out = self.root/"dist"
        for display, dev in [("0.9.1", False), ("0.9.2 (abc1234)", True)]:
            items = unpack(self.data, self.target, self.version, display, dev)
            install(items, out)
            self.assertEqual((out/"assets/app.js").read_bytes(), b"test")
            self.assertNotIn("webui.json", [p.name for p in out.iterdir()])
            self.assertFalse((out/"assets/stale.js").exists())
            self.assertIn(f'content="{display}" data-dev="{str(dev).lower()}"', (out/"index.html").read_text())
            (out/"assets/stale.js").write_bytes(b"stale")

    def test_reject_non_bundle_destination(self):
        (self.root/"keep").write_text("user")
        with self.assertRaises(ValueError):
            install(self.files, self.root)
        self.assertEqual((self.root/"keep").read_text(), "user")

    def test_reject_product_code_and_rebranded_images_in_extra_chunks(self):
        for target in ("mt-c", "magitrickle"):
            root = self.root / target
            (root / "assets").mkdir(parents=True)
            for item in (ROOT / "static" / target).iterdir():
                (root / item.name).write_bytes(item.read_bytes())
            (root / "index.html").write_bytes(self.files["index.html"])
            go = target == "magitrickle"
            markers = COMMON + (GO_ONLY if go else C_ONLY)
            (root / "assets/app.js").write_text(" ".join(markers))
            if go:
                (root / "assets/logo.svg").write_bytes((ROOT / "src/magitrickle/assets/logo.svg").read_bytes())
            verify(root, target)
            extra = root / "assets/extra.js"
            for marker in KN_ONLY + (C_ONLY if go else GO_ONLY):
                extra.write_text(marker)
                with self.subTest(target=target, marker=marker), self.assertRaises(ValueError):
                    verify(root, target)
            icon = ROOT / "static" / ("mt-c/favicon.svg" if go else "magitrickle/favicon.png")
            for other in (icon.read_bytes(), base64.b64encode(icon.read_bytes())):
                extra.write_bytes(other)
                with self.assertRaises(ValueError):
                    verify(root, target)

    def test_wrong_favicon(self):
        (self.root/"favicon.svg").write_text("<svg/>")
        with self.assertRaisesRegex(ValueError, "missing or incorrect"):
            verify(self.root, self.target)
