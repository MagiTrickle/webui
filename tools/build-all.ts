import { targets } from "./target";

await Promise.all(
  targets.map(async (target) => {
    const proc = Bun.spawn(["bun", "run", "build"], {
      env: { ...process.env, WEBUI_TARGET: target },
      stdout: "inherit",
      stderr: "inherit",
    });
    if ((await proc.exited) !== 0) throw Error(`Build failed for ${target}`);
  }),
);
