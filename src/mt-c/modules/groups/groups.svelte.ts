import { tick } from "svelte";

import { t } from "../../../shared/data/locale.svelte";
import { GroupDuplicates } from "../../../shared/modules/groups/group-duplicates.svelte";
import { RuleFocus } from "../../../shared/modules/rule-focus.svelte";
import { RuleSearch } from "../../../shared/modules/rule-search.svelte";
import { ChangeTracker } from "../../utils/change-tracker.svelte";

import { indexDuplicates, ruleKey } from "../../../shared/modules/groups/duplicates";
import { movePanel, moveRule } from "../../../shared/modules/reorder";
import { overlay, toast } from "../../../shared/utils/events";
import { fetcher } from "../../../shared/utils/fetcher";
import {
  DEFAULT_GROUP_PRIORITY,
  isValidPriority,
  withPriorityDefault,
} from "../../../shared/utils/priority";
import { invalidRulePanels, VALIDATOR_MAP } from "../../../shared/utils/rule-validators";
import { type Group, type Rule } from "../../types";
import { isAcceptedRegex } from "../../utils/accepted-regex";
import { appliedGroups } from "../../utils/applied-save";
import { CooperativeBudget } from "../../utils/cooperative-data";
import { defaultGroup, defaultRule } from "../../utils/defaults";
import { type SortDirection, type SortField } from "../../utils/rule-sorter";
import type { SaveValidationTarget } from "../rules/save-validation";
import {
  compactGroups,
  GroupResponseError,
  isBlankGroupRule,
  prepareGroupSave,
  readGroups,
  snapshotGroupRules,
  type GroupsReply,
} from "./group-payload";
import {
  prependGroups as prependGroupsData,
  restoreGroupRulesOrder as restoreGroupRulesOrderData,
  sortGroupRules as sortGroupRulesData,
  toConfigPayload as toConfigPayloadData,
} from "./groups-data";

export const GROUPS_STORE_CONTEXT = Symbol("groups-store");

export function notifyGroupSave(removed: number, persisted = true) {
  const summary = t("Empty rules removed: {count}").replace("{count}", String(removed));
  if (persisted) toast.success(removed ? `${t("Saved")}. ${summary}` : t("Saved"));
  else if (removed) toast.info(summary);
}

const IMPORT_GROUPS_INSERT_CHUNK_SIZE = 25 as const;

function isGroupRuleValid(rule: Rule, savedRules?: readonly Rule[]) {
  if (!rule.rule.trim()) return isBlankGroupRule(rule);
  return (
    isAcceptedRegex(rule, savedRules) ||
    !VALIDATOR_MAP[rule.type] ||
    VALIDATOR_MAP[rule.type](rule.rule)
  );
}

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
  isActive?: () => boolean;
};

export class GroupsStore {
  onRenderComplete?: () => void;
  private isActive: () => boolean;

  tracker = $state(new ChangeTracker<Group[]>([]));
  #savedRules = new Map<string, Rule[]>();
  #ruleRevisions = new Map<string, string>();
  #loadGeneration = 0;
  #focusGeneration = 0;
  importPending = $state(false);
  delegateSave?: () => Promise<void>;
  saving = $state(false);
  persistencePending = $state(false);
  hasUnsavedChanges = $derived(
    this.tracker.isDirty || this.persistencePending || this.importPending,
  );
  data = $derived.by(() => this.tracker.data);
  dataRevision = $state(0);
  invalidRulePanels = $state.raw(new Set<string>());
  get valid_rules() {
    return this.invalidRulePanels.size === 0;
  }

