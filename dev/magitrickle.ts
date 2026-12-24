import { Hono } from "hono";
import { serveStatic } from "hono/bun";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { streamSSE } from "hono/streaming";
import { safeParse } from "valibot";

import { interceptionSettingsSchema } from "../src/magitrickle/modules/dns/config";
import type { Group, Interfaces } from "../src/magitrickle/types.ts";
import {
  DEFAULT_GROUP_PRIORITY,
  DEFAULT_SUBSCRIPTION_PRIORITY,
  withPriorityDefault,
} from "../src/shared/utils/priority.ts";

const API_BASE = "/api/v1";

const INTERFACES: Interfaces = {
  interfaces: [
    { id: "nwg0" },
    { id: "longinterf" },
    { id: "eth1" },
    { id: "wg0", name: "WireGuard Interface" },
  ],
};

const groups = Bun.file("./dev/groups.json");
const DATA: { groups: Group[] } = (await groups.exists()) ? await groups.json() : { groups: [] };
DATA.groups = DATA.groups.map((group) => withPriorityDefault(group, DEFAULT_GROUP_PRIORITY));
const SUBSCRIPTIONS = [
  {
    id: "a1b2c3d4",
    name: "Bad Bad Services",
    interface: "blackhole",
    enable: true,
    priority: DEFAULT_SUBSCRIPTION_PRIORITY,
    url: "https://services.should.be.blocked.com",
    lastUpdate: Math.floor(Date.now() / 1000),
    interval: 86400,
    rules: [
      { enable: true, id: "11223344", rule: "google.com", type: "domain" },
      { enable: true, id: "55667788", rule: "facebook.com", type: "domain" },
    ],
  },
];

function randomLogLine() {
  function randomIP(): string {
    return `${Math.round(Math.random() * 255)}.${Math.round(Math.random() * 255)}.${Math.round(
      Math.random() * 255,
    )}.${Math.round(Math.random() * 255)}`;
  }

  const level = randomPick(["trace", "debug", "info", "warn", "error", "fatal", "panic"]);

  return {
    time: new Date().toISOString(),
    level: level,
    error: ["error", "fatal", "panic"].includes(level) ? "random error" : undefined,
    message: ["error", "fatal", "panic"].includes(level)
      ? "error message"
      : `group: ${randomPick(DATA.groups)?.name ?? "-"}, ip: ${randomIP()} > int: ${randomPick(
          INTERFACES.interfaces.map((item) => item.id),
        )}`,
  };
}

let sse_id = 0;

const JOURNAL_EPOCH = Math.random().toString(16).slice(2, 10);
const JOURNAL_SIZE = 1000;
const JOURNAL: any[] = [];
let journalNextId = 1;
const journalListeners = new Set<() => void>();

function domainForRule(rule: { type: string; rule: string }) {
  const sub = randomPick(["www", "api", "cdn", "static", "m"]);
  switch (rule.type) {
    case "namespace":
      return Math.random() < 0.5 ? rule.rule : `${sub}.${rule.rule}`;
    case "wildcard":
      return rule.rule.replaceAll("*", sub).replaceAll("?", "x");
    case "domain":
      return rule.rule;
    default:
      return null;
  }
}

function randomPick<T>(array: T[]): T {
  return array[Math.floor(Math.random() * array.length)];
}

function randomJournalEntry() {
  const type = Math.random() < 0.75 ? "A" : "AAAA";
  const client = `192.168.1.${10 + Math.floor(Math.random() * 20)}:${40000 + Math.floor(Math.random() * 20000)}`;
  const matches: any[] = [];
  let name = randomPick([
    "example.org",
    "news.ycombinator.com",
    "updates.vendor.net",
    "time.cloudflare.com",
    "github.com",
  ]);

  const roll = Math.random();
  if (roll < 0.15 && SUBSCRIPTIONS[0]?.rules?.length) {
    const sub = SUBSCRIPTIONS[0];
    const rule = randomPick(sub.rules);
    name = `www.${rule.rule}`;
    matches.push({
      kind: "subscription",
      id: sub.id,
      name: sub.name,
      ruleId: rule.id,
      ruleType: rule.type,
      rule: rule.rule,
      domain: name,
    });
  }
  if (roll > 0.4) {
    const group = randomPick(DATA.groups);
    const rule = group?.rules?.length ? randomPick(group.rules) : undefined;
    const domain = rule && domainForRule(rule);
    if (rule && domain) {
      name = domain;
      matches.push({
        kind: "group",
        id: group.id,
        name: group.name,
        ruleId: rule.id,
        ruleType: rule.type,
        rule: rule.rule,
        domain,
      });
    }
  }

  const nx = Math.random() < 0.05;
  const answers = nx
    ? []
    : [
        ...(Math.random() < 0.3
          ? [
              {
                name,
                type: "CNAME",
                value: `edge-${Math.floor(Math.random() * 9)}.cdn.example.net`,
                ttl: 300,
              },
            ]
          : []),
        {
          name,
          type,
          value:
            type === "A"
              ? `203.0.113.${Math.floor(Math.random() * 255)}`
              : `2001:db8::${Math.floor(Math.random() * 999)}`,
          ttl: 60 + Math.floor(Math.random() * 600),
        },
      ];

  return {
    id: journalNextId++,
    time: Date.now(),
    client,
    network: Math.random() < 0.9 ? "udp" : "tcp",
    name,
    type,
    rcode: nx ? "NXDOMAIN" : "NOERROR",
    answers,
    matches,
  };
}

