import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { streamSSE } from "hono/streaming";

import type { JournalEntry } from "../src/magitrickle/modules/journal/types.ts";
import type { Group, Interfaces, Subscription } from "../src/magitrickle/types.ts";
import {
  type CaptureState,
  DNS_HISTORY_MEMORY_LIMIT,
  MAX_DNS_CAPACITY,
} from "../src/shared/modules/journal/capture.ts";
import {
  DEFAULT_GROUP_PRIORITY,
  DEFAULT_SUBSCRIPTION_PRIORITY,
  withPriorityDefault,
} from "../src/shared/utils/priority.ts";

export const API_BASE = "/api/v1";

const STATIC_TOKEN = "magitrickle_mock_token_2026";

const INTERFACES: Interfaces = {
  interfaces: [
    { id: "nwg0" },
    { id: "longinterf" },
    { id: "eth1" },
    { id: "wg0", name: "WireGuard Interface" },
  ],
};

export type MagitrickleMockOptions = {
  authEnabled?: boolean;
  initialGroups?: readonly Group[];
  canInstallUpdate?: boolean;
  logging?: boolean;
};

function randomPick<T>(array: readonly T[]): T {
  return array[Math.floor(Math.random() * array.length)];
}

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

export function createMagitrickleMockApp(options: MagitrickleMockOptions = {}) {
  const authEnabled = options.authEnabled ?? true;
  const canInstallUpdate = options.canInstallUpdate ?? true;

  const data: { groups: Group[] } = {
    groups: structuredClone(options.initialGroups ?? []).map((group) =>
      withPriorityDefault(group, DEFAULT_GROUP_PRIORITY),
    ),
  };

  const subscriptions: Subscription[] = [
    {
      id: "a1b2c3d4",
      name: "Bad Bad Services",
      interface: "blackhole",
      fetchInterface: "",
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
      level,
      error: ["error", "fatal", "panic"].includes(level) ? "random error" : undefined,
      message: ["error", "fatal", "panic"].includes(level)
        ? "error message"
        : `group: ${randomPick(data.groups)?.name ?? "-"}, ip: ${randomIP()} > int: ${randomPick(
            INTERFACES.interfaces.map((item) => item.id),
          )}`,
    };
  }

  let sseId = 0;

  const journal: { entry: JournalEntry; bytes: number }[] = [];
  let journalBytes = 0;
  let journalDropped = 0;
  let journalEpoch = crypto.randomUUID().slice(0, 8);
  let journalNextId = 1;
  let journalTimer: ReturnType<typeof setInterval> | undefined;
  const journalListeners = new Set<() => void>();

  function randomJournalEntry(): JournalEntry {
    const type = Math.random() < 0.75 ? "A" : "AAAA";
    const client = `192.168.1.${10 + Math.floor(Math.random() * 20)}:${40000 + Math.floor(Math.random() * 20000)}`;
    const matches: JournalEntry["matches"] = [];
    let name = randomPick([
      "example.org",
      "news.ycombinator.com",
      "updates.vendor.net",
      "time.cloudflare.com",
      "github.com",
    ]);

    const roll = Math.random();
    if (roll < 0.15 && subscriptions[0]?.rules?.length) {
      const sub = subscriptions[0];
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
    if (roll > 0.4 && data.groups.length) {
      const group = randomPick(data.groups);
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
      id: journalNextId,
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
    const entry = randomJournalEntry();
    // The mock estimates retention using the UTF-8 payload size.
    const bytes = new TextEncoder().encode(JSON.stringify(entry)).length;
    if (bytes > DNS_HISTORY_MEMORY_LIMIT) journalDropped++;
    else {
      while (journalBytes + bytes > DNS_HISTORY_MEMORY_LIMIT || journal.length >= MAX_DNS_CAPACITY)
        journalBytes -= journal.shift()!.bytes;
      journal.push({ entry, bytes });
      journalBytes += bytes;
      journalNextId++;
    }
    journalListeners.forEach((notify) => notify());
  }

  function captureState(): CaptureState {
    return {
      enabled: journalTimer !== undefined,
      capacity: MAX_DNS_CAPACITY,
      memory_limit: DNS_HISTORY_MEMORY_LIMIT,
      memory_used: journalTimer !== undefined ? DNS_HISTORY_MEMORY_LIMIT : 0,
      count: journal.length,
      dropped: journalDropped,
    };
  }

  function clearJournal() {
    journal.length = 0;
    journalBytes = journalDropped = 0;
    journalEpoch = crypto.randomUUID().slice(0, 8);
    journalListeners.forEach((notify) => notify());
  }

  const app = new Hono();

  if (options.logging ?? true) {
    app.use(logger());
    app.use(cors());
  }

  // Auth Middleware
  app.use(`${API_BASE}/*`, async (c, next) => {
    if (c.req.path === `${API_BASE}/auth` || !authEnabled) {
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
    return c.json({ enabled: authEnabled }, 200);
  });

  app.post(`${API_BASE}/auth`, async (c) => {
    const body = await c.req.json<{ login?: string; password?: string }>();
    if (body.login === "root" && body.password === "keenetic") {
      return c.json({ token: STATIC_TOKEN });
    }
    return c.json({ error: "Invalid credentials" }, 403);
  });

  app.get(`${API_BASE}/groups`, (c) => c.json(data));
  app.put(`${API_BASE}/groups`, async (c) => {
    const { groups } = await c.req.json<{ groups: Group[] }>();
    data.groups = groups;
    return c.json({ status: "ok" });
  });

  app.get(`${API_BASE}/subscriptions`, (c) => c.json({ subscriptions }));

  app.put(`${API_BASE}/subscriptions`, async (c) => {
    const body = await c.req.json<{ subscriptions: Subscription[] }>();
    subscriptions.splice(0, subscriptions.length, ...body.subscriptions);
    return c.json({ status: "ok" });
  });

  app.post(`${API_BASE}/subscriptions`, async (c) => {
    const body = await c.req.json<Subscription>();
    subscriptions.push(body);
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
    const body = await c.req.json<Partial<Subscription>>();
    const index = subscriptions.findIndex((s) => s.id === id);

    if (index !== -1) {
      const count = Math.floor(Math.random() * 70) + 5;
      const rules = Array.from({ length: count }).map(() => ({
        enable: true,
        id: Math.random().toString(16).substring(2, 10),
        rule: `mock.rule.${Math.random().toString(36).substring(7)}.com`,
        type: Math.random() < 0.5 ? "namespace" : "domain",
      }));

      const updatedSub = {
        ...subscriptions[index],
        ...body,
        rules,
        lastUpdate: Math.floor(Date.now() / 1000),
      };

      subscriptions[index] = updatedSub;
      return c.json({ rules: updatedSub.rules, lastUpdate: updatedSub.lastUpdate });
    }
    return c.json({ error: "Subscription not found" }, 404);
  });

  app.delete(`${API_BASE}/subscriptions/:id`, async (c) => {
    const id = c.req.param("id");
    const index = subscriptions.findIndex((s) => s.id === id);
    if (index !== -1) {
      subscriptions.splice(index, 1);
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
      can_install: canInstallUpdate,
      reason: canInstallUpdate ? "" : "Updates are disabled in demo mode",
    }),
  );
  app.get(`${API_BASE}/system/update/status`, (c) => c.json({ stage: "idle" }));
  app.post(`${API_BASE}/system/update/install`, async (c) => {
    if (!canInstallUpdate) {
      return c.json({ error: "Updates are disabled in demo mode" }, 403);
    }
    const body = await c.req.json<{ tag?: string }>();
    return c.json(
      {
        stage: "queued",
        job_id: "0123456789abcdef0123456789abcdef",
        tag: body.tag,
      },
      202,
    );
  });

  const keeneticPolicies = [
    { id: "Policy0", name: "VPN", available: true },
    { id: "Policy1", name: "Gaming", available: true },
    { id: "Policy2", name: "Unready", available: false },
  ];
  let keeneticPolicy = {
    enabled: false,
    policy_id: "",
    mode: "include" as "include" | "exclude",
  };
  let keeneticToken = "";

  function keeneticPolicyStatus() {
    if (!keeneticPolicy.enabled) {
      return { settings: { ...keeneticPolicy }, runtime: { state: "disabled" } };
    }
    const match = keeneticPolicies.find((p) => p.id === keeneticPolicy.policy_id);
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

  const keeneticClients: Record<string, string> = {
    "192.168.1.10": "Workstation",
    "192.168.1.11": "Vaultwarden",
    "192.168.1.12": "Phone",
    "192.168.1.15": "Living Room TV",
  };

  app.get(`${API_BASE}/keenetic/policies`, (c) => c.json({ policies: keeneticPolicies }));
  app.get(`${API_BASE}/keenetic/clients`, (c) => c.json({ clients: keeneticClients }));
  app.get(`${API_BASE}/keenetic/policy`, (c) => c.json(keeneticPolicyStatus()));
  app.put(`${API_BASE}/keenetic/policy`, async (c) => {
    const body = await c.req.json<{
      enabled?: unknown;
      policy_id?: unknown;
      mode?: unknown;
    }>();
    if (
      typeof body?.enabled !== "boolean" ||
      typeof body?.policy_id !== "string" ||
      (body.mode !== "include" && body.mode !== "exclude") ||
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

  app.get(`${API_BASE}/keenetic/token`, (c) => c.json({ configured: keeneticToken !== "" }));
  app.put(`${API_BASE}/keenetic/token`, async (c) => {
    const body = await c.req.json<{ token?: unknown }>();
    if (typeof body?.token !== "string") {
      return c.json({ error: "Expected token (string)" }, 400);
    }
    const token = body.token.replace(/\r?\n$/, "");
    if (token !== "" && (token.length > 4096 || /[^\x21-\x7e]/.test(token))) {
      return c.json({ error: "invalid keenetic RCI token" }, 400);
    }
    keeneticToken = token;
    return c.json({ configured: keeneticToken !== "" });
  });
  app.delete(`${API_BASE}/keenetic/token`, (c) => {
    keeneticToken = "";
    return c.json({ configured: false });
  });

  app.get(`${API_BASE}/system/dns/capture`, (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(captureState());
  });
  app.put(`${API_BASE}/system/dns/capture`, async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    if (
      !body ||
      typeof body !== "object" ||
      Object.keys(body).length !== 1 ||
      !("enabled" in body) ||
      typeof body.enabled !== "boolean"
    )
      return c.json({ error: "Expected a boolean enabled flag" }, 400);
    if (body.enabled !== captureState().enabled) {
      clearInterval(journalTimer);
      journalTimer = body.enabled ? setInterval(addJournalEntry, 750) : undefined;
      clearJournal();
    }
    return c.json(captureState());
  });
  app.delete(`${API_BASE}/system/dns/queries`, (c) => {
    clearJournal();
    return c.json({ ...captureState(), cleared: true });
  });

  app.get(`${API_BASE}/dns/journal`, (c) => {
    const [epoch, idStr] = (c.req.header("Last-Event-ID") ?? "").split(":");
    const signal = c.req.raw.signal;
    return streamSSE(c, async (stream) => {
      let seenEpoch: string | undefined;
      let last = 0;
      let dropped = 0;
      let wake = Promise.withResolvers<void>();
      const notify = () => wake.resolve();
      const abort = () => {
        if (!stream.closed) stream.abort();
        notify();
      };
      journalListeners.add(notify);
      stream.onAbort(notify);
      // Hono's streamSSE only wires Request.signal on legacy Bun; hook it for browsers too.
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
      try {
        while (!stream.aborted && !signal.aborted) {
          const retained_from = journal[0]?.entry.id ?? journalNextId;
          if (seenEpoch !== journalEpoch || last < retained_from - 1) {
            const id = Number(idStr);
            const resumed =
              !seenEpoch &&
              epoch === journalEpoch &&
              Number.isSafeInteger(id) &&
              id >= retained_from - 1 &&
              id < journalNextId;
            seenEpoch = journalEpoch;
            last = resumed ? id : retained_from - 1;
            dropped = journalDropped;
            await stream.writeSSE({
              event: "hello",
              data: JSON.stringify({ ...captureState(), size: MAX_DNS_CAPACITY, resumed }),
            });
          } else if (dropped !== journalDropped) {
            dropped = journalDropped;
            await stream.writeSSE({ event: "capture", data: JSON.stringify(captureState()) });
          }
          for (const { entry } of journal.filter(({ entry }) => entry.id > last)) {
            if (stream.aborted || signal.aborted || seenEpoch !== journalEpoch) break;
            await stream.writeSSE({
              event: "entry",
              id: `${seenEpoch}:${entry.id}`,
              data: JSON.stringify({
                ...entry,
                retained_from,
                memory_used: DNS_HISTORY_MEMORY_LIMIT,
              }),
            });
            last = entry.id;
          }
          if (stream.aborted || signal.aborted) break;
          await wake.promise;
          wake = Promise.withResolvers<void>();
        }
      } finally {
        signal.removeEventListener("abort", abort);
        journalListeners.delete(notify);
      }
    });
  });

  app.get(`${API_BASE}/logs`, async (c) => {
    const signal = c.req.raw.signal;
    return streamSSE(c, async (stream) => {
      const abort = () => {
        if (!stream.closed) stream.abort();
      };
      signal.addEventListener("abort", abort, { once: true });
      try {
        while (!stream.aborted && !signal.aborted) {
          await stream.writeSSE({
            data: JSON.stringify(randomLogLine()),
            id: String(sseId++),
          });
          await stream.sleep(Math.round(Math.random() * 1000));
        }
      } finally {
        signal.removeEventListener("abort", abort);
      }
    });
  });

  return app;
}
