import assert from "node:assert";
import { describe, it } from "bun:test";

import { installSvelteRunesMocks } from "../../mocks/setup-svelte-runes";

installSvelteRunesMocks();

type Rule = {
  id: string;
  enable: boolean;
  rule: string;
  type: string;
};

type Group = {
  id: string;
  name: string;
  color: string;
  interface: string;
  enable: boolean;
  priority: number;
  rules: Rule[];
};

const createMemoryStorage = () => {
  const store = new Map<string, string>();

  return {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    get length() {
      return store.size;
    },
  };
};

const patchGlobal = (key: string, value: unknown) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, {
    value,
    configurable: true,
    writable: true,
  });

  return () => {
    if (original) {
      Object.defineProperty(globalThis, key, original);
      return;
    }
    delete (globalThis as any)[key];
  };
};

const restoreLocalStorage = patchGlobal("localStorage", createMemoryStorage());
type ProcessLike = { env?: unknown };
const processObj = (globalThis as unknown as { process?: ProcessLike }).process;
const originalProcessEnvDescriptor = processObj
  ? Object.getOwnPropertyDescriptor(processObj, "env")
  : undefined;
if (processObj) {
  Object.defineProperty(processObj, "env", {
    value: { NODE_ENV: "test" },
    configurable: true,
    writable: true,
  });
}
const { GroupsStore } = await import("../../../src/magitrickle/modules/groups/groups.svelte");
const { fetchInterfaces, interfaces } = await import("../../../src/shared/data/interfaces.svelte");
const { SubscriptionsStore } =
  await import("../../../src/magitrickle/modules/subscriptions/subscriptions.svelte");
if (processObj) {
  if (originalProcessEnvDescriptor) {
    Object.defineProperty(processObj, "env", originalProcessEnvDescriptor);
  } else {
    delete processObj.env;
  }
}
restoreLocalStorage();

const makeRule = (id: string, pattern = `${id}.example.com`): Rule => ({
  id,
  enable: true,
  rule: pattern,
  type: "domain",
});

const makeGroup = (id: string, rules: Rule[] = []): Group => ({
  id,
  name: `group-${id}`,
  color: "#ffffff",
  interface: "all",
  enable: true,
  priority: 300,
  rules,
});

const createStore = (groups: Group[] = []) => {
  const store = new GroupsStore();
  store.data.splice(0, store.data.length, ...structuredClone(groups));
  store.dataRevision = 0;
  store.open_state = {};
  for (const group of store.data) {
    store.open_state[group.id] = false;
  }
  return store;
};

const groupIds = (store: InstanceType<typeof GroupsStore>) => store.data.map((group) => group.id);
const ruleIds = (store: InstanceType<typeof GroupsStore>, groupIndex: number) =>
  store.data[groupIndex]?.rules.map((rule) => rule.id) ?? [];

const withPatchedGlobal = async <T>(key: string, value: unknown, action: () => T | Promise<T>) => {
  const restore = patchGlobal(key, value);
  try {
    return await action();
  } finally {
    restore();
  }
};

