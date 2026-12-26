export type DuplicateConflict = {
  ruleId: string;
  rulePattern: string;
  ruleType: string;
  groupId: string;
  groupName: string;
  groupColor: string;
  totalRulesWithSameKey: number;
};

export type Rule = { id: string; type: string; rule: string };
export type Group<R> = { id: string; name: string; color?: string; rules: readonly R[] };
export type Key<R> = (rule: R, groupId: string) => string;

export class DuplicateIndex {
  readonly ruleIds = new Set<string>();
  readonly groupIds = new Set<string>();
  readonly keysByGroup = new Map<string, Set<string>>();
  readonly conflictsByKey = new Map<string, DuplicateConflict[]>();
  readonly cached = new Map<string, DuplicateConflict[]>();
  forGroup(groupId: string): DuplicateConflict[] {
    const cached = this.cached.get(groupId);
    if (cached) return cached;
    const keys = this.keysByGroup.get(groupId);
    if (!keys) return [];
    const conflicts: DuplicateConflict[] = [];
    for (const key of [...keys].sort((a, b) => a.localeCompare(b))) {
      const matching = this.conflictsByKey.get(key) ?? [];
      for (const conflict of matching) if (conflict.groupId !== groupId) conflicts.push(conflict);
      for (const conflict of matching) if (conflict.groupId === groupId) conflicts.push(conflict);
    }
    // Visiting many groups must not accumulate another O(groups × rules) cache.
    if (this.cached.size >= 2) this.cached.delete(this.cached.keys().next().value!);
    this.cached.set(groupId, conflicts);
    return conflicts;
  }
}

function* sortConflicts(
  conflicts: DuplicateConflict[],
): Generator<void, DuplicateConflict[], void> {
  // All entries here share a key. The menu orders keys and puts its own
  // group last when it assembles the visible conflicts.
  const compare = (a: DuplicateConflict, b: DuplicateConflict) =>
    a.groupName.localeCompare(b.groupName) ||
    a.rulePattern.localeCompare(b.rulePattern) ||
    a.ruleId.localeCompare(b.ruleId);
  if (conflicts.length < 256) return conflicts.sort(compare);
  // A single shared pattern can itself contain 100k matches. Built-in sort
  // cannot yield; merge in bounded pieces for the background index builder.
  let source = conflicts;
  let target = new Array<DuplicateConflict>(conflicts.length);
  let operations = 0;
  for (let width = 1; width < conflicts.length; width *= 2) {
    for (let start = 0; start < conflicts.length; start += width * 2) {
      const middle = Math.min(start + width, conflicts.length);
      const end = Math.min(start + width * 2, conflicts.length);
      let left = start;
      let right = middle;
      for (let index = start; index < end; index++) {
        target[index] =
          left < middle && (right >= end || compare(source[left], source[right]) <= 0)
            ? source[left++]
            : source[right++];
        if (++operations % 256 === 0) yield;
      }
    }
    [source, target] = [target, source];
  }
  return source;
}

export function* indexDuplicates<R extends Rule>(
  data: readonly Group<R>[],
  keyFor?: Key<R>,
): Generator<void, DuplicateIndex, void> {
  const index = new DuplicateIndex();
  type Entry = { rule: R; group: Group<R> };
  const byType = new Map<string, Map<string, Entry | Entry[]>>();
  const duplicates: { key: string; rules: Entry[] }[] = [];

  let visited = 0;
  for (const group of data) {
    for (const rule of group.rules) {
      if (++visited % 256 === 0) yield;
      if (!rule.rule.trim()) continue;
      // Reuse the original strings until a second occurrence needs a menu key.
      let type = keyFor ? "" : rule.type;
      let pattern = keyFor ? keyFor(rule, group.id) : rule.rule;
      // Preserve type:pattern identity even for unknown types imported with a colon.
      const colon = type.indexOf(":");
      if (colon >= 0) {
        pattern = `${type.slice(colon + 1)}:${pattern}`;
        type = type.slice(0, colon);
      }
      let seen = byType.get(type);
      if (!seen) {
        seen = new Map();
        byType.set(type, seen);
      }
      const previous = seen.get(pattern);
      const entry = { rule, group };
      if (!previous) seen.set(pattern, entry);
      else if (Array.isArray(previous)) previous.push(entry);
      else {
        const rules = [previous, entry];
        seen.set(pattern, rules);
        duplicates.push({ key: keyFor ? pattern : `${type}:${pattern}`, rules });
      }
    }
  }

  for (const { key, rules } of duplicates) {
    yield;
    const conflicts: DuplicateConflict[] = [];
    for (const { group, rule } of rules) {
      index.ruleIds.add(rule.id);
      index.groupIds.add(group.id);
      let keys = index.keysByGroup.get(group.id);
      if (!keys) {
        keys = new Set<string>();
        index.keysByGroup.set(group.id, keys);
      }
      keys.add(key);
      conflicts.push({
        ruleId: rule.id,
        rulePattern: rule.rule,
        ruleType: rule.type,
        groupId: group.id,
        groupName: group.name || "",
        groupColor: group.color || "#ffffff",
        totalRulesWithSameKey: rules.length,
      });
      if (++visited % 256 === 0) yield;
    }
    // Sort each shared key once. An open menu only needs to concatenate
    // these groups, with its own group's entries at the end of each key.
    index.conflictsByKey.set(key, yield* sortConflicts(conflicts));
  }

  return index;
}
