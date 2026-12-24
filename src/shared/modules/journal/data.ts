import { DEFAULT_GROUP_PRIORITY, DEFAULT_SUBSCRIPTION_PRIORITY } from "../../utils/priority";

export type JournalQuery = {
  id: number;
  time_ms: number;
  client: string;
  endpoint?: string;
  domain: string;
  qtype: number | string;
  protocol: string;
  responseError?: string;
  match_id?: string;
};

export type DomainSummary = {
  domain: string;
  count: number;
  clients: string[];
  lastTime: number;
};

export function filterDnsQueries<T extends JournalQuery>(
  queries: T[],
  search: string,
  client: string,
  matches?: (row: T, text: string) => boolean,
): T[] {
  const text = search.trim().toLocaleLowerCase();
  return queries.filter(
    (row) =>
      (!client || row.client === client) &&
      (matches ? matches(row, text) : !text || row.domain.toLocaleLowerCase().includes(text)),
  );
}

/* Group the full filtered history, including offscreen rows. */
export function groupDnsQueries(queries: JournalQuery[]): DomainSummary[] {
  const byDomain = new Map<
    string,
    { domain: string; count: number; clients: Set<string>; lastTime: number }
  >();
  for (const row of queries) {
    const key = row.domain.toLocaleLowerCase();
    const item = byDomain.get(key) ?? {
      domain: row.domain,
      count: 0,
      clients: new Set<string>(),
      lastTime: row.time_ms,
    };
    item.count++;
    item.clients.add(row.client);
    item.lastTime = Math.max(item.lastTime, row.time_ms);
    byDomain.set(key, item);
  }
  return [...byDomain.values()]
    .map((item) => ({
      domain: item.domain,
      count: item.count,
      clients: [...item.clients].sort(),
      lastTime: item.lastTime,
    }))
    .sort(
      (a, b) => b.count - a.count || b.lastTime - a.lastTime || a.domain.localeCompare(b.domain),
    );
}

/** Two states only: newest first by default, oldest first after a click. */
export type DnsTimeSort = "desc" | "asc";

export function nextDnsTimeSort(direction: DnsTimeSort): DnsTimeSort {
  return direction === "desc" ? "asc" : "desc";
}

/** Sort the complete display view without mutating the ingest ring.
 * Stable ties retain the source view order. Build related-query bursts before sorting
 * so changing direction cannot change their membership or anchor time. */
export function sortDnsByTime<T>(
  rows: readonly T[],
  direction: DnsTimeSort,
  timestamp: (row: T) => number,
): T[] {
  const sign = direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => sign * (timestamp(a) - timestamp(b)));
}

/** Equal counts keep the most recently requested domain first. */
export function sortDnsByCount(
  rows: readonly DomainSummary[],
  direction: DnsTimeSort,
): DomainSummary[] {
  const sign = direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => sign * (a.count - b.count) || b.lastTime - a.lastTime);
}

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
export function sortDnsByDomain<T extends { domain: string }>(
  rows: readonly T[],
  direction: DnsTimeSort,
) {
  const sign = direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => sign * collator.compare(a.domain, b.domain));
}

export type RuleSource = {
  name: string;
  aliases?: string[];
  winner?: { kind: "group" | "subscription"; id: string };
};

type JournalRule = { id: string; type: string; rule: string; enable: boolean };

export type JournalAddition = {
  groupId: string;
  name: string;
  color?: string;
  ruleId: string;
  type: string;
  pattern: string;
};

export type JournalRules = {
  groups: readonly {
    id: string;
    name: string;
    enable: boolean;
    interface: string;
    profile?: string;
    color?: string;
    priority?: number;
    rules: readonly JournalRule[];
  }[];
  subscriptions?: readonly { id: string; name: string; priority?: number }[];
  busy: boolean;
  add: (index: number, type: string, rule: string) => Promise<string | undefined>;
  open: (groupId: string, ruleId: string) => void;
};

/** Higher priority wins; ties favor groups over subscriptions, then later groups. */
export function journalRuleOverride(
  winner: RuleSource["winner"],
  groupId: string,
  { groups, subscriptions }: Pick<JournalRules, "groups" | "subscriptions">,
): (NonNullable<RuleSource["winner"]> & { name: string }) | null {
  if (!winner) return null;
  const selectedIndex = groups.findIndex((group) => group.id === groupId);
  if (selectedIndex === -1) return null;
  const selectedPriority = groups[selectedIndex].priority ?? DEFAULT_GROUP_PRIORITY;

  if (winner.kind === "subscription") {
    const subscription = subscriptions?.find((item) => item.id === winner.id);
    return subscription &&
      (subscription.priority ?? DEFAULT_SUBSCRIPTION_PRIORITY) > selectedPriority
      ? { kind: winner.kind, id: subscription.id, name: subscription.name }
      : null;
  }

  const winnerIndex = groups.findIndex((group) => group.id === winner.id);
  if (winnerIndex === -1 || winnerIndex === selectedIndex) return null;
  const group = groups[winnerIndex];
  const lead = (group.priority ?? DEFAULT_GROUP_PRIORITY) - selectedPriority;
  return lead > 0 || (lead === 0 && winnerIndex > selectedIndex)
    ? { kind: winner.kind, id: group.id, name: group.name }
    : null;
}

export function journalRuleAdder<R extends JournalRule>(
  store: { addRuleToGroup(index: number, rule: R): Promise<void> } | null | undefined,
  defaultRule: () => R,
): JournalRules["add"] {
  return async (index, type, rule) => {
    if (!store || index < 0) return;
    const item = { ...defaultRule(), type, rule };
    await store.addRuleToGroup(index, item);
    return item.id;
  };
}
