<script lang="ts">
  import Select from "../../../shared/components/ui/Select.svelte";
  import { interfaces } from "../../../shared/data/interfaces.svelte";

  import { Network, SelectOpen } from "../../../shared/components/ui/icons";

  let {
    interface: selected = $bindable(""),
    items,
    disabled = false,
    onChange,
    placeholder,
    ...rest
  }: {
    interface?: string;
    id?: string;
    items?: readonly { interface: string }[];
    disabled?: boolean;
    onChange?: (route: { interface: string }) => void;
    placeholder?: string;
    ariaLabel?: string;
    triggerClass?: string;
    class?: string;
  } = $props();

  const current = $derived(
    !items
      ? selected
      : items.every((item) => item.interface === items[0]?.interface)
        ? (items[0]?.interface ?? "")
        : "",
  );
</script>

{#snippet trigger()}
  <Network size={18} />{current || placeholder}<SelectOpen size={16} />
{/snippet}

<Select
  {...rest}
  selected={current}
  disabled={disabled || (items !== undefined && !interfaces.list.length)}
  options={interfaces.list.map((item) => ({
    value: item.id,
    label: item.id,
    description: item.name,
  }))}
  trigger={items ? trigger : undefined}
  onValueChange={(value) => {
    if (!items) selected = value;
    onChange?.({ interface: value });
  }}
/>
