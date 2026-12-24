<script lang="ts">
  import type { Snippet } from "svelte";

  import { pageControlsMotion } from "../../../shared/components/layout/page-controls-motion.svelte";
  import ToolbarAction from "../../../shared/components/layout/ToolbarAction.svelte";
  import ToolbarContextAction, {
    type ContextAction,
  } from "../../../shared/components/layout/ToolbarContextAction.svelte";
  import Button from "../../../shared/components/ui/Button.svelte";
  import Tooltip from "../../../shared/components/ui/Tooltip.svelte";
  import PageToolbar from "./PageToolbar.svelte";

  import { Export, Import, Save } from "../../../shared/components/ui/icons";

  type Props = {
    search?: Snippet;
    contextAction?: ContextAction;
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
  const hasAdd = $derived(Boolean(contextAction || (onAdd && addLabel)));
  const hideImport = $derived(!onImport || !importLabel);
  const hideExport = $derived(!onExport || !exportLabel);
  const motion = pageControlsMotion(
    () => active,
    () => ({
      hideSave: !onSave,
      hideImport,
      hideExport,
      hasAdd,
      iconMode: contextAction?.icon ?? "add",
    }),
  );
  const actionsCount = $derived(1 + Number(hasAdd) + Number(!hideImport) + Number(!hideExport));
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

    <ToolbarAction
      collapse
      hidden={hideImport}
      concealed={!!motion.current.hideImport}
      resetting={motion.resetting}
    >
      <Tooltip value={importLabel ?? ""}>
        {#if onImport}
          <input
            bind:this={importInputRef}
            type="file"
            hidden
            accept={importAccept}
            onchange={onImport}
          />
        {/if}
        <Button aria-label={importLabel} onclick={() => importInputRef?.click()}>
          <Import size={22} />
        </Button>
      </Tooltip>
    </ToolbarAction>
    <ToolbarAction
      collapse
      hidden={hideExport}
      concealed={!!motion.current.hideExport}
      resetting={motion.resetting}
    >
      <Tooltip value={exportLabel ?? ""}>
        <Button aria-label={exportLabel} onclick={onExport}>
          <Export size={22} />
        </Button>
      </Tooltip>
    </ToolbarAction>

    <ToolbarContextAction {motion} {contextAction} {addLabel} {onAdd} />
  {/snippet}
</PageToolbar>
