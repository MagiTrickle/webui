import { readFileSync } from "node:fs";

import { buildTarget, targets, type Target } from "./target";

function checkBundle(target: Target) {
  const cwd = `dist/${target}`;
  const files = Array.from(new Bun.Glob("**/*").scanSync({ cwd, onlyFiles: true })).sort();
  const output = Buffer.concat(files.map((file) => readFileSync(`${cwd}/${file}`)));
  const go = target.startsWith("magitrickle");
  const keenetic = target.endsWith("-keenetic");
  const forbidden = go
    ? [
        "mt-c",
        "/profiles",
        "profile/",
        "ruleChanges",
        "/system/dns/",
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

async function build(target: Target) {
  const proc = Bun.spawn(["bun", "run", "build"], {
    env: { ...process.env, WEBUI_TARGET: target },
    stdout: "inherit",
    stderr: "inherit",
  });
  if ((await proc.exited) !== 0) throw Error(`Build failed for ${target}`);
  checkBundle(target);
}

if (Bun.argv[2]) {
  await build(buildTarget(Bun.argv[2]).target);
} else {
  const batchSize = 2;
  for (let i = 0; i < targets.length; i += batchSize) {
    // Let both builds finish before reporting a failure and skipping later targets.
    const batch = targets.slice(i, i + batchSize);
    const results = await Promise.allSettled(batch.map(build));
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
  }
}
