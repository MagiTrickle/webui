<script lang="ts">
  import type { ComponentProps } from "svelte";

  import BulkActions from "../../../shared/components/bulk/BulkActions.svelte";
  import { interfaces } from "../../../shared/data/interfaces.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import { profiles } from "../../data/profiles.svelte";
  import RouteSelect from "../ui/RouteSelect.svelte";

  import type { RouteChoice } from "../../modules/settings/profiles-data";

  let {
    currentInterface,
    currentProfile,
    onapply,
    ...actions
  }: Omit<ComponentProps<typeof BulkActions>, "route"> & {
    currentInterface?: string;
    currentProfile?: string;
    onapply: (value: RouteChoice) => void;
  } = $props();
</script>

<BulkActions {...actions}>
  {#snippet route(busy)}
    <RouteSelect
      ariaLabel={t("Interface")}
      placeholder={t("Interface")}
      triggerClass="bulk-button"
      interface={currentInterface ?? ""}
      profile={currentProfile}
      disabled={busy || (!interfaces.list.length && !profiles.list.length)}
      onChange={onapply}
    />
  {/snippet}
</BulkActions>
