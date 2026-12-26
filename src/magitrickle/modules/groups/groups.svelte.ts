import { tick, untrack } from "svelte";

import { waitForInterfaces } from "../../../shared/data/interfaces.svelte";
import { t } from "../../../shared/data/locale.svelte";
import { GroupDuplicates } from "../../../shared/modules/groups/group-duplicates.svelte";
import { RuleFocus } from "../../../shared/modules/rule-focus.svelte";
import { RuleSearch } from "../../../shared/modules/rule-search.svelte";
import { ChangeTracker } from "../../utils/change-tracker.svelte";

import { movePanel, moveRule } from "../../../shared/modules/reorder";
import { fetcher } from "../../../shared/utils/fetcher";
import { isValidRule } from "../../../shared/utils/rule-validators";
import { type Group, type Rule } from "../../types";
import { defaultGroup, defaultRule } from "../../utils/defaults";
import { type SortDirection } from "../../utils/rule-sorter";
import {
  cloneGroupsWithNewIds as cloneGroupsWithNewIdsData,
  cloneGroupWithNewIds as cloneGroupWithNewIdsData,
  hasEffectiveGroupChanges,
  prependGroups as prependGroupsData,
  prependRules as prependRulesData,
  restoreGroupRulesOrder as restoreGroupRulesOrderData,
  sortGroupRules as sortGroupRulesData,
  stripEmptyRules,
  toConfigPayload as toConfigPayloadData,
} from "./groups-data";

export const GROUPS_STORE_CONTEXT = Symbol("groups-store");

const IMPORT_RULES_CHUNK_SIZE = 300 as const;
const IMPORT_GROUPS_CLONE_CHUNK_SIZE = 20 as const;
const IMPORT_GROUPS_INSERT_CHUNK_SIZE = 25 as const;

export type GroupDragData = {
  group_id: string;
  group_index: number;
  name: string;
  color: string;
  count: number;
};

export type GroupDropSlotData = {
  group_index: number;
  insert: "before" | "after";
};

type GroupsStoreOptions = {
  onRenderComplete?: () => void;
};

type GroupSort = { sortDirection: SortDirection | null; initialOrderIds: string[] | null };

function checkGroup(invalid: Map<string, number>, group: Group, start = 0) {
  for (let i = start; i < group.rules.length; i++) {
    if (!isValidRule(group.rules[i])) return invalid.set(group.id, i);
  }
  invalid.delete(group.id);
}

export class GroupsStore {
  onRenderComplete?: () => void;

