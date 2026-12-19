"""Inspect the actual router payload, then package the files tested by Playwright."""
import argparse
import base64
import gzip
import hashlib
import io
import json
from pathlib import Path
import re
import tarfile

ROOT = Path(__file__).resolve().parents[1]
# Per-target ceilings, including static files, workers and lazy chunks.
# Limits in bytes (raw, gzip).
LIMITS = {
    "mt-c": (860_000, 269_000),
    "mt-c-keenetic": (869_000, 272_000),
    "magitrickle": (531_000, 177_000),
}
CONSUMERS = {"mt-c": ["mt-c", "mt-c-keenetic"], "magitrickle": ["magitrickle"]}
COMMON = ("/system/interfaces", "/subscriptions", "/groups?with_rules=true", "/auth")
C_ONLY = ("mt-c WebUI", "github.com/MagiTrickle/mt-c", "/system/config/snapshot",
          "/system/config/apply", "/system/dns/stream", "/system/update/install",
          "/system/settings", "/logs/stream", "/hosts/groups", "ruleChanges",
          "/profiles", "rule name...", "mt-c-config")
GO_ONLY = ("MagiTrickle WebUI", "github.com/MagiTrickle/MagiTrickle", "/dns/journal")
KN_ONLY = ("/keenetic/policy", "Use policy based filter", "keenetic-policy-enabled")


def check(condition, message):
    if not condition:
        raise ValueError(message)


def verify(path, target):
    product = "magitrickle" if target == "magitrickle" else "mt-c"
    go = product == "magitrickle"
    files = {p.relative_to(path).as_posix(): p.read_bytes() for p in sorted(path.rglob("*")) if p.is_file()}
    static = ROOT / "static" / product
    for item in static.iterdir():
        check(files.get(item.name) == item.read_bytes(), f"{target}: missing or incorrect {item.name}")
    top = {name for name in files if not name.startswith("assets/")}
    check(top == {"index.html", "manifest.json", "favicon.png" if go else "favicon.svg"},
          f"{target}: unexpected files in root: {sorted(top)}")
    html = files["index.html"].decode()
    for field in ("__PACKAGE_VERSION__", "__PACKAGE_IS_DEV__"):
        check(html.count(field) == 1, f"{target}: package metadata slot {field}")
    for url in re.findall(r'(?:href|src)="(/[^"]+)"', html):
        check(url[1:] in files, f"{target}: missing file {url}")
    payload = b"\n".join(files.values())
    for markers, enabled in ((COMMON, True), (C_ONLY, not go), (GO_ONLY, go),
                             (KN_ONLY, target == "mt-c-keenetic")):
        for marker in markers:
            check((marker.encode() in payload) == enabled,
                  f"{target}: {marker!r} must be {'present' if enabled else 'absent'}")
    logo = (ROOT / "src/magitrickle/assets/logo.svg").read_bytes()
    check((logo in payload) == go, f"{target}: wrong login logo")
    other_icon = ROOT / "static" / ("mt-c/favicon.svg" if go else "magitrickle/favicon.png")
    for image in [other_icon.read_bytes()] + ([] if go else [logo]):
        check(image not in payload and base64.b64encode(image) not in payload,
              f"{target}: foreign branding in assets")
    forbidden = ("mt-c", "hosts-import.worker", "import-planner.worker", "Keenetic",
                 "rule-list-parser.worker", "/system/dns/", "/logs/capture",
                 "mt-c.update", "ruleChanges", "Политика Keenetic", "profile/") if go else ("logo-",)
    for name in files:
        check(not name.endswith(".map"), f"{target}: unexpected source map")
        check(not any(x in name for x in forbidden), f"{target}: unexpected asset {name}")
    if go:
        for marker in forbidden:
            check(marker.encode() not in payload, f"{target}: leaked {marker!r}")
    stats = (sum(map(len, files.values())), len(gzip.compress(b"".join(files.values()), mtime=0)))
    print(f"{target:16} {stats[0]:>7} bytes / {stats[1]:>7} gzip")
    for size, limit in zip(stats, LIMITS[target]):
        check(size <= limit, f"{target} exceeds size budget: {size} > {limit}")
    return files


def archive(files, target, version):
    meta = json.dumps({"target": target, "version": version}, sort_keys=True).encode()
    buf = io.BytesIO()
    with tarfile.open(mode="w", fileobj=buf, format=tarfile.USTAR_FORMAT) as tar:
        for name, body in [("webui.json", meta), *sorted(files.items())]:
            info = tarfile.TarInfo(name)
            info.size = len(body)
            info.mode = 0o644
            tar.addfile(info, io.BytesIO(body))
    return gzip.compress(buf.getvalue(), compresslevel=9, mtime=0)


def package(dist, output, version):
    check(re.fullmatch(r"v\d+\.\d+\.\d+(?:-rc\.\d+)?", version), "Expected vX.Y.Z or vX.Y.Z-rc.N")
    output.mkdir(exist_ok=True, parents=True)
    sums = {}
    version_marker = re.compile(rb"(?<![\w.-])" + re.escape(version.encode()) + rb"(?![\w.-])")
    for target in LIMITS:
        files = verify(dist / target, target)
        check(any(version_marker.search(data) for name, data in files.items() if name.endswith(".js")),
              f"{target}: rebuild with WEBUI_VERSION={version}")
        data = archive(files, target, version)
        name = f"webui-{target}.tar.gz"
        (output / name).write_bytes(data)
        sums[name] = hashlib.sha256(data).hexdigest()
    for product, variants in CONSUMERS.items():
        lock = {"version": version, "product": product, "sha256": {
            variant: sums[f"webui-{variant}.tar.gz"] for variant in variants}}
        raw = (json.dumps(lock, indent=2) + "\n").encode()
        (output / f"{product}.lock").write_bytes(raw)
        sums[f"{product}.lock"] = hashlib.sha256(raw).hexdigest()
    (output / "SHA256SUMS").write_text("".join(f"{v}  {k}\n" for k, v in sums.items()))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=("verify", "package"))
    parser.add_argument("dist", type=Path)
    parser.add_argument("--output", type=Path, default=Path("artifacts"))
    parser.add_argument("--version", default="")
    args = parser.parse_args()
    if args.command == "package":
        package(args.dist, args.output, args.version)
    else:
        for variant in LIMITS:
            verify(args.dist / variant, variant)
