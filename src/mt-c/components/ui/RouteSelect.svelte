<script lang="ts">
  import { getContext } from "svelte";

  import Select from "../../../shared/components/ui/Select.svelte";
  import { interfaces } from "../../../shared/data/interfaces.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import { profiles } from "../../data/profiles.svelte";

  import {
    CONFIG_TRANSFER_CONTEXT,
    type ConfigTransferControls,
  } from "../../modules/config-transfer/context";
  import {
    routeFromValue,
    routeValue,
    type RouteChoice,
  } from "../../modules/settings/profiles-data";

  type Props = {
    items?: readonly RouteChoice[];
    interface?: string;
    profile?: string;
    onChange?: (choice: RouteChoice) => void;
    ariaLabel?: string;
    disabled?: boolean;
    placeholder?: string;
    [key: string]: unknown;
  };
  let {
    items,
    interface: iface = $bindable(""),
    profile = $bindable<string | undefined>(),
    onChange,
    ariaLabel,
    disabled = false,
    placeholder = "",
    ...rest
  }: Props = $props();
  const transfer = getContext<ConfigTransferControls | undefined>(CONFIG_TRANSFER_CONTEXT);
  const availableProfiles = $derived(transfer?.routeProfiles() ?? profiles.list);
  const current = $derived.by(() => {
    if (!items) return { interface: iface, profile };
    const first = items[0];
    if (!first || items.some((item) => item.profile !== first.profile)) return { interface: "" };
    return {
      profile: first.profile,
      interface: items.every((item) => item.interface === first.interface) ? first.interface : "",
    };
  });
  const options = $derived([
    ...availableProfiles.map((item) => ({
      value: `profile/${item.id}`,
      label: item.name,
      group: t("Profiles"),
    })),
    ...interfaces.list.map((item) => ({
      value: `interface/${item.id}`,
      label: item.id,
      description: item.name,
      group: availableProfiles.length ? t("Interfaces") : undefined,
    })),
  ]);

  function change(value: string) {
    const choice = routeFromValue(value, availableProfiles);
    if (!choice) return;
    if (!items) {
      iface = choice.interface;
      profile = choice.profile;
    }
    onChange?.(choice);
  }
</script>

<div class="route-select">
  <Select
    {options}
    selected={routeValue(current)}
    disabled={disabled || (items !== undefined && !options.length)}
    onValueChange={change}
    ariaLabel={ariaLabel ?? t("Route")}
    missingLabel={current.profile
      ? `${t("Missing profile")}: ${current.profile}`
      : current.interface || placeholder}
    compact={Boolean(current.profile)}
    bounded
    {...rest}
  />
</div>

<style>
  .route-select {
    width: max-content;
    max-width: 12rem;
    min-width: 0;
    flex-shrink: 1;
  }
  .route-select :global([data-select-trigger]) {
    height: 2rem;
    padding-block: 0.1rem;
  }
  .route-select :global([data-select-trigger] .selected-text) {
    height: auto;
  }
</style>
