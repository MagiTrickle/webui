import { readFileSync } from "node:fs";

import { buildTarget, targets, type Target } from "./target";

const limits: Record<Target, [number, number]> = {
  "mt-c": [860_000, 269_000],
  "mt-c-keenetic": [869_000, 272_000],
  magitrickle: [562_000, 183_000],
  "magitrickle-keenetic": [572_000, 188_000],
};

function checkBundle(target: Target) {
  const cwd = `dist/${target}`;
  const files = Array.from(new Bun.Glob("**/*").scanSync({ cwd, onlyFiles: true })).sort();
  const output = Buffer.concat(files.map((file) => readFileSync(`${cwd}/${file}`)));
  const gzip = Bun.gzipSync(output).byteLength;
  console.log(`${target}: ${output.length} bytes / ${gzip} gzip`);
  const [rawLimit, gzipLimit] = limits[target];
  if (output.length > rawLimit || gzip > gzipLimit) throw Error(`${target} exceeds size budget`);

  const go = target.startsWith("magitrickle");
  const keenetic = target.endsWith("-keenetic");
  const forbidden = go
    ? [
        "mt-c",
        "/profiles",
        "profile/",
        "ruleChanges",
        "/system/settings",
        "/hosts/groups",
        "/logs/stream",
        "rule name...",
      ]
    : ["MagiTrickle WebUI", "/dns/journal"];
  if (!keenetic) {
    if (go) forbidden.push("Keenetic");
    forbidden.push("/keenetic/policy", "keenetic-policy-enabled");
  }
  if (go) {
    for (const [path] of output.toString().matchAll(/\/system\/dns\/[A-Za-z0-9_/-]*/g)) {
      if (path !== "/system/dns/proxy") throw Error(`${target} contains ${path}`);
    }
  }
  for (const marker of forbidden) {
    if (output.includes(marker)) throw Error(`${target} contains ${marker}`);
  }
  const images = go
    ? ["static/mt-c/favicon.svg"]
    : ["static/magitrickle/favicon.png", "src/magitrickle/assets/logo.svg"];
  for (const image of images) {
    const bytes = readFileSync(image);
    if (output.includes(bytes) || output.includes(bytes.toString("base64")))
      throw Error(`${target} contains ${image}`);
  }
}

const selected = Bun.argv[2] ? [buildTarget(Bun.argv[2]).target] : targets;
await Promise.all(
  selected.map(async (target) => {
    const proc = Bun.spawn(["bun", "run", "build"], {
      env: { ...process.env, WEBUI_TARGET: target },
      stdout: "inherit",
      stderr: "inherit",
    });
    if ((await proc.exited) !== 0) throw Error(`Build failed for ${target}`);
    checkBundle(target);
  }),
);