function addJournalEntry() {
  JOURNAL.push(randomJournalEntry());
  if (JOURNAL.length > JOURNAL_SIZE) JOURNAL.splice(0, JOURNAL.length - JOURNAL_SIZE);
  journalListeners.forEach((notify) => notify());
}

for (let i = 0; i < 60; i++) addJournalEntry();
(function tick() {
  addJournalEntry();
  setTimeout(tick, Math.round(Math.random() * 1500));
})();

const PORT = Number(Bun.env.MOCK_PORT ?? 6969);
const STATIC_TOKEN = "magitrickle_mock_token_2026";
const AUTH_ENABLED = true;

const app = new Hono();

app.use(logger());
app.use(cors());

// Auth Middleware
app.use(`${API_BASE}/*`, async (c, next) => {
  if (c.req.path === `${API_BASE}/auth` || !AUTH_ENABLED) {
    await next();
    return;
  }

  const authHeader = c.req.header("Authorization");
  if (authHeader !== `Bearer ${STATIC_TOKEN}` && authHeader !== `Bearer disabled`) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  await next();
});

app.get(`${API_BASE}/auth`, async (c) => {
  return c.json({ enabled: AUTH_ENABLED }, 200);
});

app.post(`${API_BASE}/auth`, async (c) => {
  const body = await c.req.json();
  if (body.login === "root" && body.password === "keenetic") {
    return c.json({ token: STATIC_TOKEN });
  }
  return c.json({ error: "Invalid credentials" }, 403);
});

app.get(`${API_BASE}/groups`, (c) => c.json(DATA));
app.put(`${API_BASE}/groups`, async (c) => {
  const { groups } = await c.req.json();
  DATA.groups = groups;
  return c.json({ status: "ok" });
});

app.get(`${API_BASE}/subscriptions`, (c) => c.json({ subscriptions: SUBSCRIPTIONS }));

app.put(`${API_BASE}/subscriptions`, async (c) => {
  const body = await c.req.json();
  SUBSCRIPTIONS.splice(0, SUBSCRIPTIONS.length, ...body.subscriptions);
  return c.json({ status: "ok" });
});

app.post(`${API_BASE}/subscriptions`, async (c) => {
  const body = await c.req.json();
  SUBSCRIPTIONS.push(body);
  return c.json({ status: "ok" });
});

app.get(`${API_BASE}/subscriptions/rules`, (c) => {
  const count = Math.floor(Math.random() * 50) + 5;
  const rules = Array.from({ length: count }).map(() => ({
    enable: true,
    id: Math.random().toString(16).substring(2, 10),
    rule: `mock.rule.${Math.random().toString(36).substring(7)}.com`,
    type: Math.random() < 0.5 ? "namespace" : "domain",
  }));

  return c.json({ rules });
});

app.post(`${API_BASE}/subscriptions/:id/sync`, async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json();
  const index = SUBSCRIPTIONS.findIndex((s) => s.id === id);

  if (index !== -1) {
    const count = Math.floor(Math.random() * 70) + 5;
    const rules = Array.from({ length: count }).map(() => ({
      enable: true,
      id: Math.random().toString(16).substring(2, 10),
      rule: `mock.rule.${Math.random().toString(36).substring(7)}.com`,
      type: Math.random() < 0.5 ? "namespace" : "domain",
    }));

    const updatedSub = {
      ...SUBSCRIPTIONS[index],
      ...body,
      rules: rules,
      lastUpdate: Math.floor(Date.now() / 1000),
    };

    SUBSCRIPTIONS[index] = updatedSub;
    return c.json({ rules: updatedSub.rules, lastUpdate: updatedSub.lastUpdate });
  }
  return c.json({ error: "Subscription not found" }, 404);
});

app.delete(`${API_BASE}/subscriptions/:id`, async (c) => {
  const id = c.req.param("id");
  console.debug("deleting subscription", id);
  const index = SUBSCRIPTIONS.findIndex((s) => s.id === id);
  if (index !== -1) {
    SUBSCRIPTIONS.splice(index, 1);
    return c.json({ status: "ok" });
  }
  return c.json({ error: "Subscription not found" }, 404);
});

app.get(`${API_BASE}/system/interfaces`, (c) => c.json(INTERFACES));

app.get(`${API_BASE}/system/update`, (c) =>
  c.json({
    installed_version: "0.9.3",
    installed_revision: 1,
    asset_suffix: "entware_aarch64-3.10_kn.ipk",
    can_install: true,
    reason: "",
  }),
);
app.get(`${API_BASE}/system/update/status`, (c) => c.json({ stage: "idle" }));
app.post(`${API_BASE}/system/update/install`, async (c) => {
  const body = await c.req.json();
  return c.json(
    {
      stage: "queued",
      job_id: "0123456789abcdef0123456789abcdef",
      tag: body.tag,
    },
    202,
  );
});

