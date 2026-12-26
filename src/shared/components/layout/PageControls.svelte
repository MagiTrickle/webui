<script lang="ts">
  import type { Snippet } from "svelte";

  import { t } from "../../data/locale.svelte";
  import Button from "../ui/Button.svelte";
  import Tooltip from "../ui/Tooltip.svelte";
  import { pageControlsMotion } from "./page-controls-motion.svelte";
  import ToolbarAction from "./ToolbarAction.svelte";
  import ToolbarContextAction, { type ContextAction } from "./ToolbarContextAction.svelte";

  import { Export, Import, Save } from "../ui/icons";

  type Props = {
    navigation?: Snippet;
    children?: Snippet;
    contextAction?: ContextAction;
    addLabel?: string;
    canSave: boolean;
    hideSave?: boolean;
    hideImport?: boolean;
    /** When provided, collapse Import and Export together on sections with only Save. */
    hideTransfer?: boolean;
    hasUnsavedChanges: boolean;
    saveBlockedLabel?: string;
    saveBusy?: boolean;
    canAdd?: boolean;
    controlsClass?: string;
    active?: boolean;
    actionsClass?: string;
    onAdd?: () => void;
    onSave: () => void;
    onSaveBlocked?: () => void;
    saveButtonId?: string;
    saveLabel: string;
    saveDescriptionId?: string;
    exportLabel?: string;
    canExport?: boolean;
    importAccept?: string;
    importLabel?: string;
    onExport?: () => void;
    onImport?: (event: Event) => void;
  };

  let {
    navigation,
    children,
    contextAction,
    addLabel,
    actionsClass = "",
    canSave,
    hideSave = false,
    hideTransfer,
    hideImport = false,
    hasUnsavedChanges,
    saveBlockedLabel,
    saveBusy = false,
    canAdd = true,
    controlsClass = "",
    active = true,
    exportLabel,
    canExport = true,
    importAccept = ".mtrickle",
    importLabel,
    onAdd,
    onExport,
    onImport,
    onSave,
    onSaveBlocked,
    saveButtonId,
    saveLabel,
    saveDescriptionId,
  }: Props = $props();

  const saveBlocked = $derived(hasUnsavedChanges && !canSave && !saveBusy);
  const canShowSaveError = $derived(saveBlocked && Boolean(onSaveBlocked));
  const blockedLabel = $derived(saveBlockedLabel ?? t("Can’t save changes yet"));

  function handleSave() {
    if (hideSave || saveBusy) return;
    if (canSave) onSave();
    else if (canShowSaveError) onSaveBlocked?.();
  }
  const hasAdd = $derived(Boolean(contextAction || (onAdd && addLabel)));
  const motion = pageControlsMotion(
    () => active,
    () => ({
      hasAdd,
      iconMode: contextAction?.icon ?? "add",
      hideSave,
      hideImport: hideTransfer || hideImport,
      hideExport: hideTransfer,
    }),
  );

  let importInputRef = $state<HTMLInputElement>();
</script>

<div class={`page-controls ${controlsClass}`}>
  {#if navigation}<div class="page-controls-tabs">{@render navigation()}</div>{/if}
  <div class="page-controls-content">{@render children?.()}</div>

  <div class={`page-controls-actions ${actionsClass}`}>
    <ToolbarAction
      hidden={hideSave}
      concealed={motion.current.hideSave}
      resetting={motion.resetting}
    >
      <Tooltip value={saveBlocked ? blockedLabel : saveLabel}>
        <Button
          onclick={handleSave}
          id={saveButtonId}
          aria-label={saveLabel}
          aria-description={saveBlocked && !saveDescriptionId ? blockedLabel : undefined}
          aria-describedby={saveDescriptionId}
          aria-busy={saveBusy}
          data-save-blocked={saveBlocked || undefined}
          class="accent"
          inactive={!canSave && !saveBusy && !canShowSaveError}
          disabled={saveBusy || (!canSave && !canShowSaveError)}
        >
          <Save size={22} />
        </Button>
      </Tooltip>
    </ToolbarAction>

    {#if onImport && importLabel}
      <ToolbarAction
        collapse={hideTransfer !== undefined}
        hidden={hideTransfer || hideImport}
        concealed={!!motion.current.hideImport}
        resetting={motion.resetting}
      >
        <Tooltip value={importLabel}>
          <input
            bind:this={importInputRef}
            type="file"
            hidden
            accept={importAccept}
            onchange={onImport}
          />
          <Button onclick={() => importInputRef?.click()} aria-label={importLabel}>
            <Import size={22} />
          </Button>
        </Tooltip>
      </ToolbarAction>
    {/if}

    {#if onExport && exportLabel}
      <ToolbarAction
        collapse={hideTransfer !== undefined}
        hidden={!!hideTransfer}
        concealed={!!motion.current.hideExport}
        resetting={motion.resetting}
      >
        <Tooltip value={exportLabel}>
          <Button onclick={onExport} aria-label={exportLabel} disabled={!canExport}>
            <Export size={22} />
          </Button>
        </Tooltip>
      </ToolbarAction>
    {/if}

    <ToolbarContextAction {motion} {contextAction} {addLabel} {onAdd} {canAdd} />
  </div>
</div>

<style>
  .page-controls {
    --pad-y: 0.4rem;
    display: grid;
    grid-template-columns: auto minmax(2rem, 1fr) auto;
    align-items: center;
    column-gap: var(--space-3);
    padding: var(--pad-y) 0;
    margin-bottom: 1rem;
    position: sticky;
    top: 0;
    z-index: 5;
    background: var(
      --page-controls-background,
      color-mix(in oklab, var(--bg-dark) 92%, var(--bg-dark-extra) 8%)
    );
  }

  .page-controls:not(:has(.page-controls-tabs)) {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .page-controls-content {
    --search-width: min(700px, 50vw);
    min-width: 0;
  }

  .page-controls-actions {
    display: flex;
    align-items: center;
    min-height: var(--control-height);
    gap: var(--space-2);
  }

  .page-controls-actions :global(button[data-save-blocked]) {
    opacity: 1;
  }

  .page-controls-actions :global(button.accent[data-save-blocked]::before) {
    --accent: var(--yellow);
    opacity: 1;
    animation-play-state: running;
  }

  @media (prefers-reduced-motion: reduce) {
    .page-controls,
    .page-controls-actions {
      transition: none !important;
    }
  }

  @media (max-width: 700px) {
    .page-controls {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .page-controls:has(.page-controls-tabs) {
      --actions-row: 2;
    }
    .page-controls-tabs {
      grid-column: 1 / -1;
      min-height: 3rem;
    }
  }

  @media (max-width: 570px) {
    .page-controls {
      --search-offset: calc(var(--control-height) + 10px);
      transition: padding-bottom 220ms cubic-bezier(0.2, 0, 0.2, 1);
    }

    .page-controls-content {
      grid-area: var(--actions-row, 1) / 1 / span 1 / -1;
    }

    .page-controls-actions {
      grid-area: var(--actions-row, 1) / 2;
      transform: translateY(var(--actions-offset, 0px));
      transition: transform 220ms cubic-bezier(0.2, 0, 0.2, 1);
    }

    .page-controls:has(:global(.search-container:focus-within)),
    .page-controls:has(:global(.search-input:not(:placeholder-shown))) {
      padding-bottom: calc(var(--search-offset) + var(--pad-y));
      --actions-offset: var(--search-offset);
    }
  }
</style>
