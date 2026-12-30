import { t } from "../../../shared/data/locale.svelte";
import { RuleFocus } from "../../../shared/modules/rule-focus.svelte";
import { RuleSearch } from "../../../shared/modules/rule-search.svelte";
import { ChangeTracker } from "../../../shared/utils/change-tracker.svelte";

import { movePanel } from "../../../shared/modules/reorder";
import {
  normalizeSubscriptionUrl,
  subscriptionUrlErrors,
  validateSubscriptionUrl,
} from "../../../shared/modules/subscriptions/urls";
import { overlay, toast } from "../../../shared/utils/events";
import { fetcher } from "../../../shared/utils/fetcher";
import {
  DEFAULT_SUBSCRIPTION_PRIORITY,
  isValidPriority,
  withPriorityDefault,
} from "../../../shared/utils/priority";
import { invalidRulePanels, VALIDATOR_MAP } from "../../../shared/utils/rule-validators";
import { type Subscription, type SubscriptionRule } from "../../types";
import { isAcceptedRegex } from "../../utils/accepted-regex";
import { appliedSubscriptions } from "../../utils/applied-save";
import { randomId } from "../../utils/defaults";
import { subscriptionRulePattern } from "../../utils/subscription-pattern";
import type { SaveValidationTarget } from "../rules/save-validation";
import { buildSubscriptionUpdate, snapshotRules } from "./subscription-payload";

export { normalizeSubscriptionUrl, validateSubscriptionUrl };

export const SUBSCRIPTIONS_STORE_CONTEXT = Symbol("subscriptions-store");

function editorSubscription(subscription: Subscription): Subscription {
  const normalized = withPriorityDefault(subscription, DEFAULT_SUBSCRIPTION_PRIORITY);
  // Keep empty exceptions explicit: absence in older snapshots can mean retain
  // saved overrides, whereas [] also represents the user's deliberate reset.
  normalized.overrides ??= [];
  normalized.fetchInterface ??= "";
  return normalized;
}

export type SubscriptionDragData = {
  group_id: string;
  group_index: number;
  name: string;
  count: number;
};

export type SubscriptionDropSlotData = {
  group_index: number;
  insert: "before" | "after";
};

type AddSubscriptionPayload = {
  url: string;
  name: string;
  interface: string;
  profile?: string;
  fetchInterface?: string;
  interval: number;
};

type SubscriptionsStoreOptions = {
  onRenderComplete?: () => void;
  isActive?: () => boolean;
};

function isSubscriptionRuleValid(rule: SubscriptionRule, savedRules?: readonly SubscriptionRule[]) {
  const pattern = subscriptionRulePattern(rule.rule, rule.type);
  // Imported wildcard syntax is validated by the backend.
  const typedWildcard =
    rule.type === "wildcard" &&
    (rule.rule.startsWith("DOMAIN-KEYWORD,") || rule.rule.startsWith("DOMAIN-WILDCARD,"));
  return (
    pattern.length > 0 &&
    (typedWildcard ||
      isAcceptedRegex(rule, savedRules) ||
      !VALIDATOR_MAP[rule.type] ||
      VALIDATOR_MAP[rule.type](pattern))
  );
}

export class SubscriptionsStore {
  onRenderComplete?: () => void;
  private isActive: () => boolean;

  tracker = $state(new ChangeTracker<Subscription[]>([]));
  #loadGeneration = 0;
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

  #validatedRevision = -1;
  valid_priorities = $derived(
    this.data.every((subscription) => isValidPriority(subscription.priority)),
  );
  subscriptionUrlErrors = $derived.by(() => subscriptionUrlErrors(this.data));
  valid_subscription_urls = $derived(this.subscriptionUrlErrors.size === 0);
  hasValidationErrors = $derived(
    !this.valid_rules ||
      !this.valid_priorities ||
      !this.valid_subscription_urls ||
      this.data.some((subscription) => !subscription.name.trim()),
  );
  canSave = $derived(this.hasUnsavedChanges && !this.hasValidationErrors && !this.saving);

