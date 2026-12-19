<script module lang="ts">
  export const intervals = [
    { value: 3600, labelKey: "hour" },
    { value: 21600, labelKey: "6 hours" },
    { value: 86400, labelKey: "day" },
    { value: 604800, labelKey: "week" },
  ];

  export type Interval = (typeof intervals)[number];
</script>

<script lang="ts">
  import Select from "../../components/ui/Select.svelte";
  import { t } from "../../data/locale.svelte";

  let {
    value = $bindable<number>(),
    options = intervals,
    ...rest
  }: { value?: number; options?: Interval[]; class?: string; id?: string } = $props();
</script>

<Select
  {...rest}
  ariaLabel={t("Update every")}
  options={options.map((item) => ({ value: String(item.value), label: t(item.labelKey) }))}
  selected={String(value ?? 86400)}
  onValueChange={(raw) => {
    const next = Number(raw);
    if (Number.isFinite(next)) value = next;
  }}
/>
