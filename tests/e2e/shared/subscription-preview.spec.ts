import { expect, test } from "@playwright/test";

import { buildTarget } from "../../../tools/target";

const { product } = buildTarget();
const oldUrl = "https://old.example/list.txt";
const newUrl = "https://new.example/list.txt";
const rules = [{ id: "11112222", type: "domain", rule: "new.example", enable: true }];

for (const reset of ["edit", "reopen"] as const) {
  test(`subscription preview ignores a late response after ${reset}`, async ({ page }) => {
    let created: { url: string; rules?: typeof rules } | undefined;
    await page.route("**/api/v1/**", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204 });
      const path = url.pathname.replace("/api/v1", "");
      if (path === "/subscriptions/rules") {
        expect(url.searchParams.get("url")).toBe(newUrl);
        return route.fulfill({
          json: product === "mt-c" ? { count: 1, types: { domain: 1 } } : { rules },
        });
      }
      if (path === "/subscriptions" && request.method() === "POST") {
        created = request.postDataJSON();
        return route.fulfill({
          json: { subscription: { ...created, id: "12345678", rules, lastUpdate: 0 } },
        });
      }
      const fixtures: Record<string, unknown> = {
        "/auth": { enabled: false },
        "/groups": { groups: [] },
        "/profiles": { profiles: [] },
        "/system/interfaces": { interfaces: [{ id: "eth0" }] },
        "/subscriptions": { subscriptions: [] },
        "/system/update/status": { stage: "idle" },
        "/system/update": { installed_version: "test", can_install: false },
      };
      return route.fulfill({ json: fixtures[path] ?? {} });
    });
    await page.route("https://api.github.com/**", (route) => route.fulfill({ json: [] }));
    await page.goto("/");
    await page.getByRole("tab", { name: "Subscriptions", exact: true }).click();
    const open =
      product === "mt-c"
        ? page.getByRole("button", { name: "Add Subscription", exact: true })
        : page.locator(".subscription-controls-actions button").last();
    await open.click();
    const dialog = page.getByRole("dialog");
    const input = dialog.locator("#sub-url");
    const next = dialog.getByRole("button", { name: "Next", exact: true });
    // Deliberately deliver a response even after cancellation to model queued data.
    const pending = await page.evaluateHandle((oldUrl) => {
      const fetch = window.fetch.bind(window);
      let release!: () => void;
      const wait = new Promise<void>((done) => (release = done));
      const state = { signal: null as AbortSignal | null, release };
      window.fetch = async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        if (url.searchParams.get("url") !== oldUrl) return fetch(input, init);
        state.signal = init?.signal ?? null;
        await wait;
        return Response.json({
          count: 2,
          types: { domain: 2 },
          rules: [
            { rule: "old.example", type: "domain" },
            { rule: "late.example", type: "domain" },
          ],
        });
      };
      return state;
    }, oldUrl);
    await input.fill(oldUrl);
    await next.click();
    await expect.poll(() => pending.evaluate((s) => s.signal?.aborted)).toBe(false);
    if (reset === "reopen") {
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await open.click();
    }
    await input.fill(newUrl);
    await expect.poll(() => pending.evaluate((s) => s.signal?.aborted)).toBe(true);
    await next.click();
    await expect(dialog.locator(".total")).toHaveText("Found rules: 1");
    await pending.evaluate(async (s) => {
      s.release();
      await new Promise(requestAnimationFrame);
    });
    await expect(dialog.locator(".total")).toHaveText("Found rules: 1");
    await dialog.locator("#sub-name").fill("New");
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    await expect.poll(() => created?.url).toBe(newUrl);
    if (product === "magitrickle") expect(created?.rules).toEqual(rules);
    else expect(created).not.toHaveProperty("rules");
  });
}
