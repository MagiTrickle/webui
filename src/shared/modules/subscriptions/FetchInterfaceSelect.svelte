<script lang="ts">
  import Select from "../../components/ui/Select.svelte";
  import { interfaces } from "../../data/interfaces.svelte";
  import { t } from "../../data/locale.svelte";

  type Props = {
    value?: string;
    isFetchInterface?: (id: string) => boolean;
    disabled?: boolean;
    class?: string;
    id?: string;
    title?: string;
  };
  let {
    value = $bindable(),
    isFetchInterface = (id) => id !== "blackhole",
    id,
    ...rest
  }: Props = $props();

  // A slash cannot occur in a device name. The API uses "" for a direct download.
  const direct = "/direct";
  const options = $derived([
    { value: direct, label: t("Direct") },
    ...interfaces.list
      .filter(({ id }) => id && isFetchInterface(id))
      .map(({ id, name }) => ({ value: id, label: id, description: name })),
  ]);
</script>

<Select
  {...rest}
  triggerId={id}
  {options}
  selected={value || direct}
  onValueChange={(selected) => (value = selected === direct ? "" : selected)}
  ariaLabel={t("Download via")}
  compact
  bounded
/>