  *saveValidationTargets(): IterableIterator<SaveValidationTarget> {
    for (const subscription of this.data) {
      const panelId = subscription.id;
      if (!subscription.name.trim()) yield { panelId, field: "name" };
      if (this.subscriptionUrlErrors.has(panelId)) yield { panelId, field: "url" };
      if (!isValidPriority(subscription.priority)) yield { panelId, field: "priority" };
      if (this.invalidRulePanels.has(panelId)) {
        for (const rule of subscription.rules) {
          if (!this.isRuleValid(panelId, rule)) yield { panelId, field: "rule", ruleId: rule.id };
        }
      }
    }
  }

  open_state = $state<Record<string, boolean>>({});
  readonly focus = new RuleFocus(this);

  readonly search = new RuleSearch(
    () => this.tracker.rawData,
    (rule) => this.ruleSearchText(rule),
  );

  fetchError = $state(false);
  dataLoaded = $state(false);

  // Readiness belongs to accepted data, not to the number of DOM components.
  isAllRendered = $derived(this.dataLoaded);

  isEmptyData = $derived(
    this.dataLoaded &&
      !this.fetchError &&
      !this.search.active &&
      !this.search.pending &&
      this.data.length === 0,
  );

  #savedRules = new Map<string, SubscriptionRule[]>();
  #dispose: (() => void) | null = null;

