<script lang="ts">
  import type { ComponentProps } from "svelte";

  import BulkActions from "../../../shared/components/bulk/BulkActions.svelte";
  import Select from "../../../shared/components/ui/Select.svelte";
  import { interfaces } from "../../../shared/data/interfaces.svelte";
  import { t } from "../../../shared/data/locale.svelte";

  import { Network, SelectOpen } from "../../../shared/components/ui/icons";

  let {
    currentInterface,
    onapply,
    ...actions
  }: Omit<ComponentProps<typeof BulkActions>, "route"> & {
    currentInterface?: string;
    onapply: (value: string) => void;
  } = $props();
</script>

<BulkActions {...actions}>
  {#snippet route(busy)}
    <Select
      ariaLabel={t("Interface")}
      triggerClass="bulk-button"
      selected={currentInterface ?? ""}
      disabled={busy || !interfaces.list.length}
      options={interfaces.list.map((item) => ({
        value: item.id,
        label: item.id,
        description: item.name,
      }))}
      onValueChange={onapply}
    >
      {#snippet trigger()}
        <Network size={18} />{currentInterface || t("Interface")}<SelectOpen size={16} />
      {/snippet}
    </Select>
  {/snippet}
</BulkActions>
