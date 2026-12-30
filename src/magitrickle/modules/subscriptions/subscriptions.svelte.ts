import { untrack } from "svelte";

import { t } from "../../../shared/data/locale.svelte";
import { RuleFocus } from "../../../shared/modules/rule-focus.svelte";
import { RuleSearch } from "../../../shared/modules/rule-search.svelte";
import { ChangeTracker } from "../../../shared/utils/change-tracker.svelte";

import { reservePanelIds } from "../../../shared/modules/groups/bulk";
import { movePanel } from "../../../shared/modules/reorder";
import {
  normalizeSubscriptionUrl,
  subscriptionUrlErrors,
  validateSubscriptionUrl,
} from "../../../shared/modules/subscriptions/urls";
import { CooperativeBudget } from "../../../shared/utils/cooperative-budget";
import { overlay, toast } from "../../../shared/utils/events";
import { fetcher, HttpError } from "../../../shared/utils/fetcher";
import { DEFAULT_SUBSCRIPTION_PRIORITY } from "../../../shared/utils/priority";
import { isEmptyRule, isValidRule } from "../../../shared/utils/rule-validators";
import { type Subscription, type SubscriptionRule } from "../../types";
import { randomId } from "../../utils/defaults";

export { normalizeSubscriptionUrl, validateSubscriptionUrl };

export const SUBSCRIPTIONS_STORE_CONTEXT = Symbol("subscriptions-store");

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
  rules: SubscriptionRule[];
  interface: string;
  fetchInterface: string;
  interval: number;
};

type SubscriptionsStoreOptions = {
  onRenderComplete?: () => void;
};

export class SubscriptionsStore {
  onRenderComplete?: () => void;

  tracker = $state(new ChangeTracker<Subscription[]>([]));
  get data() {
    return this.tracker.data;
  }
  dataRevision = $state(0);
  #rulesValidCache = new WeakMap<SubscriptionRule[], boolean>();

  hasInvalidRules(index: number) {
    void this.dataRevision;
    const rules = this.tracker.rawData[index].rules;
    let valid = this.#rulesValidCache.get(rules);
    if (valid === undefined) {
      valid = untrack(() => rules.every(isValidRule));
      this.#rulesValidCache.set(rules, valid);
    }
    return !valid;
  }

  get valid_rules() {
    return this.tracker.rawData.every((_, index) => !this.hasInvalidRules(index));
  }
  subscriptionUrlErrors = $derived.by(() => subscriptionUrlErrors(this.data));
  valid_subscription_urls = $derived(this.subscriptionUrlErrors.size === 0);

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

  #dispose: (() => void) | null = null;

  constructor(options: SubscriptionsStoreOptions = {}) {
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
    this.focus.clear();
    if (this.#dispose) {
      this.#dispose();
      this.#dispose = null;
    }
  }

  mount = async () => {
    this.fetchError = false;
    try {
      const fetched =
        (await fetcher.get<{ subscriptions: Subscription[] }>("/subscriptions"))?.subscriptions ??
        [];
      this.tracker = new ChangeTracker(fetched);
      this.dataRevision = 0;
    } catch (error) {
      this.fetchError = true;
      console.error("Failed to load subscriptions:", error);
    } finally {
      this.dataLoaded = true;
    }
  };

  /**
   * Reloads subscriptions from the server, e.g. after a background auto-update brought new rules. Unsaved
   * edits are never thrown away: returns false and keeps the data as is when there are any.
   */
  refresh = async () => {
    if (this.tracker.isDirty) return false;
    const fetched =
      (await fetcher.get<{ subscriptions: Subscription[] }>("/subscriptions"))?.subscriptions ?? [];
    // The user may have started editing while the request was in flight.
    if (this.tracker.isDirty) return false;
    this.tracker = new ChangeTracker(fetched);
    this.dataRevision += 1;
    return true;
  };

  hasRule = (subscriptionId: string, ruleId: string) =>
    this.tracker.rawData.some(
      (subscription) =>
        subscription.id === subscriptionId && subscription.rules.some((rule) => rule.id === ruleId),
    );