  constructor(options: SubscriptionsStoreOptions = {}) {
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
        void this.dataRevision;
        if (typeof window === "undefined") return;
        const timer = setTimeout(() => {
          if (this.#validatedRevision !== this.dataRevision) this.checkRulesValidityState();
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
    this.focus.clear();
    this.#loadGeneration++;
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
      const fetched = (
        (await fetcher.get<{ subscriptions: Subscription[] }>("/subscriptions"))?.subscriptions ??
        []
      ).map(editorSubscription);
      if (generation !== this.#loadGeneration) return;
      if (options.preserveDrafts) this.tracker.rebase(fetched);
      else this.tracker = new ChangeTracker(fetched);
      this.#savedRules = new Map(fetched.map((sub) => [sub.id, snapshotRules(sub.rules)]));
      this.markDataRevision();
      if (typeof window !== "undefined") {
        setTimeout(() => {
          if (this.#validatedRevision !== this.dataRevision) this.checkRulesValidityState();
        }, 10);
      }
    } catch (error) {
      if (generation === this.#loadGeneration) {
        this.fetchError = true;
        console.error("Failed to load subscriptions:", error);
      }
    } finally {
      if (generation === this.#loadGeneration) this.dataLoaded = true;
    }
  };

  /** Download caches in the draft are editor data, not an accepted save baseline. */
  stageImport(baseline: readonly Subscription[], draft: readonly Subscription[]) {
    const saved = structuredClone([...baseline]).map(editorSubscription);
    const next = structuredClone([...draft]).map(editorSubscription);
    this.#loadGeneration++;
    this.#savedRules = new Map(saved.map((sub) => [sub.id, snapshotRules(sub.rules)]));
    this.tracker.reset(saved);
    this.tracker.replaceDraft(next);
    this.fetchError = false;
    this.dataLoaded = true;
    this.markDataRevision();
  }

  async prepareImport(baseline: readonly Subscription[], draft: readonly Subscription[]) {
    const generation = this.#loadGeneration;
    const revision = this.dataRevision;
    const saved = baseline.map(editorSubscription);
    const next = draft.map(editorSubscription);
    const tracker = await ChangeTracker.fromDraftAsync(saved, next);
    const savedRules = new Map<string, SubscriptionRule[]>();
    let deadline = performance.now() + 4;
    const pause = async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      deadline = performance.now() + 4;
    };
    for (const sub of saved) {
      const rules: SubscriptionRule[] = [];
      for (const rule of sub.rules) {
        rules.push({ ...rule });
        if (rules.length % 256 === 0 && performance.now() >= deadline) await pause();
      }
      savedRules.set(sub.id, rules);
    }
    const invalidPanels = new Set<string>();
    for (const sub of next) {
      for (let index = 0; index < sub.rules.length; index++) {
        const rule = sub.rules[index];
        if (!isSubscriptionRuleValid(rule, savedRules.get(sub.id))) {
          invalidPanels.add(sub.id);
          break;
        }
        if (index % 256 === 0 && performance.now() >= deadline) await pause();
      }
    }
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
        this.tracker = tracker;
        this.fetchError = false;
        this.dataLoaded = true;
        this.invalidRulePanels = invalidPanels;
        this.markDataRevision();
        this.#validatedRevision = this.dataRevision;
      },
    };
  }

  acceptImport(
    baseline: readonly Subscription[],
    retainedDraft: readonly Subscription[] = baseline,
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

  protected ruleSearchText(rule: SubscriptionRule) {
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
    const rawData = $state.snapshot(this.data).map((subscription) => ({
      ...subscription,
      url: normalizeSubscriptionUrl(subscription.url),
    }));
    try {
      const subscriptions = rawData.map((sub) =>
        buildSubscriptionUpdate(sub, this.#savedRules.get(sub.id)),
      );
      await fetcher.put("/subscriptions", { subscriptions });
      // The C backend persists user-authored exceptions by stable rule
      // pattern, not by short-lived downloaded rule IDs. Keep local editor
      // baselines in sync, including before a page reload.
      for (let i = 0; i < rawData.length; i++) {
        const byRule = new Map((rawData[i].overrides ?? []).map((o) => [o.rule, { ...o }]));
        for (const change of subscriptions[i].ruleChanges) {
          byRule.set(change.rule, {
            ...byRule.get(change.rule),
            rule: change.rule,
            ...(change.type !== change.previousType ? { type: change.type } : {}),
            ...(change.enable !== change.previousEnable ? { enable: change.enable } : {}),
          });
        }
        if (byRule.size) rawData[i].overrides = [...byRule.values()];
      }
      this.#savedRules = new Map(rawData.map((sub) => [sub.id, snapshotRules(sub.rules)]));
      this.tracker.reset(rawData);
      this.persistencePending = false;
      toast.success(t("Saved"));
    } catch (error) {
      const applied = appliedSubscriptions(error);
      if (applied) {
        this.#savedRules = new Map(applied.map((sub) => [sub.id, snapshotRules(sub.rules)]));
        this.tracker.reset(applied.map(editorSubscription));
        this.persistencePending = true;
        this.markDataRevision();
      }
      // The fetcher reports HTTP errors. This also covers a missing/stale
      // local baseline without ever falling back to a huge rules upload.
      if (
        error instanceof Error &&
        error.message === "Subscription rules changed; reload before saving"
      ) {
        toast.error(t("Subscription rules changed; reload before saving"));
      }
    } finally {
      overlay.hide();
      this.saving = false;
    }
  }

  isRuleValid = (subscriptionId: string, rule: SubscriptionRule) =>
    isSubscriptionRuleValid(rule, this.#savedRules.get(subscriptionId));

  checkRulesValidityState = () => {
    this.#validatedRevision = this.dataRevision;
    this.invalidRulePanels = invalidRulePanels(this.tracker.rawData, this.isRuleValid);
  };

  markDataRevision = () => {
    this.dataRevision += 1;
  };

  normalizeSubscriptionUrl(index: number) {
    const subscription = this.data[index];
    if (!subscription) return;

    const normalizedUrl = normalizeSubscriptionUrl(subscription.url);
    if (subscription.url === normalizedUrl) return;

    subscription.url = normalizedUrl;
    this.markDataRevision();
  }

  async syncSubscription(index: number) {
    const subscription = this.data[index];
    if (!subscription) return;
    if (this.importPending) {
      toast.info(t("Save the imported configuration before syncing subscriptions."));
      return;
    }

    this.normalizeSubscriptionUrl(index);
    const normalizedUrl = normalizeSubscriptionUrl(subscription.url);
    const urlError = this.subscriptionUrlErrors.get(subscription.id);
    if (urlError) {
      toast.error(t(urlError));
      return;
    }

    overlay.show(t("syncing..."));
    try {
      const updated = await fetcher.post<{
        rules: SubscriptionRule[];
        lastUpdate: number;
        url?: string;
      }>(`/subscriptions/${subscription.id}/sync`, {
        url: normalizedUrl,
        fetchInterface: subscription.fetchInterface ?? "",
      });

      this.#savedRules.set(subscription.id, snapshotRules(updated.rules));
      this.tracker.acknowledgeUpdate(subscription, {
        url: updated.url ?? normalizedUrl,
        rules: updated.rules,
        lastUpdate: updated.lastUpdate,
      });

      this.markDataRevision();
      toast.success(t("Synced"));
    } catch (error) {
      console.error(error);
      toast.error(t("Failed to sync"));
    } finally {
      overlay.hide();
    }
  }

  async deleteSubscription(index: number, confirmed = false) {
    if (!confirmed && !confirm(t("Delete this subscription?"))) return;

    const removed = this.data[index];
    if (!removed) return;
    if (this.importPending) {
      this.data.splice(index, 1);
      delete this.open_state[removed.id];
      this.search.removePanel(removed.id);
      this.markDataRevision();
      return;
    }

    overlay.show(t("deleting subscription..."));
    try {
      await fetcher.delete(`/subscriptions/${removed.id}`);
      this.data.splice(index, 1);
      this.tracker.acknowledgeDelete(this.data, removed.id);
      this.#savedRules.delete(removed.id);
      delete this.open_state[removed.id];
      this.search.removePanel(removed.id);
      this.markDataRevision();
      toast.success(t("Deleted"));
    } catch (error) {
      console.error(error);
      toast.error(t("Failed to delete subscription"));
    } finally {
      overlay.hide();
    }
  }

  async addSubscription(payload: AddSubscriptionPayload) {
    if (this.importPending) {
      let id: string;
      do {
        id = randomId();
      } while (this.data.some((subscription) => subscription.id === id));
      this.data.unshift({
        ...payload,
        id,
        url: normalizeSubscriptionUrl(payload.url),
        enable: true,
        priority: DEFAULT_SUBSCRIPTION_PRIORITY,
        rules: [],
        lastUpdate: 0,
      });
      this.open_state[id] = true;
      this.search.reveal(id);
      this.markDataRevision();
      return;
    }
    overlay.show(t("Adding..."));
    try {
      // Fetch/parse on the server; never echo the preview's thousands of
      // rules back into the request, and use canonical server-assigned IDs.
      const { subscription } = await fetcher.post<{ subscription: Subscription }>(
        "/subscriptions?fetch=true",
        {
          ...payload,
          url: normalizeSubscriptionUrl(payload.url),
          enable: true,
          priority: DEFAULT_SUBSCRIPTION_PRIORITY,
        },
      );
      const nextSubscription = editorSubscription(subscription);
      this.#savedRules.set(nextSubscription.id, snapshotRules(nextSubscription.rules));
      this.data.unshift(nextSubscription);
      this.tracker.acknowledgeNewItem(this.data, nextSubscription, "start");
      this.open_state[nextSubscription.id] = true;
      this.search.reveal(nextSubscription.id);
      this.markDataRevision();
      toast.success(t("Added"));
    } catch (error) {
      console.error(error);
      toast.error(t("Failed to add subscription"));
    } finally {
      overlay.hide();
    }
  }

  changeSubscriptionIndex(
    from_index: number,
    to_index: number,
    insert: "before" | "after" = "before",
  ) {
    if (movePanel(this.data, from_index, to_index, insert)) this.markDataRevision();
  }

  handleSubscriptionSlotDrop = (source: SubscriptionDragData, target: SubscriptionDropSlotData) => {
    this.changeSubscriptionIndex(source.group_index, target.group_index, target.insert);
  };
}
