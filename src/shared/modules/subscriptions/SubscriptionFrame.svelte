<script lang="ts">
  import type { ComponentProps, Snippet } from "svelte";
  import { innerWidth } from "svelte/reactivity/window";

  import Button from "../../components/ui/Button.svelte";
  import DropdownMenu from "../../components/ui/DropdownMenu.svelte";
  import EdgeNumberInput from "../../components/ui/EdgeNumberInput.svelte";
  import PanelToggle from "../../components/ui/PanelToggle.svelte";
  import Switch from "../../components/ui/Switch.svelte";
  import Tooltip from "../../components/ui/Tooltip.svelte";
  import { t } from "../../data/locale.svelte";
  import SubscriptionInfo from "./SubscriptionInfo.svelte";

  import { Delete, Dots, Grip, Refresh } from "../../components/ui/icons";
  import { createDragPreview, draggable } from "../../lib/dnd";

  type Props = Omit<ComponentProps<typeof SubscriptionInfo>, "urlError" | "normalize"> & {
    subscription: { enable: boolean; priority: number; rules: readonly unknown[] };
    subscription_index: number;
    dragScope?: string;
    store: {
      open_state: Record<string, boolean>;
      subscriptionUrlErrors: ReadonlyMap<string, string>;
      normalizeSubscriptionUrl(index: number): void;
      syncSubscription(index: number): void;
      deleteSubscription(index: number): void;
    };
    destination: Snippet;
    children: Snippet;
  };
  let {
    subscription,
    subscription_index,
    dragScope = "subscription",
    store,
    destination,
    children,
    ...info
  }: Props = $props();
  const contentId = $props.id();
  const open = $derived(!!store.open_state[subscription.id]);
  const onsync = () => store.syncSubscription(subscription_index);
  const ondelete = () => store.deleteSubscription(subscription_index);
</script>

<div
  class="subscription-panel"
  role="listitem"
  data-uuid={subscription.id}
  use:draggable={{
    data: {
      group_id: subscription.id,
      group_index: subscription_index,
      name: subscription.name,
      count: subscription.rules.length,
    },
    scope: dragScope,
    handle: ".subscription-grip",
    effects: { effectAllowed: "move", dropEffect: "move" },
    dragImage: (node) =>
      createDragPreview({
        sourceEl: (node.querySelector(".subscription-header") ?? node) as HTMLElement,
        label: subscription.name || "subscription",
        gripSelector: ".subscription-grip",
        count: subscription.rules.length,
      }),
  }}
>
  <div class="subscription-header">
    <div class="subscription-left">
      <div class="subscription-grip" title={t("Drag Subscription")}>
        <Grip />
      </div>
      <SubscriptionInfo
        {subscription}
        {...info}
        urlError={store.subscriptionUrlErrors.get(subscription.id)}
        normalize={() => store.normalizeSubscriptionUrl(subscription_index)}
      />
    </div>

    <div class="subscription-actions">
      <div class="action interface">
        {@render destination()}
      </div>

      <div class="action toggle">
        <Switch
          tooltip={t(subscription.enable ? "Disable Subscription" : "Enable Subscription")}
          class="enable-subscription"
          bind:checked={subscription.enable}
        />
      </div>

      <div class="action sync">
        <Tooltip value={t("Sync Subscription")}>
          <Button small onclick={onsync}>
            <Refresh size={20} />
          </Button>
        </Tooltip>
      </div>

      <div class="action delete">
        {#if (innerWidth.current ?? Infinity) > 668}
          <Tooltip value={t("Delete Subscription")}>
            <Button small onclick={ondelete}>
              <Delete size={20} />
            </Button>
          </Tooltip>
        {:else}
          <DropdownMenu>
            {#snippet trigger()}
              <Dots size={20} />
            {/snippet}
            {#snippet item1()}
              <Button general onclick={onsync}>
                <div class="dd-icon"><Refresh size={20} /></div>
                <div class="dd-label">{t("Sync")}</div>
              </Button>
            {/snippet}
            {#snippet item2()}
              <Button general onclick={ondelete}>
                <div class="dd-icon"><Delete size={20} /></div>
                <div class="dd-label">{t("Delete Subscription")}</div>
              </Button>
            {/snippet}
          </DropdownMenu>
        {/if}
      </div>

      <div class="action collapse">
        <PanelToggle
          {open}
          label={t(open ? "Collapse" : "Expand")}
          controls={contentId}
          onclick={() => (store.open_state[subscription.id] = !open)}
        />
      </div>
    </div>
    <EdgeNumberInput
      title={t("Subscription priority")}
      label={`${t("Subscription priority")}: ${subscription.name}`}
      bind:value={subscription.priority}
    />
  </div>
  <div
    id={contentId}
    class="rule-table"
    class:large={subscription.rules.length >= 10000}
    hidden={!open}
  >
    {#if open}{@render children()}{/if}
  </div>
</div>

<style>
  .subscription-panel {
    background-color: var(--bg-medium);
    border-radius: 0.5rem;
    border: 1px solid var(--bg-light-extra);
    transition:
      transform 0.12s ease,
      opacity 0.12s ease,
      box-shadow 0.12s ease;
  }

  .subscription-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 2rem 0.5rem 0.5rem;
    border-radius: 0.5rem;
    background-color: var(--bg-light);
    position: relative;
  }

  .subscription-left {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex: 1;
    min-width: 0;
  }

  .subscription-grip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-right: 0.1rem;
    margin-left: 0.1rem;
    color: var(--text-2);
    cursor: grab;
    user-select: none;
    -webkit-user-select: none;
    -webkit-user-drag: none;

    &:hover {
      color: var(--text);
    }
  }

  .subscription-actions {
    min-height: 2.25rem;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    flex-shrink: 0;

    &:global([data-switch-root]) {
      margin: 0 0.3rem;
    }
  }

  .subscription-actions .action {
    display: inline-flex;
    align-items: center;
  }

  @media (min-width: 701px) {
    /* Reserve the maximum route width so a shorter choice cannot reflow the schedule. */
    .subscription-actions .action.interface:not(:empty) {
      min-width: 12rem;
      justify-content: flex-end;
    }
  }

  @media (max-width: 700px) {
    .subscription-header {
      display: flex;
      flex-direction: column;
      align-items: start;
      justify-content: center;
    }

    .subscription-left {
      width: 100%;
    }

    .subscription-grip {
      display: none;
    }

    .subscription-actions {
      width: 100%;
      justify-content: flex-start;
      flex-wrap: wrap;
      gap: 0.35rem;
      margin-left: 0;
      margin-top: 0;
    }

    .subscription-actions .action.interface {
      flex: 0 1 auto;
      min-width: 100px;
    }

    .subscription-actions .action.toggle {
      margin-left: auto;
    }

    .subscription-actions .action.sync {
      display: none;
    }
  }
</style>
