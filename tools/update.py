"""Prepare a reviewed pin update in a backend checkout. Never run downloaded code."""
import hashlib
import json
from pathlib import Path
import re
import sys
import tempfile
from urllib.request import urlopen

from install import RELEASES, TARGETS, fetch_archive, parse_lock, unpack

PRODUCTS = {"MagiTrickle/mt-c": "mt-c", "MagiTrickle/MagiTrickle": "magitrickle"}


def numbers(tag):
    return tuple(map(int, tag.split("-")[0][1:].split(".")))


def prepare(repo, release, root):
    product = PRODUCTS[repo]
    version = release["tag_name"]
    if release["draft"] or release["prerelease"] or not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", version):
        return None
    lock = root / "webui.lock"
    current = lock.read_bytes() if lock.exists() else None
    if current is not None:
        previous, _ = parse_lock(current, product)
        if numbers(version) < numbers(previous):
            return None

    # Use only known filenames at the upstream release URL. Validate GitHub's
    # asset digests, the lock and each archive before proposing either file.
    digests = {item["name"]: item["digest"] for item in release["assets"]}
    name = product + ".lock"
    with urlopen(f"{RELEASES}/{version}/{name}", timeout=60) as response:
        raw = response.read(4097)
    if len(raw) > 4096 or digests.get(name) != "sha256:" + hashlib.sha256(raw).hexdigest():
        raise ValueError(f"Invalid release asset: {name}")
    for target in sorted(TARGETS[product]):
        tag, digest = parse_lock(raw, target)
        if tag != version or digests.get(f"webui-{target}.tar.gz") != "sha256:" + digest:
            raise ValueError(f"Release and lock disagree for {target}")
    if current is not None and previous == version:
        if json.loads(current) != json.loads(raw):
            raise ValueError("WebUI release changed under an existing pin")
        return None
    with tempfile.TemporaryDirectory() as cache:
        for target in sorted(TARGETS[product]):
            _, digest = parse_lock(raw, target)
            data = fetch_archive(Path(cache), target, version, digest, False)
            unpack(data, target, version, "0.0.0", False)

    # Bootstrap the backend with the installer reviewed at the action's pinned commit.
    installer = root / "tools" / "install-webui.py"
    if installer.is_symlink() or installer.parent.is_symlink() or lock.is_symlink():
        raise ValueError("Unexpected symlink in checkout")
    installer.parent.mkdir(exist_ok=True)
    installer.write_bytes(Path(__file__).with_name("install.py").read_bytes())
    lock.write_bytes(raw)
    return version


if __name__ == "__main__":
    version = prepare(sys.argv[1], json.load(sys.stdin), Path.cwd())
    if version:
        print(version)
