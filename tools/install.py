"""Install an exact WebUI release into a dedicated package staging directory."""
import argparse
import hashlib
import html
import io
import json
import os
from pathlib import Path
import re
import tarfile
import tempfile
from urllib.request import urlopen

RELEASES = "https://github.com/MagiTrickle/webui/releases/download"
TARGETS = {"mt-c": {"mt-c", "mt-c-keenetic"}, "magitrickle": {"magitrickle"}}
VERSION = r"v\d+\.\d+\.\d+(?:-rc\.\d+)?"
MAX_ARCHIVE = 2_000_000
MAX_CONTENT = 4_000_000


def parse_lock(raw, target):
    lock = json.loads(raw)
    if not isinstance(lock, dict) or set(lock) != {"product", "version", "sha256"}:
        raise ValueError("Invalid WebUI lock format")
    expected = TARGETS.get(lock["product"]) if isinstance(lock["product"], str) else None
    hashes = lock["sha256"]
    if (not expected or target not in expected or not isinstance(lock["version"], str)
            or not re.fullmatch(VERSION, lock["version"], re.ASCII)
            or not isinstance(hashes, dict) or set(hashes) != expected
            or not all(isinstance(d, str) and re.fullmatch("[a-f0-9]{64}", d) for d in hashes.values())):
        raise ValueError("Invalid WebUI lock or wrong target")
    return lock["version"], lock["sha256"][target]


def fetch_archive(cache, target, version, digest, offline, refresh=False):
    name = f"webui-{target}.tar.gz"
    path = cache / version / name
    if path.is_file() and not refresh:
        with path.open("rb") as cached:
            data = cached.read(MAX_ARCHIVE + 1)
    elif offline:
        raise FileNotFoundError(path)
    else:
        with urlopen(f"{RELEASES}/{version}/{name}", timeout=60) as response:
            data = response.read(MAX_ARCHIVE + 1)
    if len(data) > MAX_ARCHIVE or hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"{name}: unexpected size or SHA-256 mismatch")
    if refresh or not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
            tmp.write(data)
        os.replace(tmp.name, path)
    return data


def unpack(data, target, version, package_version, dev):
    items = {}
    size = 0
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
        for entry in tar:
            if (not entry.isfile() or entry.name in items or not re.fullmatch(
                    r"webui\.json|index\.html|manifest\.json|favicon\.(?:svg|png)|assets/[\w-][\w.-]*",
                    entry.name)):
                raise ValueError(f"Unexpected archive entry: {entry.name}")
            size += entry.size
            if size > MAX_CONTENT or len(items) >= 128:
                raise ValueError("WebUI archive exceeds extraction limit")
            items[entry.name] = tar.extractfile(entry).read()
    if json.loads(items.pop("webui.json")) != {"target": target, "version": version}:
        raise ValueError("WebUI archive is for another target or version")
    icon = "favicon.png" if target == "magitrickle" else "favicon.svg"
    if not {"index.html", "manifest.json", icon}.issubset(items):
        raise ValueError("Incomplete WebUI archive")
    index = items["index.html"].decode()
    if index.count("__PACKAGE_VERSION__") != 1 or index.count("__PACKAGE_IS_DEV__") != 1:
        raise ValueError("Incompatible package metadata")
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9 .()+_~-]{0,127}", package_version):
        raise ValueError("Invalid display version")
    index = index.replace("__PACKAGE_IS_DEV__", "true" if dev else "false")
    items["index.html"] = index.replace("__PACKAGE_VERSION__", html.escape(package_version)).encode()
    return items


def install(items, out):
    # Only replace a generated bundle, never an arbitrary nonempty directory.
    if out.is_symlink() or (out.exists() and not out.is_dir()):
        raise ValueError(f"Not a dedicated WebUI output directory: {out}")
    if out.exists():
        existing = {p.name for p in out.iterdir()}
        allowed = {"index.html", "manifest.json", "assets", "favicon.svg", "favicon.png", ".mt-c-build-properties"}
        if existing and (existing - allowed or not {"index.html", "manifest.json"}.issubset(existing)):
            raise ValueError(f"Not a dedicated WebUI output directory: {out}")
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
        staging = Path(tmp) / "new"
        staging.mkdir()
        for name, data in items.items():
            p = staging / name
            p.parent.mkdir(exist_ok=True)
            p.write_bytes(data)
        previous = Path(tmp) / "old"
        if out.exists():
            out.rename(previous)
        try:
            staging.rename(out)
        except OSError:
            if previous.exists():
                previous.rename(out)
            raise


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--lock", type=Path, default=Path("webui.lock"))
    parser.add_argument("--target", required=True)
    parser.add_argument("--cache", type=Path, default=Path(".build/webui"))
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--offline", action="store_true")
    mode.add_argument("--refresh", action="store_true")
    parser.add_argument("--download-only", action="store_true")
    parser.add_argument("--out", type=Path)
    parser.add_argument("--package-version")
    parser.add_argument("--dev", action="store_true")
    args = parser.parse_args()
    if not args.download_only and not (args.out and args.package_version):
        parser.error("--out and --package-version are required unless using --download-only")
    version, digest = parse_lock(args.lock.read_bytes(), args.target)
    data = fetch_archive(args.cache, args.target, version, digest, args.offline, args.refresh)
    if args.download_only:
        print(f"Verified {args.target} WebUI {version}")
        return
    files = unpack(data, args.target, version, args.package_version, args.dev)
    install(files, args.out)
    print(f"Installed {args.target} WebUI {version} for {args.package_version} in {args.out}")


if __name__ == "__main__":
    main()
