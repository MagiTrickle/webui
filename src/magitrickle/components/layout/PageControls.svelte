<script lang="ts">
  import type { Snippet } from "svelte";

  import { pageControlsMotion } from "../../../shared/components/layout/page-controls-motion.svelte";
  import ToolbarAction from "../../../shared/components/layout/ToolbarAction.svelte";
  import Button from "../../../shared/components/ui/Button.svelte";
  import Tooltip from "../../../shared/components/ui/Tooltip.svelte";
  import PageToolbar from "./PageToolbar.svelte";

  import { Add, Export, Import, Save } from "../../../shared/components/ui/icons";

  type Props = {
    search?: Snippet;
    contextAction?: Snippet;
    sticky?: boolean;
    addLabel?: string;
    active?: boolean;
    canSave: boolean;
    controlsClass?: string;
    actionsClass?: string;
    onAdd?: () => void;
    onSave?: () => void;
    saveButtonId?: string;
    saveLabel: string;
    exportLabel?: string;
    importAccept?: string;
    importLabel?: string;
    onExport?: () => void;
    onImport?: (event: Event) => void;
  };

  let {
    search,
    contextAction,
    sticky = true,
    addLabel,
    actionsClass = "",
    active = true,
    canSave,
    controlsClass = "",
    exportLabel,
    importAccept = ".mtrickle",
    importLabel,
    onAdd,
    onExport,
    onImport,
    onSave,
    saveButtonId,
    saveLabel,
  }: Props = $props();

  let importInputRef = $state<HTMLInputElement>();
  const motion = pageControlsMotion(
    () => active,
    () => ({ hideSave: !onSave }),
  );
  let actionsCount = $derived(
    1 +
      (contextAction || (onAdd && addLabel) ? 1 : 0) +
      (onImport && importLabel ? 1 : 0) +
      (onExport && exportLabel ? 1 : 0),
  );
  let actionsReserve = $derived(`${actionsCount * 48 + Math.max(0, actionsCount - 1) * 8 + 4}px`);
</script>

<PageToolbar
  class={`page-controls ${controlsClass}`}
  actionsClass={`page-controls-actions ${actionsClass}`}
  {actionsReserve}
  {search}
  {sticky}
>
  {#snippet actions()}
    <ToolbarAction
      hidden={!onSave}
      concealed={motion.current.hideSave}
      resetting={motion.resetting}
    >
      <Tooltip value={saveLabel}>
        <Button
          type="button"
          onclick={onSave}
          id={saveButtonId}
          aria-label={saveLabel}
          aria-disabled={!canSave}
          class="accent"
          inactive={!canSave}
        >
          <Save size={22} />
        </Button>
      </Tooltip>
    </ToolbarAction>

    {#if onImport && importLabel}
      <Tooltip value={importLabel}>
        <input
          bind:this={importInputRef}
          type="file"
          hidden
          accept={importAccept}
          onchange={onImport}
        />
        <Button aria-label={importLabel} onclick={() => importInputRef?.click()}>
          <Import size={22} />
        </Button>
      </Tooltip>
    {/if}

    {#if onExport && exportLabel}
      <Tooltip value={exportLabel}>
        <Button aria-label={exportLabel} onclick={onExport}>
          <Export size={22} />
        </Button>
      </Tooltip>
    {/if}

    {#if contextAction}
      {@render contextAction()}
    {:else if onAdd && addLabel}
      <Tooltip value={addLabel}>
        <Button onclick={onAdd}><Add size={22} /></Button>
      </Tooltip>
    {/if}
  {/snippet}
</PageToolbar>