  async #allocateIds() {
    const budget = new CooperativeBudget();
    try {
      return await reservePanelIds(this.tracker, budget);
    } finally {
      budget.close();
    }
  }

  async #fetchSubscriptionRules(
    allocate: () => string,
    url: string,
    fetchInterface?: string,
    options?: { silent?: boolean },
  ) {
    const query = new URLSearchParams({ url });
    if (fetchInterface) query.set("fetchInterface", fetchInterface);
    const res = await fetcher.get<{ rules?: SubscriptionRule[] }>(
      `/subscriptions/rules?${query}`,
      options,
    );
    return (res?.rules ?? []).map((rule) => ({ ...rule, id: allocate() }));
  }

  async persistChanges() {
    try {
      let ids: Promise<() => string> | undefined;
      const rawData = await Promise.all(
        structuredClone(this.tracker.rawData).map(async (subscription) => {
          const url = normalizeSubscriptionUrl(subscription.url);
          const originalUrl = this.tracker.getOriginalField(subscription.id, "url");
          if (typeof originalUrl === "string" && normalizeSubscriptionUrl(originalUrl) !== url) {
            return {
              ...subscription,
              url,
              rules: await this.#fetchSubscriptionRules(
                await (ids ??= this.#allocateIds()),
                url,
                subscription.fetchInterface,
              ),
              lastUpdate: Math.floor(Date.now() / 1000),
            };
          }
          return {
            ...subscription,
            url,
            rules: subscription.rules.filter((rule) => !isEmptyRule(rule)),
          };
        }),
      );
      await fetcher.put("/subscriptions", { subscriptions: rawData });
      this.tracker.reset(rawData);
      this.markDataRevision();
      return true;
    } catch {
      return false;
    }
  }

  markDataRevision = () => {
    this.dataRevision += 1;
  };

  invalidateRulesValidity(index: number) {
    const subscription = this.tracker.rawData[index];
    if (subscription) this.#rulesValidCache.delete(subscription.rules);
    this.markDataRevision();
  }

  toConfigPayload() {
    return this.tracker.rawData.map(
      ({ rules: _rules, lastUpdate: _lastUpdate, ...subscription }) => ({
        ...subscription,
        url: normalizeSubscriptionUrl(subscription.url),
      }),
    );
  }

  async prepareImport(subscriptions: Subscription[], replace: boolean) {
    const tracker = this.tracker;
    const revision = tracker.revision;
    const allocate = await this.#allocateIds();
    let failed = 0;
    const imported = await Promise.all(
      subscriptions.map(async (subscription): Promise<Subscription> => {
        const url = normalizeSubscriptionUrl(subscription.url);
        let rules: SubscriptionRule[] = [];
        let lastUpdate = 0;

        if (!validateSubscriptionUrl(url)) {
          failed += 1;
        } else {
          try {
            rules = await this.#fetchSubscriptionRules(allocate, url, subscription.fetchInterface, {
              silent: true,
            });
            lastUpdate = Math.floor(Date.now() / 1000);
          } catch (error) {
            if (error instanceof Error && error.message === "Unauthorized") throw error;
            console.error("Failed to fetch subscription rules during import:", url, error);
            failed += 1;
          }
        }

        return { ...subscription, id: allocate(), url, rules, lastUpdate };
      }),
    );

    const prepared = await tracker.prepareArrayImport(tracker.data, imported, { replace });
    const validate = () => {
      if (this.tracker !== tracker || tracker.revision !== revision)
        throw new Error("Configuration changed while importing subscriptions");
      prepared.validate();
    };
    return {
      failed,
      validate,
      commit: () => {
        validate();
        if (!imported.length) return;
        prepared.commit();
        if (replace) this.open_state = {};
        this.fetchError = false;
        this.search.pinPanels(imported);
        this.markDataRevision();
      },
    };
  }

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
      }>(
        `/subscriptions/${subscription.id}/sync`,
        {
          url: normalizedUrl,
          fetchInterface: subscription.fetchInterface ?? "",
        },
        { silent: true },
      );

      this.tracker.acknowledgeUpdate(subscription, {
        url: updated.url ?? normalizedUrl,
        rules: updated.rules,
        lastUpdate: updated.lastUpdate,
      });

      this.markDataRevision();
      toast.success(t("Synced"));
    } catch (error) {
      console.error(error);
      if (error instanceof HttpError && error.status === 409) {
        // Подписку изменили, пока сервер её скачивал; результат отброшен.
        toast.error(t("Subscription was changed during sync, try again"));
      } else if (!(error instanceof Error && error.message === "Unauthorized")) {
        toast.error(t("Failed to sync"));
      }
    } finally {
      overlay.hide();
    }
  }

  deleteSubscription = (index: number, confirmed = false) => {
    if (!confirmed && !confirm(t("Delete this subscription?"))) return;
    const removed = this.data[index];
    if (!removed) return;

    this.data.splice(index, 1);
    delete this.open_state[removed.id];
    this.search.removePanel(removed.id);
    this.markDataRevision();
  };

  async addSubscription(payload: AddSubscriptionPayload) {
    const nextSubscription: Subscription = {
      id: randomId(),
      name: payload.name,
      url: payload.url,
      rules: payload.rules,
      enable: true,
      priority: DEFAULT_SUBSCRIPTION_PRIORITY,
      interface: payload.interface || "",
      fetchInterface: payload.fetchInterface,
      lastUpdate: Math.floor(Date.now() / 1000),
      interval: payload.interval,
    };

    overlay.show(t("adding subscription..."));
    try {
      await fetcher.post("/subscriptions", nextSubscription, { silent: true });
      this.data.push(nextSubscription);
      this.tracker.acknowledgeNewItem(this.data, nextSubscription, "end");
      this.open_state[nextSubscription.id] = true;
      this.search.reveal(nextSubscription.id);
      this.markDataRevision();
      toast.success(t("Added"));
      await this.revealPanel?.(nextSubscription.id);
    } catch (error) {
      console.error(error);
      if (!(error instanceof Error && error.message === "Unauthorized")) {
        toast.error(t("Failed to add subscription"));
      }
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