  #validatedRevision = $state(-1);
  validationPending = $derived(this.#validatedRevision !== this.dataRevision);
  valid_priorities = $derived(this.data.every((group) => isValidPriority(group.priority)));
  hasValidationErrors = $derived(
    !this.valid_rules || !this.valid_priorities || this.data.some((group) => !group.name.trim()),
  );
  canSave = $derived(
    this.hasUnsavedChanges && !this.validationPending && !this.hasValidationErrors && !this.saving,
  );

  *saveValidationTargets(): IterableIterator<SaveValidationTarget> {
    for (const group of this.data) {
      if (!group.name.trim()) yield { panelId: group.id, field: "name" };
      if (!isValidPriority(group.priority)) yield { panelId: group.id, field: "priority" };
      if (this.invalidRulePanels.has(group.id)) {
        for (const rule of group.rules) {
          if (!this.isRuleValid(group.id, rule))
            yield { panelId: group.id, field: "rule", ruleId: rule.id };
        }
      }
    }
  }

  open_state = $state<Record<string, boolean>>({});
  readonly focus = new RuleFocus(this);
  panelState = $state<
    Record<
      string,
      {
        sortField: SortField | null;
        sortDirection: SortDirection;
        initialOrderIds: string[] | null;
      }
    >
  >({});
  ensureGroupVisible?: (groupId: string) => Promise<void>;

  getPanelState(groupId: string) {
    this.panelState[groupId] ??= { sortField: null, sortDirection: "asc", initialOrderIds: null };
    return this.panelState[groupId];
  }

  readonly search = new RuleSearch(
    () => this.tracker.rawData,
    (rule) => this.ruleSearchText(rule),
  );

  fetchError = $state(false);
  dataLoaded = $state(false);

  // Readiness follows loaded data, never the number of mounted virtual rows.
  isAllRendered = $derived(this.dataLoaded);

  isEmptyData = $derived(
    this.dataLoaded &&
      !this.fetchError &&
      !this.search.active &&
      !this.search.pending &&
      this.data.length === 0,
  );
  readonly duplicates = new GroupDuplicates<Rule>(
    () => this.tracker.rawData,
    this.focus,
    (rule, id) => this.getRuleDuplicateKey(rule, id),
  );
  #validationGeneration = 0;
  #dispose: (() => void) | null = null;

  constructor(options: GroupsStoreOptions = {}) {
    this.onRenderComplete = options.onRenderComplete;
    this.isActive = options.isActive ?? (() => true);
    this.#setupEffects();
  }

  #setupEffects() {
    this.#dispose = $effect.root(() => {
      $effect(() => {
        if (typeof window === "undefined" || !this.hasUnsavedChanges) return;

        const handleBeforeUnload = (event: BeforeUnloadEvent) => {
          event.preventDefault();
        };

        window.addEventListener("beforeunload", handleBeforeUnload);
        return () => window.removeEventListener("beforeunload", handleBeforeUnload);
      });

      $effect(() => {
        this.dataRevision;
        if (typeof window === "undefined") return;
        const timer = setTimeout(() => {
          if (this.#validatedRevision !== this.dataRevision) void this.#checkRulesValidityAsync();
        }, 10);
        return () => clearTimeout(timer);
      });

      $effect(() => this.search.update(this.dataRevision));

      $effect(() => {
        if (this.isAllRendered) {
          this.onRenderComplete?.();
        }
      });
    });
  }

  destroy() {
    this.duplicates.cancel();
    this.focus.clear();
    this.#loadGeneration++;
    this.#validationGeneration++;
    if (typeof window !== "undefined") {
      window.removeEventListener("keydown", this.handleSaveShortcut);
    }

    if (this.#dispose) {
      this.#dispose();
      this.#dispose = null;
    }
  }

  mount = async (options: { preserveDrafts?: boolean } = {}) => {
    const generation = ++this.#loadGeneration;
    if (typeof window !== "undefined") {
      window.addEventListener("keydown", this.handleSaveShortcut);
    }
    this.fetchError = false;
    try {
      const { groups: fetched, revisions } = readGroups(
        await fetcher.get<GroupsReply>("/groups?with_rules=true", compactGroups),
      );
      if (generation !== this.#loadGeneration) return;
      if (options.preserveDrafts) this.tracker.rebase(fetched);
      else this.tracker = new ChangeTracker(fetched);
      this.#savedRules = snapshotGroupRules(fetched);
      this.#ruleRevisions = revisions;
      this.markDataRevision();
      if (typeof window !== "undefined") {
        setTimeout(() => {
          if (this.#validatedRevision !== this.dataRevision) void this.#checkRulesValidityAsync();
        }, 10);
      }
    } catch (error) {
      if (generation === this.#loadGeneration) {
        this.fetchError = true;
        console.error("Failed to load groups:", error);
      }
    } finally {
      if (generation === this.#loadGeneration) {
        this.duplicates.refresh();
        this.dataLoaded = true;
      }
    }
  };

  /** Stage editor values against the actual server collection, without saving. */
  stageImport(baseline: readonly Group[], draft: readonly Group[]) {
    const saved = structuredClone([...baseline]).map((group) =>
      withPriorityDefault(group, DEFAULT_GROUP_PRIORITY),
    );
    const next = structuredClone([...draft]).map((group) =>
      withPriorityDefault(group, DEFAULT_GROUP_PRIORITY),
    );
    this.#loadGeneration++;
    this.#savedRules = snapshotGroupRules(saved);
    this.#ruleRevisions.clear();
    this.tracker.reset(saved);
    this.tracker.replaceDraft(next);
    this.fetchError = false;
    this.dataLoaded = true;
    this.markDataRevision();
    this.duplicates.refresh();
  }

  /** Build the replacement offscreen; the page commits all prepared sections together. */
  async prepareImport(baseline: readonly Group[], draft: readonly Group[]) {
    const generation = this.#loadGeneration;
    const revision = this.dataRevision;
    const saved = baseline.map((group) => withPriorityDefault(group, DEFAULT_GROUP_PRIORITY));
    const next = draft.map((group) => withPriorityDefault(group, DEFAULT_GROUP_PRIORITY));
    const tracker = await ChangeTracker.fromDraftAsync(saved, next);
    const savedRules = new Map<string, Rule[]>();
    let deadline = performance.now() + 4;
    for (const group of saved) {
      const rules: Rule[] = [];
      for (const rule of group.rules) {
        rules.push({ ...rule });
        if (rules.length % 256 === 0 && performance.now() >= deadline) {
          await this.#yieldToMain();
          deadline = performance.now() + 4;
        }
      }
      savedRules.set(group.id, rules);
    }
    const invalidPanels = new Set<string>();
    for (const group of next) {
      for (let index = 0; index < group.rules.length; index++) {
        const rule = group.rules[index];
        if (!isGroupRuleValid(rule, savedRules.get(group.id))) {
          invalidPanels.add(group.id);
          break;
        }
        if (index % 256 === 0 && performance.now() >= deadline) {
          await this.#yieldToMain();
          deadline = performance.now() + 4;
        }
      }
    }
    const work = indexDuplicates(next, this.getRuleDuplicateKey);
    let result = work.next();
    while (!result.done) {
      if (performance.now() >= deadline) {
        await this.#yieldToMain();
        deadline = performance.now() + 4;
      }
      result = work.next();
    }
    const duplicates = result.value;
    const validate = () => {
      if (generation !== this.#loadGeneration || revision !== this.dataRevision)
        throw new Error("Configuration changed; refresh the import preview");
    };
    return {
      validate,
      commit: () => {
        validate();
        this.#loadGeneration++;
        this.#savedRules = savedRules;
        this.#ruleRevisions.clear();
        this.tracker = tracker;
        this.fetchError = false;
        this.dataLoaded = true;
        this.invalidRulePanels = invalidPanels;
        this.dataRevision++;
        this.#validatedRevision = this.dataRevision;
        this.duplicates.apply(duplicates);
      },
    };
  }

  /** A confirmed import save becomes the baseline; unrelated drafts stay editable. */
  acceptImport(
    baseline: readonly Group[],
    retainedDraft: readonly Group[] = baseline,
    { persisted = true }: { persisted?: boolean } = {},
  ) {
    this.stageImport(baseline, retainedDraft);
    if (persisted) this.persistencePending = false;
  }

  handleSaveShortcut = (event: KeyboardEvent) => {
    if (
      !this.isActive() ||
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.shiftKey
    )
      return;
    if (document.querySelector('[data-dialog-content][data-state="open"]')) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      if (this.importPending || this.canSave) {
        event.preventDefault();
        this.saveChanges();
      }
    }
  };

  protected ruleSearchText(rule: Rule) {
    return rule.rule;
  }

  async saveChanges() {
    if (this.importPending) {
      await this.delegateSave?.();
      return;
    }
    if (!this.canSave) return;
    this.#loadGeneration++;
    this.saving = true;
    overlay.show(t("saving changes..."));
    let removed = 0;
    try {
      const sent = $state
        .snapshot(this.data)
        .map((group) =>
          prepareGroupSave(
            group,
            this.#savedRules.get(group.id),
            this.#ruleRevisions.get(group.id),
          ),
        );
      const groups = sent.map((item) => item.payload);
      removed = sent.reduce((sum, item) => sum + item.removed, 0);
      const { groups: savedGroups, revisions } = readGroups(
        await fetcher.put<GroupsReply>("/groups?save=true", { groups }, compactGroups),
        sent,
      );
      // reset() detaches both tracker copies from this response.
      this.#savedRules = new Map(savedGroups.map((group) => [group.id, group.rules]));
      this.#ruleRevisions = revisions;
      this.tracker.reset(savedGroups);
      this.persistencePending = false;
      this.markDataRevision();
      notifyGroupSave(removed);
    } catch (error) {
      if (error instanceof GroupResponseError) toast.error(t("Invalid groups response"));
      const applied = appliedGroups(error);
      if (applied) {
        // Runtime apply succeeded (including newly assigned IDs), disk write did
        // not. Retry against that exact live baseline while still warning about
        // unsaved data, even when there are no additional editor changes.
        this.#savedRules = snapshotGroupRules(applied);
        this.#ruleRevisions.clear();
        this.tracker.reset(applied);
        this.persistencePending = true;
        this.markDataRevision();
        notifyGroupSave(removed, false);
      }
      // Other failures retain both the local edits and the old baseline.
    } finally {
      overlay.hide();
      this.saving = false;
    }
  }

  isRuleValid = (groupId: string, rule: Rule) =>
    isGroupRuleValid(rule, this.#savedRules.get(groupId));

  checkRulesValidityState = () => {
    this.#validationGeneration++;
    this.#validatedRevision = this.dataRevision;
    this.invalidRulePanels = invalidRulePanels(this.tracker.rawData, this.isRuleValid);
  };

  async #checkRulesValidityAsync() {
    const generation = ++this.#validationGeneration;
    const revision = this.dataRevision;
    const budget = new CooperativeBudget();
    const invalidPanels = new Set<string>();
    try {
      for (const group of this.tracker.rawData) {
        for (const rule of group.rules) {
          if (!this.isRuleValid(group.id, rule)) {
            invalidPanels.add(group.id);
            break;
          }
          const pause = budget.checkpoint();
          if (pause) {
            await pause;
            if (generation !== this.#validationGeneration || revision !== this.dataRevision) return;
          }
        }
      }
      if (generation === this.#validationGeneration && revision === this.dataRevision) {
        this.invalidRulePanels = invalidPanels;
        this.#validatedRevision = revision;
      }
    } finally {
      budget.close();
    }
  }

  getRuleDuplicateKey = (rule: Rule, _groupId: string) => ruleKey(rule);

  markDataRevision = () => {
    this.dataRevision += 1;
    this.duplicates.schedule();
  };

  async addRuleToGroup(group_index: number, rule: Rule, focus = false) {
    const origin = typeof document === "undefined" ? null : document.activeElement;
    const originMenu = origin?.closest<HTMLElement>("[data-dropdown-menu-content]");
    const menuTrigger = originMenu
      ?.closest(".group-actions")
      ?.querySelector<HTMLElement>("[data-dropdown-menu-trigger]");
    const focusGeneration = focus ? ++this.#focusGeneration : this.#focusGeneration;
    const group = this.data[group_index];
    if (!group) return;
    group.rules.unshift(rule);
    this.markDataRevision();
    if (!this.isRuleValid(group.id, rule)) {
      this.invalidRulePanels = new Set(this.invalidRulePanels).add(group.id);
    }
    this.search.reveal(group.id, rule.id);
    if (!focus) return;
    this.open_state[group.id] = true;
    await tick();
    const selector = `.rule[data-group-uuid="${group.id}"][data-uuid="${rule.id}"] input.pattern-input`;
    let input = document.querySelector<HTMLInputElement>(selector);
    if (!input) {
      if (!this.focus.lists.has(group.id)) await this.ensureGroupVisible?.(group.id);
      await this.focus.lists.get(group.id)?.(rule.id);
      await tick();
      input = document.querySelector<HTMLInputElement>(selector);
    }
    if (input) {
      // A newer Add or an explicit focus move wins over deferred autofocus.
      if (
        focusGeneration === this.#focusGeneration &&
        (document.activeElement === origin ||
          document.activeElement === menuTrigger ||
          document.activeElement === document.body ||
          !document.activeElement?.isConnected)
      ) {
        input.focus({ preventScroll: true });
        input.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
      this.checkRulesValidityState();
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
    const origin = typeof document === "undefined" ? null : document.activeElement;
    const focusGeneration = ++this.#focusGeneration;
    const group = defaultGroup();
    this.data.unshift(group);
    this.open_state[group.id] = true;
    this.markDataRevision();
    this.search.reveal(group.id);
    await this.addRuleToGroup(0, defaultRule(), false);
    await tick();
    await this.ensureGroupVisible?.(group.id);
    await tick();
    const el = document.querySelector(`.group-header[data-group-index="0"]`);
    if (
      focusGeneration === this.#focusGeneration &&
      (document.activeElement === origin ||
        document.activeElement === document.body ||
        !document.activeElement?.isConnected)
    ) {
      el?.querySelector<HTMLInputElement>("input.group-name")?.focus();
    }
  }

  deleteGroup = (index: number, confirmed = false) => {
    if (!confirmed && !confirm(t("Delete this group?"))) return;
    const removed = this.data[index];
    this.data.splice(index, 1);
    if (removed) {
      this.search.removePanel(removed.id);
      delete this.open_state[removed.id];
      delete this.panelState[removed.id];
    }
    this.markDataRevision();
  };

  sortGroupRules(groupIndex: number, field: SortField, direction: SortDirection) {
    const group = this.data[groupIndex];
    if (!group) return false;
    sortGroupRulesData(group, field, direction, (target, items) =>
      this.tracker.replaceArray(target, items),
    );
    this.markDataRevision();
    return true;
  }

  restoreGroupRulesOrder(groupIndex: number, ruleIds: string[]) {
    const group = this.data[groupIndex];
    if (!group) return false;

    const restored = restoreGroupRulesOrderData(group, ruleIds, (target, items) =>
      this.tracker.replaceArray(target, items),
    );
    if (!restored) return false;
    this.markDataRevision();
    return true;
  }

  toConfigPayload() {
    return toConfigPayloadData($state.snapshot(this.data));
  }

  async addGroups(groups: Group[]) {
    if (!groups.length) return;
    await prependGroupsData(
      this.data,
      this.open_state,
      groups,
      () => this.#yieldToMain(),
      IMPORT_GROUPS_INSERT_CHUNK_SIZE,
    );
    this.markDataRevision();
  }

  async overwriteGroups(groups: Group[]) {
    this.data.splice(0, this.data.length);
    this.open_state = {};
    this.panelState = {};
    await this.addGroups(groups);
    if (!groups.length) {
      this.markDataRevision();
    }
  }

  async addRulesToGroup(groupIndex: number, rules: Rule[], options: { signal?: AbortSignal } = {}) {
    const group = this.data[groupIndex];
    if (!group || !rules.length) return;
    const tracker = this.tracker;
    const target = group.rules;
    const generation = this.#loadGeneration;
    const revision = this.dataRevision;
    const budget = new CooperativeBudget(4, options.signal);
    try {
      // Client IDs share the tracker's identity namespace across every group.
      // Native import creates new rules, so resolve collisions before staging.
      const reserved = new Set<string>();
      for (const existing of this.data) {
        reserved.add(existing.id);
        for (const rule of existing.rules) {
          reserved.add(rule.id);
          const pause = budget.checkpoint();
          if (pause) await pause;
        }
      }
      const incoming: Rule[] = [];
      for (const rule of rules) {
        let id = rule.id;
        while (!id || reserved.has(id))
          id = crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, "0");
        reserved.add(id);
        incoming.push(id === rule.id ? rule : { ...rule, id });
        const pause = budget.checkpoint();
        if (pause) await pause;
      }
      const prepared = await tracker.preparePrepend(target, incoming, options);
      if (options.signal?.aborted) throw new DOMException("Import cancelled", "AbortError");
      if (
        tracker !== this.tracker ||
        generation !== this.#loadGeneration ||
        revision !== this.dataRevision ||
        this.data[groupIndex]?.rules !== target
      )
        throw new Error("Configuration changed while importing rules");
      prepared.commit();
      // A request started before this atomic edit may no longer replace it.
      this.#loadGeneration++;
      this.markDataRevision();
    } finally {
      budget.close();
    }
  }

  async #yieldToMain() {
    if (typeof window === "undefined") return;
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 0);
    });
  }
}