  tracker = $state(new ChangeTracker<Group[]>([]));
  data = $derived.by(() => this.tracker.data);
  dataRevision = $state(0);
  #savedGroups: Group[] = [];
  get hasChanges() {
    if (!this.tracker.isDirty) return false;
    // Only structural edits can add empty drafts that disappear on save.
    if (!this.tracker.hasArrayChanges) return true;
    return untrack(() => hasEffectiveGroupChanges(this.tracker.rawData, this.#savedGroups));
  }
  #validation?: { groups: Group[]; revision: number; invalid: Map<string, number> };
  get invalidRulePanels() {
    const { rawData: groups, revision } = this.tracker;
    if (groups !== this.#validation?.groups || revision !== this.#validation.revision) {
      const invalid = new Map<string, number>();
      untrack(() => groups.forEach((group) => checkGroup(invalid, group)));
      this.#validation = { groups, revision, invalid };
    }
    return this.#validation.invalid;
  }

  // The prefix before the first error is valid. An edit can only invalidate its own row.
  patternChanged(groupIndex: number, index: number) {
    const cache = this.#validation;
    const { rawData, revision } = this.tracker;
    if (!cache || cache.groups !== rawData || cache.revision + 1 !== revision) return;
    const group = rawData[groupIndex];
    const first = cache.invalid.get(group.id) ?? group.rules.length;
    if (index === first) checkGroup(cache.invalid, group, index);
    else if (index < first && !isValidRule(group.rules[index])) cache.invalid.set(group.id, index);
    cache.revision = revision;
  }

  get valid_rules() {
    return !this.invalidRulePanels.size;
  }

  // Sorting must survive unmounting a panel that scrolled out of view.
  #sorting = new WeakMap<Group, GroupSort>();
  sortingFor(group: Group) {
    const previous = this.#sorting.get(group);
    if (previous) return previous;
    const state = $state<GroupSort>({ sortDirection: null, initialOrderIds: null });
    this.#sorting.set(group, state);
    return state;
  }

  open_state = $state<Record<string, boolean>>({});
  readonly focus = new RuleFocus(this);

  readonly search = new RuleSearch(() => this.tracker.rawData);

  fetchError = $state(false);
  dataLoaded = $state(false);

  revealPanel?: (id: string) => Promise<void>;

  isEmptyData = $derived(
    this.dataLoaded &&
      !this.fetchError &&
      !this.search.active &&
      !this.search.pending &&
      this.data.length === 0,
  );
  readonly duplicates = new GroupDuplicates<Rule>(() => this.tracker.rawData, this.focus);
  #mountId = 0;
  #mounting: Promise<void> | null = null;
  #dispose: (() => void) | null = null;

  constructor(options: GroupsStoreOptions = {}) {
    this.onRenderComplete = options.onRenderComplete;
    this.#setupEffects();
  }

  #setupEffects() {
    this.#dispose = $effect.root(() => {
      $effect(() => this.search.update(this.dataRevision));

      $effect(() => {
        if (this.dataLoaded) {
          this.onRenderComplete?.();
        }
      });
    });
  }

  destroy() {
    this.duplicates.cancel();
    this.focus.clear();
    if (this.#dispose) {
      this.#dispose();
      this.#dispose = null;
    }
  }

  mount = () => {
    const id = ++this.#mountId;
    const request = (async () => {
      this.fetchError = false;
      try {
        const fetched =
          (await fetcher.get<{ groups: Group[] }>("/groups?with_rules=true"))?.groups ?? [];
        if (id !== this.#mountId) return;
        this.#savedGroups = structuredClone(fetched);
        this.tracker.reset(fetched);
        this.dataRevision = 0;
      } catch (error) {
        if (id === this.#mountId) {
          this.fetchError = true;
          console.error("Failed to load groups:", error);
        }
      } finally {
        if (id === this.#mountId) {
          this.duplicates.refresh();
          this.dataLoaded = true;
          this.#mounting = null;
        }
      }
    })();
    this.#mounting = request;
    return request;
  };

  async persistChanges() {
    const rawData = stripEmptyRules($state.snapshot(this.data));
    try {
      await fetcher.put("/groups?save=true", { groups: rawData });
      this.#savedGroups = structuredClone(rawData);
      this.tracker.reset(rawData);
      this.markDataRevision();
      return true;
    } catch {
      return false;
    }
  }

  hasRule = (groupId: string, ruleId: string) =>
    this.tracker.rawData.some(
      (group) => group.id === groupId && group.rules.some((rule) => rule.id === ruleId),
    );

  markDataRevision = () => {
    this.dataRevision += 1;
    this.duplicates.schedule();
  };

  async addRuleToGroup(group_index: number, rule: Rule, focus = false) {
    const group = this.data[group_index];
    if (!group) return;
    group.rules.unshift(rule);
    this.markDataRevision();
    this.search.reveal(group.id, rule.id);
    if (!focus) return;
    await tick();
    const el = document.querySelector(
      `.rule[data-group-uuid="${group.id}"][data-uuid="${rule.id}"]`,
    );
    if (el) {
      el.querySelector<HTMLInputElement>("input.pattern-input")?.focus();
    }
  }

  deleteRuleFromGroup = (group_index: number, rule_index: number) => {
    const group = this.data[group_index];
    if (!group) return;
    const removed = group.rules[rule_index];
    group.rules.splice(rule_index, 1);
    if (removed) {
      this.search.removeRule(group.id, removed.id, rule_index);
    }

    this.markDataRevision();
  };

  changeRuleIndex(
    from_group_index: number,
    from_rule_index: number,
    to_group_index: number,
    to_rule_index: number,
    to_rule_id?: string,
    insert: "before" | "after" = "before",
  ) {
    const source = this.data[from_group_index];
    const target = this.data[to_group_index];
    if (!source || !target) return;
    const moved = moveRule(
      source.rules,
      from_rule_index,
      target.rules,
      to_rule_index,
      to_rule_id,
      insert,
    );
    if (!moved) return;
    this.search.moveRule(source.id, target.id, moved.id);
    this.markDataRevision();
  }

  changeGroupIndex(from_index: number, to_index: number, insert: "before" | "after" = "before") {
    if (movePanel(this.data, from_index, to_index, insert)) this.markDataRevision();
  }

  canDropGroup = (source: GroupDragData, target: GroupDropSlotData) => {
    const slot = target.group_index + (target.insert === "after" ? 1 : 0);
    return source.group_index !== slot && source.group_index + 1 !== slot;
  };

  handleGroupSlotDrop = (source: GroupDragData, target: GroupDropSlotData) => {
    if (!this.canDropGroup(source, target)) return;
    this.changeGroupIndex(source.group_index, target.group_index, target.insert);
  };

  async addGroup() {
    await Promise.all([this.#mounting, waitForInterfaces()]);
    const group = defaultGroup();
    this.data.unshift(group);
    this.open_state[group.id] = true;
    this.markDataRevision();
    this.search.reveal(group.id);
    await this.addRuleToGroup(0, defaultRule(), false);
    await tick();
    const selector = '.group-header[data-group-index="0"] input.group-name';
    let name = document.querySelector<HTMLInputElement>(selector);
    if (!name) {
      await this.revealPanel?.(group.id);
      name = document.querySelector<HTMLInputElement>(selector);
    }
    name?.focus();
  }

  deleteGroup = (index: number, confirmed = false) => {
    if (!confirmed && !confirm(t("Delete this group?"))) return;
    const removed = this.data[index];
    this.data.splice(index, 1);
    if (removed) {
      this.search.removePanel(removed.id);
      delete this.open_state[removed.id];
    }
    this.markDataRevision();
  };

  cloneGroupWithNewIds(group: Group): Group {
    return cloneGroupWithNewIdsData(group);
  }

  sortGroupRules(groupIndex: number, direction: SortDirection) {
    const group = this.data[groupIndex];
    if (!group) return false;
    sortGroupRulesData(group, direction);
    this.markDataRevision();
    return true;
  }

  restoreGroupRulesOrder(groupIndex: number, ruleIds: string[]) {
    const group = this.data[groupIndex];
    if (!group) return false;

    const restored = restoreGroupRulesOrderData(group, ruleIds);
    if (!restored) return false;
    this.markDataRevision();
    return true;
  }

  toConfigPayload() {
    return toConfigPayloadData($state.snapshot(this.data));
  }

  async cloneGroupsWithNewIds(groups: Group[]) {
    return cloneGroupsWithNewIdsData(
      groups,
      () => this.#yieldToMain(),
      IMPORT_GROUPS_CLONE_CHUNK_SIZE,
    );
  }

  async addGroups(groups: Group[]) {
    if (!groups.length) return;
    await prependGroupsData(
      this.data,
      groups,
      () => this.#yieldToMain(),
      IMPORT_GROUPS_INSERT_CHUNK_SIZE,
    );
    this.markDataRevision();
  }

  async overwriteGroups(groups: Group[]) {
    this.data.splice(0, this.data.length);
    this.open_state = {};
    await this.addGroups(groups);
    if (!groups.length) {
      this.markDataRevision();
    }
  }

  async addRulesToGroup(groupIndex: number, rules: Rule[]) {
    const group = this.data[groupIndex];
    if (!group || !rules.length) return;

    await prependRulesData(group, rules, () => this.#yieldToMain(), IMPORT_RULES_CHUNK_SIZE);
    this.markDataRevision();
  }

  async #yieldToMain() {
    if (typeof window === "undefined") return;
    const scheduler = (window as Window & { scheduler?: { yield?: () => Promise<void> } })
      .scheduler;
    if (typeof scheduler?.yield === "function") {
      await scheduler.yield();
      return;
    }
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 0);
    });
  }
}
