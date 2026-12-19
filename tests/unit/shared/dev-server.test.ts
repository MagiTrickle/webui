import { expect, test } from "bun:test";

async function withDevServer(target: string, check: (url: string) => Promise<void>) {
  const deadline = AbortSignal.timeout(20000);
  const child = Bun.spawn([process.execPath, "--no-install", "dev/start.ts"], {
    env: {
      ...process.env,
      WEBUI_TARGET: target,
      NODE_ENV: "development",
      API_URL: "",
      MOCK_PORT: "0",
      NO_COLOR: "1",
    },
    stdout: "pipe",
    stderr: "inherit",
    signal: deadline,
  });
  try {
    const reader = child.stdout.getReader();
    const decoder = new TextDecoder();
    let output = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw new Error("Vite exited during startup: " + output);
      output += decoder.decode(value).replace(/\u001b\[[0-9;]*m/g, "");
      const url = output.match(/http:\/\/(?:localhost|127\.0\.0\.1):\d+/)?.[0];
      if (url) return await check(url);
    }
  } finally {
    // Ctrl+C ends the single process that owns both listening sockets.
    child.kill("SIGINT");
    await child.exited;
    expect(deadline.aborted).toBe(false);
  }
}

for (const target of ["magitrickle", "mt-c", "mt-c-keenetic"]) {
  test(
    "dev starts the correct frontend and mock for " + target,
    async () => {
      await withDevServer(target, async (url) => {
        const mt = target === "magitrickle";
        const html = await (await fetch(url)).text();
        const entry = mt ? "/src/magitrickle/main.ts" : "/src/mt-c/main.ts";
        expect(html).toContain(entry);
        const script = await fetch(url + entry);
        expect(script.ok).toBe(true);
        expect(await script.text()).toContain("App.svelte");
        const auth = await fetch(url + "/api/v1/auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ login: "root", password: "keenetic" }),
        });
        expect(auth.ok).toBe(true);
        const { token } = await auth.json();
        const response = await fetch(url + (mt ? "/api/v1/dns/journal" : "/api/v1/profiles"), {
          headers: { Authorization: "Bearer " + token },
        });
        expect(response.ok).toBe(true);
        if (mt) {
          const reader = response.body!.getReader();
          try {
            expect(new TextDecoder().decode((await reader.read()).value)).toContain("event: hello");
          } finally {
            await reader.cancel();
          }
        } else {
          expect((await response.json()).profiles).toBeArray();
        }
      });
    },
    25000,
  );
}
