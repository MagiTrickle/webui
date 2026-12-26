<script lang="ts">
  import { getContext, onDestroy } from "svelte";

  import GroupTabs, {
    type GroupTabProps,
  } from "../../../shared/components/layout/GroupTabs.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import HostGroupsView from "./HostGroupsView.svelte";
  import { HostGroupsStore, HostSubscriptionsStore } from "./hosts.svelte";
  import HostSubscriptionsView from "./HostSubscriptionsView.svelte";

  import { CONFIG_TRANSFER_CONTEXT, type ConfigTransferControls } from "../config-transfer/context";
  import { HostsDataError, type HostsConfig } from "./hosts-data";
  import { retainHostsDraft, retainHostSubscriptionsDraft } from "./hosts-draft";

  let { active = true, selected = $bindable("groups") }: { active?: boolean; selected?: string } =
    $props();

  const groups = new HostGroupsStore({ isActive: () => active && selected === "groups" });
  const subscriptions = new HostSubscriptionsStore({
    isActive: () => active && selected === "subscriptions",
  });
  const transfer = getContext<ConfigTransferControls>(CONFIG_TRANSFER_CONTEXT);
  let loadStarted = false;
  let loading: Promise<void> | undefined;
  function load() {
    loadStarted = true;
    loading ??= Promise.all([groups.load(), subscriptions.load()])
      .then(() => {
        if (
          !groups.dataLoaded ||
          !subscriptions.dataLoaded ||
          groups.fetchError ||
          subscriptions.fetchError
        )
          throw new HostsDataError("Invalid domain addresses response");
      })
      .finally(() => {
        loading = undefined;
      });
    return loading;
  }
  const unregister = transfer.registerHosts({
    load,
    get: (freshBaseline?: HostsConfig) => ({
      ...(groups.tracker.isDirty || groups.persistencePending
        ? {
            groups: freshBaseline
              ? retainHostsDraft(groups.baseline, groups.snapshot, freshBaseline.groups)
              : groups.snapshot,
          }
        : {}),
      ...(subscriptions.tracker.isDirty || subscriptions.persistencePending
        ? {
            subscriptions: freshBaseline
              ? retainHostSubscriptionsDraft(
                  subscriptions.baseline,
                  subscriptions.snapshot,
                  freshBaseline.subscriptions,
                )
              : subscriptions.snapshot,
          }
        : {}),
    }),
    loaded: () =>
      groups.dataLoaded &&
      subscriptions.dataLoaded &&
      !groups.fetchError &&
      !subscriptions.fetchError,
    dirty: () =>
      groups.tracker.isDirty ||
      groups.persistencePending ||
      subscriptions.tracker.isDirty ||
      subscriptions.persistencePending,
    saving: () => groups.saving || subscriptions.saving || subscriptions.syncing,
    valid: () =>
      !groups.validationError &&
      !subscriptions.validationError &&
      !groups.validationPending &&
      !subscriptions.conflict,
    stage: (baseline: HostsConfig, draft: HostsConfig) => {
      groups.stageHosts(baseline.groups, draft.groups);
      subscriptions.stageHosts(baseline.subscriptions, draft.subscriptions);
    },
    accept: (baseline: HostsConfig, draft: HostsConfig, options?: { persisted?: boolean }) => {
      groups.acceptHosts(baseline.groups, draft.groups, options);
      subscriptions.acceptHosts(baseline.subscriptions, draft.subscriptions, options);
    },
  });
  $effect(() => {
    groups.importPending = transfer.pending();
    subscriptions.importPending = transfer.pending();
  });
  $effect(() => {
    if (active && !loadStarted) void load().catch(() => {});
  });
  onDestroy(() => {
    unregister();
    groups.destroy();
    subscriptions.destroy();
  });
</script>

{#snippet hostGroups({ active: visible, navigation }: GroupTabProps)}
  <HostGroupsView active={visible} store={groups} {navigation} />
{/snippet}
{#snippet hostSubscriptions({ active: visible, navigation }: GroupTabProps)}
  <HostSubscriptionsView active={visible} store={subscriptions} {navigation} />
{/snippet}

<GroupTabs
  {active}
  bind:selected
  label={t("Domain address sources")}
  contentClass="hosts-content"
  groups={hostGroups}
  subscriptions={hostSubscriptions}
/>

<style>
  :global(.hosts-content) {
    outline: none;
  }
</style>