let dnsProxySettings = { interceptAll: false, interceptExclude: [] as string[] };
let dnsProxyRevision = 1;
function dnsProxySnapshot() {
  return {
    settings: dnsProxySettings,
    revision: String(dnsProxyRevision),
    context: {
      mode: "auto",
      disableRemap53: false,
      link: ["br0"],
      host: { address: "::", port: 3553 },
      upstream: { address: "127.0.0.1", port: 53 },
    },
    runtime: { mode: dnsProxySettings.interceptAll ? "proxy" : "nfqueue" },
  };
}
app.get(`${API_BASE}/system/dns/proxy`, (c) => c.json(dnsProxySnapshot()));
app.put(`${API_BASE}/system/dns/proxy`, async (c) => {
  const body = await c.req.json();
  if (body.revision !== String(dnsProxyRevision))
    return c.json(
      { ...dnsProxySnapshot(), code: "REVISION_CONFLICT", error: "DNS settings changed" },
      409,
    );
  const parsed = safeParse(interceptionSettingsSchema, body.settings);
  if (!parsed.success)
    return c.json({ code: "INVALID_SETTINGS", error: "Invalid DNS interception settings" }, 400);
  dnsProxySettings = parsed.output;
  dnsProxyRevision++;
  return c.json(dnsProxySnapshot());
});

const KEENETIC_POLICIES = [
  { id: "Policy0", name: "VPN", available: true },
  { id: "Policy1", name: "Gaming", available: true },
  { id: "Policy2", name: "Unready", available: false },
];
let keeneticPolicy = {
  enabled: false,
  policy_id: "",
  mode: "include" as "include" | "exclude",
};

function keeneticPolicyStatus() {
  if (!keeneticPolicy.enabled) {
    return { settings: { ...keeneticPolicy }, runtime: { state: "disabled" } };
  }
  const match = KEENETIC_POLICIES.find((p) => p.id === keeneticPolicy.policy_id);
  if (!match) {
    return {
      settings: { ...keeneticPolicy },
      runtime: { state: "unavailable", reason: "POLICY_NOT_FOUND" },
    };
  }
  if (!match.available) {
    return {
      settings: { ...keeneticPolicy },
      runtime: { state: "unavailable", reason: "POLICY_UNAVAILABLE" },
    };
  }
  return { settings: { ...keeneticPolicy }, runtime: { state: "ready" } };
}

app.get(`${API_BASE}/keenetic/policies`, (c) => c.json({ policies: KEENETIC_POLICIES }));
app.get(`${API_BASE}/keenetic/policy`, (c) => c.json(keeneticPolicyStatus()));
app.put(`${API_BASE}/keenetic/policy`, async (c) => {
  const body = await c.req.json();
  if (
    typeof body?.enabled !== "boolean" ||
    typeof body?.policy_id !== "string" ||
    !["include", "exclude"].includes(body?.mode) ||
    (body.enabled && !body.policy_id)
  ) {
    return c.json({ error: "Invalid policy settings" }, 400);
  }
  keeneticPolicy = {
    enabled: body.enabled,
    policy_id: body.policy_id,
    mode: body.mode,
  };
  return c.json(keeneticPolicyStatus());
});

app.get(`${API_BASE}/dns/journal`, (c) => {
  const [epoch, idStr] = (c.req.header("Last-Event-ID") ?? "").split(":");
  const resumed = epoch === JOURNAL_EPOCH && Number(idStr) < journalNextId;
  let last = resumed ? Number(idStr) : 0;

  return streamSSE(c, async (stream) => {
    let wake: (() => void) | null = null;
    const notify = () => wake?.();
    journalListeners.add(notify);
    stream.onAbort(() => {
      journalListeners.delete(notify);
      wake?.();
    });

    await stream.writeSSE({
      event: "hello",
      data: JSON.stringify({ size: JOURNAL_SIZE, resumed }),
    });
    while (!stream.aborted) {
      for (const entry of JOURNAL.filter((e) => e.id > last)) {
        await stream.writeSSE({
          event: "entry",
          id: `${JOURNAL_EPOCH}:${entry.id}`,
          data: JSON.stringify(entry),
        });
        last = entry.id;
      }
      const next = Promise.withResolvers<void>();
      wake = next.resolve;
      await next.promise;
    }
  });
});
app.get(`${API_BASE}/logs`, async (c) => {
  return streamSSE(c, async (stream) => {
    while (true) {
      await stream.writeSSE({
        data: JSON.stringify(randomLogLine()),
        id: String(sse_id++),
      });
      await stream.sleep(Math.round(Math.random() * 1000));
    }
  });
});

app.get("*", serveStatic({ root: "./dist/magitrickle" }));

export const server = Bun.serve({
  port: PORT,
  hostname: "127.0.0.1",
  fetch: app.fetch,
  idleTimeout: 0,
});
console.log(`running mock server on port ${server.port}...`);
