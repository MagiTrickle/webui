<script lang="ts">
  import Tooltip from "./Tooltip.svelte";

  import { GroupCollapse, GroupExpand } from "./icons";

  type Props = {
    open: boolean;
    label: string;
    controls: string;
    onclick: () => void;
  };

  let { open, label, controls, onclick }: Props = $props();
</script>

<Tooltip value={label}>
  <button
    type="button"
    data-collapsible-trigger=""
    data-state={open ? "open" : "closed"}
    aria-label={label}
    aria-expanded={open}
    aria-controls={controls}
    {onclick}
  >
    {#if open}
      <GroupCollapse size={20} />
    {:else}
      <GroupExpand size={20} />
    {/if}
  </button>
</Tooltip>
