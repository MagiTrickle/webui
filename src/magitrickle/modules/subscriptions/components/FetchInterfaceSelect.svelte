<script lang="ts">
  import Select from "../../../../shared/components/ui/Select.svelte";
  import { interfaces } from "../../../../shared/data/interfaces.svelte";
  import { t } from "../../../../shared/data/locale.svelte";

  let {
    value = $bindable<string>(),
    ...rest
  }: { value?: string; disabled?: boolean; id?: string; class?: string; title?: string } = $props();
  // A slash cannot occur in a Linux device name.
  const direct = "/direct";
  const options = $derived([
    { value: direct, label: t("Direct") },
    ...interfaces.list
      .filter((item) => item.id !== "blackhole")
      .map((item) => ({ value: item.id, label: item.id, description: item.name })),
  ]);
</script>

<Select
  {...rest}
  {options}
  selected={value || direct}
  onValueChange={(v) => (value = v === direct ? "" : v)}
  ariaLabel={t("Download via")}
/>
