import { expect, test } from "@playwright/test";

import type { Group } from "../../../src/mt-c/types";
import { mockBackgroundApi } from "./fixtures/background-api";

test("50k group: compact metadata/rule saves and server IDs survive a second edit", async ({
  page,
}) => {
  const group: Group = {
    id: "aabbccdd",
    name: "Large",
    color: "#ffffff",
    interface: "eth0",
    enable: true,
    priority: 300,
    rules: Array.from({ length: 50000 }, (_, i) => ({
      id: (i + 1).toString(16).padStart(8, "0"),
      name: i === 0 ? "Legacy name" : "",
      rule: `item${i}.example.com`,
      type: "namespace",
      enable: true,
    })),
  };
  const saves: any[] = [];
  await mockBackgroundApi(page);
  await page.route("**/auth", (r) => r.fulfill({ json: { enabled: false } }));
  await page.route("**/interfaces", (r) => r.fulfill({ json: { interfaces: [{ id: "eth0" }] } }));
  await page.route("**/subscriptions", (r) => r.fulfill({ json: { subscriptions: [] } }));
  await page.route("**/groups?with_rules=true", (r) => r.fulfill({ json: { groups: [group] } }));
  await page.route("**/groups?save=true", async (route) => {
    const incoming = route.request().postDataJSON().groups[0];
    saves.push(incoming);
    expect(route.request().postData()!.length).toBeLessThan(1024);
    expect(incoming).not.toHaveProperty("rules");
    group.name = incoming.name;
    for (const change of incoming.ruleChanges) {
      const rule = group.rules.find((item) => item.id === change.id)!;
      Object.assign(rule, {
        name: change.name,
        type: change.type,
        rule: change.rule,
        enable: change.enable,
      });
    }
    // Demonstrate that the editor uses canonical response IDs, not its request snapshot.
    group.rules[0].id = "ffeeddcc";
    await route.fulfill({ json: { groups: [group] } });
  });
  await page.goto("/");
  await expect(page.locator(".group-wrapper")).toHaveCount(1);
  await page.locator("input.group-name").fill("Renamed");
  await page.locator("#save-changes").click();
  await expect.poll(() => saves.length).toBe(1);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  expect(saves[0].ruleChanges).toEqual([]);
  // Existing groups may be collapsed on initial load.
  if (!(await page.locator(".rule .pattern input").first().isVisible())) {
    await page.locator(".group-header [data-collapsible-trigger]").first().click();
  }
  await page.locator(".rule .pattern input").first().fill("edited.example");
  await page.locator("#save-changes").click();
  await expect.poll(() => saves.length).toBe(2);
  expect(saves[1].ruleChanges).toHaveLength(1);
  expect(saves[1].ruleChanges[0]).toMatchObject({
    id: "ffeeddcc",
    name: "Legacy name",
    rule: "edited.example",
    previous: { name: "Legacy name", rule: "item0.example.com" },
  });
});

test("compact saves advance the revision and use a full fallback after another editor changes a rule", async ({
  page,
}) => {
  await mockBackgroundApi(page);
  await page.route("**/auth", (r) => r.fulfill({ json: { enabled: false } }));
  await page.route("**/interfaces", (r) => r.fulfill({ json: { interfaces: [{ id: "eth0" }] } }));
  await page.route("**/subscriptions", (r) => r.fulfill({ json: { subscriptions: [] } }));
  const metadata = {
    id: "aabbccdd",
    name: "Domains",
    color: "#ffffff",
    interface: "eth0",
    enable: true,
    priority: 300,
  };
  const rule = {
    id: "ffeeddcc",
    name: "Legacy",
    type: "domain",
    rule: "one.example",
    enable: true,
  };
  const rev = (n: number) => n.toString(16).padStart(16, "0");
  await page.route("**/groups?with_rules=true", async (route) => {
    expect(route.request().headers().prefer).toBe("compact-rules");
    await route.fulfill({
      json: { groups: [{ ...metadata, rules: [rule], rulesRevision: rev(1) }] },
    });
  });
  let saves = 0;
  const before = ["one.example", "two.example", "external.example"];
  await page.route("**/groups?save=true", async (route) => {
    expect(route.request().headers().prefer).toBe("compact-rules");
    const patch = route.request().postDataJSON().groups[0];
    expect(patch).not.toHaveProperty("rules");
    expect(patch.rulesRevision).toBe(rev(saves + 1));
    expect(patch.ruleChanges).toHaveLength(1);
    expect(patch.ruleChanges[0]).toMatchObject({
      id: saves === 2 ? "11223344" : rule.id,
      previous: { name: rule.name, rule: before[saves] },
    });
    saves++;
    const reply =
      saves === 2
        ? { rules: [{ ...rule, id: "11223344", rule: "external.example" }] }
        : { rulesBase: rev(saves) };
    await route.fulfill({
      json: { groups: [{ ...metadata, ...reply, rulesRevision: rev(saves + 1) }] },
    });
  });
  await page.goto("/");
  await expect(page.locator(".group-wrapper")).toHaveCount(1);
  const input = page.locator(".rule .pattern input").first();
  if (!(await input.isVisible()))
    await page.locator(".group-header [data-collapsible-trigger]").first().click();
  const save = page.locator("#save-changes");
  for (const [i, value] of ["two.example", "three.example", "four.example"].entries()) {
    await expect(input).toHaveValue(before[i]);
    await input.fill(value);
    await save.click();
    await expect.poll(() => saves).toBe(i + 1);
    await expect(save).toBeDisabled();
  }
  await expect(input).toHaveValue("four.example");
});
