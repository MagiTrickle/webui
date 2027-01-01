import { expect, test } from "bun:test";

import { createMagitrickleMockApp } from "../../../dev/magitrickle-app.ts";

test("demo mock serves auth-free state, updates guard, and abortable DNS journal SSE", async () => {
  const app = createMagitrickleMockApp({
    authEnabled: false,
    canInstallUpdate: false,
    logging: false,
    initialGroups: [
      {
        id: "11223344",
        name: "Demo",
        color: "#5b337f",
        interface: "wg0",
        enable: true,
        priority: 300,
        rules: [{ id: "aabbccdd", rule: "example.org", type: "domain", enable: true }],
      },
    ],
  });

  const auth = await app.fetch(new Request("http://demo.local/api/v1/auth"));
  expect(auth.status).toBe(200);
  expect(await auth.json()).toEqual({ enabled: false });

  const groupsRes = await app.fetch(new Request("http://demo.local/api/v1/groups?with_rules=true"));
  expect(groupsRes.status).toBe(200);
  expect((await groupsRes.json()).groups).toHaveLength(1);

  const putRes = await app.fetch(
    new Request("http://demo.local/api/v1/groups?save=true", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groups: [] }),
    }),
  );
  expect(putRes.status).toBe(200);
  const afterPut = await app.fetch(new Request("http://demo.local/api/v1/groups"));
  expect((await afterPut.json()).groups).toEqual([]);

  const updateInfo = await app.fetch(new Request("http://demo.local/api/v1/system/update"));
  expect((await updateInfo.json()).can_install).toBe(false);
  const updateInstall = await app.fetch(
    new Request("http://demo.local/api/v1/system/update/install", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tag: "v1.0.0" }),
    }),
  );
  expect(updateInstall.status).toBe(403);

  const abort = new AbortController();
  const sse = await app.fetch(
    new Request("http://demo.local/api/v1/dns/journal", { signal: abort.signal }),
  );
  expect(sse.status).toBe(200);
  const reader = sse.body!.getReader();
  const first = await reader.read();
  expect(new TextDecoder().decode(first.value)).toContain("event: hello");
  abort.abort();
  const ended = await reader.read();
  expect(ended.done).toBe(true);
});