describe("GroupsStore mutations and validation", () => {
  it("valid_rules derives validity from rule data including collapsed groups", () => {
    const store = createStore([makeGroup("g1", [makeRule("r1", "example.com")])]);
    assert.strictEqual(store.valid_rules, true);

    store.data[0].rules[0].rule = "";
    assert.strictEqual(store.valid_rules, true);

    store.data[0].rules[0].rule = "   ";
    assert.strictEqual(store.valid_rules, true);

    store.data[0].rules[0].rule = "bad..domain";
    assert.strictEqual(store.valid_rules, false);

    store.data[0].rules[0].rule = "example.org";
    assert.strictEqual(store.valid_rules, true);
  });

  it("checks the edited pattern without revisiting the valid prefix or losing later errors", () => {
    const store = createStore();
    const rules = Array.from({ length: 100 }, (_, i) => makeRule(String(i)));
    rules[99].rule = "bad..last";
    store.tracker.reset([makeGroup("g1", rules)]);
    assert.equal(store.invalidRulePanels.get("g1"), 99);
    let reads = 0;
    Object.defineProperty(store.tracker.rawData[0].rules[0], "rule", {
      get() {
        reads++;
        return "0.example.com";
      },
    });
    function edit(index: number, value: string) {
      store.data[0].rules[index].rule = value;
      store.patternChanged(0, index);
    }
    edit(80, "bad..earlier");
    assert.equal(store.invalidRulePanels.get("g1"), 80);
    edit(95, "bad..later");
    assert.equal(store.hasChanges, true);
    edit(80, "80.example.com");
    assert.equal(store.invalidRulePanels.get("g1"), 95);
    edit(95, "95.example.com");
    assert.equal(store.invalidRulePanels.get("g1"), 99);
    assert.equal(store.hasChanges, false);
    edit(99, "valid.example.com");
    assert.equal(store.valid_rules, true);
    assert.equal(reads, 0);
    store.data[0].rules.reverse();
    assert.equal(store.valid_rules, true);
    assert.ok(reads > 0);
  });

  it("markDataRevision increments revision counter", () => {
    const store = createStore();
    store.markDataRevision();
    store.markDataRevision();
    assert.strictEqual(store.dataRevision, 2);
  });

  it("addGroup prepends group, adds default rule and opens it", async () => {
    const store = createStore([makeGroup("g1", [makeRule("r1")])]);

    await withPatchedGlobal("document", { querySelector: () => null }, async () => {
      await store.addGroup();
    });

    assert.strictEqual(store.data.length, 2);
    assert.strictEqual(store.data[0].rules.length, 1);
    assert.strictEqual(store.open_state[store.data[0].id], true);
    assert.deepStrictEqual(groupIds(store).slice(1), ["g1"]);
    assert.strictEqual(store.dataRevision, 2);
  });

  it("deleteGroup respects confirm and removes open_state entry", async () => {
    const store = createStore([makeGroup("g1"), makeGroup("g2")]);
    store.open_state.g1 = true;
    store.open_state.g2 = true;

    await withPatchedGlobal(
      "confirm",
      () => false,
      () => {
        store.deleteGroup(0);
        assert.deepStrictEqual(groupIds(store), ["g1", "g2"]);
        assert.strictEqual(store.dataRevision, 0);
      },
    );

    await withPatchedGlobal(
      "confirm",
      () => true,
      () => {
        store.deleteGroup(0);
        assert.deepStrictEqual(groupIds(store), ["g2"]);
        assert.strictEqual("g1" in store.open_state, false);
        assert.strictEqual(store.dataRevision, 1);
      },
    );
  });

  it("changeGroupIndex supports before/after and clamps target indexes", () => {
    const store = createStore([makeGroup("a"), makeGroup("b"), makeGroup("c")]);

    store.changeGroupIndex(0, 2, "before");
    assert.deepStrictEqual(groupIds(store), ["b", "a", "c"]);

    store.changeGroupIndex(0, 99, "after");
    assert.deepStrictEqual(groupIds(store), ["a", "c", "b"]);

    store.changeGroupIndex(0, 0, "before");
    assert.deepStrictEqual(groupIds(store), ["a", "c", "b"]);
    assert.strictEqual(store.dataRevision, 2);
  });

  it("handleGroupSlotDrop applies group reorder semantics", () => {
    const store = createStore([makeGroup("a"), makeGroup("b"), makeGroup("c")]);

    store.handleGroupSlotDrop(
      { group_id: "a", group_index: 0, name: "group-a", color: "#111111", count: 0 },
      { group_index: 2, insert: "before" },
    );

    assert.deepStrictEqual(groupIds(store), ["b", "a", "c"]);
    assert.strictEqual(store.dataRevision, 1);
  });

  it("addRuleToGroup prepends and keeps empty rules valid", async () => {
    const store = createStore([makeGroup("g1", [makeRule("r1")])]);

    await store.addRuleToGroup(0, makeRule("r2", ""), false);
    assert.deepStrictEqual(ruleIds(store, 0), ["r2", "r1"]);
    assert.strictEqual(store.valid_rules, true);
    assert.strictEqual(store.dataRevision, 1);

    await store.addRuleToGroup(99, makeRule("r3"), false);
    assert.deepStrictEqual(ruleIds(store, 0), ["r2", "r1"]);
    assert.strictEqual(store.dataRevision, 1);
  });

  it("deleteRuleFromGroup removes by index and keeps out-of-range behavior", () => {
    const store = createStore([makeGroup("g1", [makeRule("r1"), makeRule("r2"), makeRule("r3")])]);

    store.deleteRuleFromGroup(0, 1);
    assert.deepStrictEqual(ruleIds(store, 0), ["r1", "r3"]);
    assert.strictEqual(store.dataRevision, 1);

    store.deleteRuleFromGroup(0, 99);
    assert.deepStrictEqual(ruleIds(store, 0), ["r1", "r3"]);
    assert.strictEqual(store.dataRevision, 2);
  });

  it("changeRuleIndex reorders rules inside and across groups", () => {
    const store = createStore([
      makeGroup("g1", [makeRule("a"), makeRule("b"), makeRule("c")]),
      makeGroup("g2", [makeRule("d")]),
    ]);

    store.changeRuleIndex(0, 0, 0, 2, "c", "before");
    assert.deepStrictEqual(ruleIds(store, 0), ["b", "a", "c"]);

    store.changeRuleIndex(0, 0, 1, 0, "d", "after");
    assert.deepStrictEqual(ruleIds(store, 0), ["a", "c"]);
    assert.deepStrictEqual(ruleIds(store, 1), ["d", "b"]);
    assert.strictEqual(store.dataRevision, 2);
  });

  it("sortGroupRules and restoreGroupRulesOrder update order with return flags", () => {
    const store = createStore([
      makeGroup("g1", [makeRule("r1", "beta.example.com"), makeRule("r2", "alpha.example.com")]),
    ]);
    const initial = ruleIds(store, 0);

    const sorted = store.sortGroupRules(0, "asc");
    assert.strictEqual(sorted, true);
    assert.deepStrictEqual(ruleIds(store, 0), ["r2", "r1"]);

    const restored = store.restoreGroupRulesOrder(0, initial);
    assert.strictEqual(restored, true);
    assert.deepStrictEqual(ruleIds(store, 0), initial);

    const failed = store.restoreGroupRulesOrder(0, ["missing"]);
    assert.strictEqual(failed, false);
  });

  it("config import prepends in source order and replace resets open panels", async () => {
    const store = createStore([makeGroup("base")]);
    (await store.prepareImport([], false)).commit();
    assert.deepStrictEqual(groupIds(store), ["base"]);
    assert.equal(store.dataRevision, 0);

    (await store.prepareImport([makeGroup("g1"), makeGroup("g2")], false)).commit();
    assert.deepStrictEqual(
      store.data.map((g) => g.name),
      ["group-g1", "group-g2", "group-base"],
    );
    const firstId = store.data[0].id;
    assert.equal(store.open_state[firstId], undefined);
    assert.equal(store.open_state[store.data[1].id], undefined);
    store.open_state[firstId] = true;
    (await store.prepareImport([makeGroup("new1")], true)).commit();
    assert.deepStrictEqual(
      store.data.map((g) => g.name),
      ["group-new1"],
    );
    assert.equal(firstId in store.open_state, false);
    assert.equal(store.open_state[store.data[0].id], undefined);
  });

  it("imports many config groups in one reversible edit and rejects concurrent edits", async () => {
    const store = createStore();
    store.tracker.reset([makeGroup("base", [makeRule("keep")])]);
    const revision = store.tracker.revision;
    const groups = Array.from({ length: 80 }, () => makeGroup("base", [makeRule("keep")]));
    const pending = store.prepareImport(groups, false);
    assert.deepEqual(groupIds(store), ["base"]);
    (await pending).commit();
    assert.equal(store.tracker.revision, revision + 1);
    const ids = store.data.flatMap((group) => [group.id, group.rules[0].id]);
    assert.equal(new Set(ids).size, 162);
    assert.equal(store.data.at(-1)?.id, "base");
    store.data.splice(0, 80);
    assert.equal(store.tracker.isDirty, false);
    const stale = store.prepareImport(groups, true);
    store.data[0].name = "my change";
    assert.throws((await stale).commit, /Configuration changed/);
    assert.equal(store.data[0].name, "my change");
    assert.equal(store.data.length, 1);
  });

  it("addRulesToGroup prepends rules and no-ops for empty or invalid target", async () => {
    const store = createStore([makeGroup("g1", [makeRule("r1")])]);

    await store.addRulesToGroup(0, []);
    assert.deepStrictEqual(ruleIds(store, 0), ["r1"]);
    assert.strictEqual(store.dataRevision, 0);

    await store.addRulesToGroup(0, [makeRule("r2"), makeRule("r3")]);
    assert.deepStrictEqual(ruleIds(store, 0), ["r2", "r3", "r1"]);
    assert.strictEqual(store.dataRevision, 1);

    await store.addRulesToGroup(99, [makeRule("r4")]);
    assert.deepStrictEqual(ruleIds(store, 0), ["r2", "r3", "r1"]);
    assert.strictEqual(store.dataRevision, 1);
  });

  it("toConfigPayload returns detached snapshot of current groups", () => {
    const store = createStore([makeGroup("g1", [makeRule("r1")])]);

    const payload = store.toConfigPayload();
    payload.groups[0].name = "mutated";
    payload.groups[0].rules[0].rule = "mutated.example.com";

    assert.strictEqual(store.data[0].name, "group-g1");
    assert.strictEqual(store.data[0].rules[0].rule, "r1.example.com");
  });

  it("persistChanges strips empty rules from saved payload and store state", async () => {
    const store = createStore([
      makeGroup("g1", [makeRule("r1", ""), makeRule("r2", "example.com"), makeRule("r3", "   ")]),
    ]);
    let savedBody: { groups: Group[] } | null = null;

    await withPatchedGlobal(
      "fetch",
      async (_input: string | URL, init?: RequestInit) => {
        savedBody = JSON.parse(String(init?.body ?? "{}"));
        return new Response(JSON.stringify({ status: "ok" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
      async () => {
        const ok = await store.persistChanges();
        assert.strictEqual(ok, true);
      },
    );

    assert.deepStrictEqual(
      savedBody?.groups[0].rules.map((rule) => rule.id),
      ["r2"],
    );
    assert.deepStrictEqual(ruleIds(store, 0), ["r2"]);
    assert.strictEqual(store.tracker.isDirty, false);
    assert.strictEqual(store.hasChanges, false);

    // Adding an empty or whitespace-only rule leaves effective config unchanged
    await store.addRuleToGroup(0, makeRule("r4", ""), false);
    assert.strictEqual(store.hasChanges, false);
    store.data[0].rules[0].rule = "   ";
    assert.strictEqual(store.hasChanges, false);

    // Filling a pattern or clearing an existing saved rule marks changes dirty
    store.data[0].rules[0].rule = "new.example.com";
    assert.strictEqual(store.hasChanges, true);

    store.data[0].rules[0].rule = "";
    assert.strictEqual(store.hasChanges, false);

    store.data[0].rules[1].rule = "";
    assert.strictEqual(store.hasChanges, true);
  });

  it("a changed priority is an unsaved change", () => {
    const store = createStore();
    store.tracker.reset([makeGroup("g1")]);
    assert.strictEqual(store.hasChanges, false);
    store.data[0].priority = 301;
    assert.strictEqual(store.hasChanges, true);
    store.data[0].priority = 300;
    assert.strictEqual(store.hasChanges, false);
  });

  it("addGroup waits for in-flight mount and fetchInterfaces before assigning default interface", async () => {
    const store = createStore();
    interfaces.list = [];

    let resolveGroups!: (res: Response) => void;
    let resolveIfaces!: (res: Response) => void;
    const mockFetch = (input: string | URL) => {
      const url = String(input);
      if (url.includes("/groups?with_rules=true")) {
        return new Promise<Response>((resolve) => {
          resolveGroups = resolve;
        });
      }
      if (url.includes("/system/interfaces")) {
        return new Promise<Response>((resolve) => {
          resolveIfaces = resolve;
        });
      }
      throw new Error(`Unexpected request: ${url}`);
    };

    try {
      await withPatchedGlobal("document", { querySelector: () => null }, async () => {
        await withPatchedGlobal("fetch", mockFetch, async () => {
          const mountPromise = store.mount();
          const ifacesPromise = fetchInterfaces();
          const addPromise = store.addGroup();

          resolveGroups(
            new Response(JSON.stringify({ groups: [makeGroup("existing")] }), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
          );
          await mountPromise;

          resolveIfaces(
            new Response(JSON.stringify({ interfaces: [{ id: "blackhole" }, { id: "nwg0" }] }), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
          );
          await Promise.all([ifacesPromise, addPromise]);

          assert.strictEqual(store.data.length, 2);
          assert.strictEqual(store.data[0].interface, "blackhole");
          assert.strictEqual(store.data[1].id, "existing");
        });
      });
    } finally {
      interfaces.list = [];
    }
  });
});

describe("SubscriptionsStore config import/export", () => {
  const makeSubscription = (id: string, url: string) => ({
    id,
    name: `sub-${id}`,
    interface: "wg0",
    fetchInterface: "wan0",
    enable: true,
    url,
    lastUpdate: 1700000000,
    interval: 86400,
    rules: [{ id: "11223344", enable: true, rule: "example.com", type: "domain" }],
  });

  it("toConfigPayload returns detached normalized subscriptions without rules", () => {
    const store = new SubscriptionsStore();
    store.data.splice(
      0,
      store.data.length,
      makeSubscription("a1b2c3d4", " https://a.example/list "),
    );

    // Config export only needs subscription metadata, even for large lists.
    Object.defineProperty(store.tracker.rawData[0].rules[0], "rule", {
      get() {
        throw new Error("export read a subscription rule");
      },
    });
    const exported = store.toConfigPayload();
    assert.strictEqual(exported.length, 1);
    assert.strictEqual(exported[0].url, "https://a.example/list");
    assert.strictEqual("rules" in exported[0], false);
    assert.strictEqual("lastUpdate" in exported[0], false);

    exported[0].name = "mutated";
    assert.strictEqual(store.data[0].name, "sub-a1b2c3d4");
  });

  it("importSubscriptions fetches rules for append/replace and tolerates fetch failures", async () => {
    const store = new SubscriptionsStore();
    const initial = makeSubscription("a1b2c3d4", "https://existing.example/list.txt");
    store.tracker.reset([initial]);

    const calls: string[] = [];
    const okSub = { ...makeSubscription("b2c3d4e5", " https://new.example/list.txt "), rules: [] };
    const failingSub = {
      ...makeSubscription("c3d4e5f6", "https://down.example/list.txt"),
      rules: [],
    };

    const mockFetch = async (input: string | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("down.example")) return new Response("fail", { status: 502 });
      const rule = calls.length > 2 ? "replaced.example.com" : "fetched.example.com";
      return new Response(
        JSON.stringify({ rules: [{ id: "99887766", enable: true, rule, type: "domain" }] }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    await withPatchedGlobal("fetch", mockFetch, async () => {
      const first = await store.prepareImport([okSub, failingSub], false);
      first.commit();
      const failed = first.failed;
      assert.strictEqual(failed, 1);
      assert.strictEqual(calls.length, 2);
      assert.ok(calls[0].includes("url=https%3A%2F%2Fnew.example%2Flist.txt"));
      assert.ok(calls[0].includes("fetchInterface=wan0"));
      assert.strictEqual(store.data.length, 3);
      assert.strictEqual(store.data[0].url, "https://new.example/list.txt");
      assert.strictEqual(store.data[0].rules[0].rule, "fetched.example.com");
      assert.notStrictEqual(store.data[0].id, okSub.id);
      assert.notStrictEqual(store.data[0].rules[0].id, "99887766");
      assert.ok((store.data[0].lastUpdate ?? 0) > 0);
      assert.deepStrictEqual(store.data[1].rules, []);
      assert.strictEqual(store.data[1].lastUpdate, 0);
      assert.strictEqual(store.tracker.isDirty, true);

      const replacement = await store.prepareImport([okSub], true);
      replacement.commit();
      const replaceFailed = replacement.failed;
      assert.strictEqual(replaceFailed, 0);
      assert.strictEqual(store.data.length, 1);
      assert.strictEqual(store.data[0].rules[0].rule, "replaced.example.com");
    });
  });

  it("caches valid_rules per subscription and updates on invalidateRulesValidity or delete", () => {
    const store = new SubscriptionsStore();
    store.tracker.reset([
      makeSubscription("a1b2c3d4", "https://one.example/list.txt"),
      makeSubscription("b2c3d4e5", "https://two.example/list.txt"),
    ]);

    assert.strictEqual(store.valid_rules, true);

    store.data[0].rules[0].type = "subnet";
    store.invalidateRulesValidity(0);
    assert.strictEqual(store.valid_rules, false);

    store.deleteSubscription(0, true);
    assert.strictEqual(store.valid_rules, true);
  });

  it("persistChanges re-fetches rules when subscription URL changed and aborts on fetch error", async () => {
    const store = new SubscriptionsStore();
    store.tracker.reset([
      makeSubscription("a1b2c3d4", "https://old.example/list.txt"),
      makeSubscription("b2c3d4e5", "https://keep.example/list.txt"),
    ]);

    const calls: { method: string; url: string }[] = [];
    let savedSubscriptions: Subscription[] | null = null;
    let failRules = false;

    const mockFetch = async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ method, url });
      if (url.includes("/subscriptions/rules?")) {
        if (failRules)
          return new Response(JSON.stringify({ error: "upstream down" }), { status: 502 });
        return new Response(
          JSON.stringify({
            rules: [{ id: "99887766", enable: true, rule: "fresh.example.com", type: "domain" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (method === "PUT") {
        savedSubscriptions = JSON.parse(String(init?.body)).subscriptions;
        return new Response(JSON.stringify({ status: "ok" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    };

    await withPatchedGlobal("fetch", mockFetch, async () => {
      store.data[0].url = " https://new.example/list.txt ";
      store.data[1].name = "Renamed only";

      failRules = true;
      assert.strictEqual(await store.persistChanges(), false);
      assert.strictEqual(savedSubscriptions, null);
      assert.strictEqual(store.tracker.isDirty, true);

      failRules = false;
      calls.length = 0;
      assert.strictEqual(await store.persistChanges(), true);
      assert.strictEqual(calls.filter((c) => c.url.includes("/subscriptions/rules?")).length, 1);
      assert.ok(calls[0].url.includes("url=https%3A%2F%2Fnew.example%2Flist.txt"));
      assert.ok(calls[0].url.includes("fetchInterface=wan0"));
      assert.strictEqual(savedSubscriptions?.[0].url, "https://new.example/list.txt");
      assert.strictEqual(savedSubscriptions?.[0].rules[0].rule, "fresh.example.com");
      assert.ok((savedSubscriptions?.[0].lastUpdate ?? 0) > 100);
      assert.strictEqual(savedSubscriptions?.[1].rules[0].rule, "example.com");
      assert.strictEqual(store.data[0].rules[0].rule, "fresh.example.com");
      assert.strictEqual(store.tracker.isDirty, false);
    });
  });
});
