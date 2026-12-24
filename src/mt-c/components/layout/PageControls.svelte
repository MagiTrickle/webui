<script module lang="ts">
  export type ContextAction = {
    label: string;
    icon: "record" | "stop";
    pressed: boolean;
    disabled: boolean;
    onclick: () => void;
  };
</script>

<script lang="ts">
  import { getContext, untrack, type Snippet } from "svelte";

  import Button from "../../../shared/components/ui/Button.svelte";
  import ContextActionIcon from "../../../shared/components/ui/ContextActionIcon.svelte";
  import Tooltip from "../../../shared/components/ui/Tooltip.svelte";
  import { t } from "../../../shared/data/locale.svelte";

  import { Export, Import, Save } from "../../../shared/components/ui/icons";
  import { PAGE_CONTROLS_MOTION, type PageControlsMotion } from "./page-controls-motion";

  type Props = {
    navigation?: Snippet;
    children: Snippet;
    contextAction?: ContextAction;
    addLabel?: string;
    canSave: boolean;
    hasUnsavedChanges: boolean;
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
    hasUnsavedChanges,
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
  const blockedLabel = $derived(t("Can’t save changes yet"));

  function handleSave() {
    if (saveBusy) return;
    if (canSave) onSave();
    else if (canShowSaveError) onSaveBlocked?.();
  }
  const motion = getContext<PageControlsMotion | undefined>(PAGE_CONTROLS_MOTION);
  const hasAdd = $derived(Boolean(contextAction || (onAdd && addLabel)));
  const targetIconMode = $derived(contextAction?.icon ?? "add");
  let iconMode = $state<"add" | "record" | "stop">("add");
  let showAdd = $state(false);
  // Inactive toolbars must be primed from the last visible toolbar before animating.
  let resetting = $state(true);

  $effect(() => {
    if (!active) {
      resetting = true;
      return;
    }
    const next = hasAdd;
    const previous = motion?.hasAdd ?? next;
    const nextIconMode = targetIconMode;
    const previousIconMode = motion?.iconMode ?? nextIconMode;
    if (motion) {
      motion.hasAdd = next;
      motion.iconMode = nextIconMode;
    }

    // An already visible toolbar animates directly from its current geometry.
    if (!untrack(() => resetting)) {
      showAdd = next;
      iconMode = nextIconMode;
      return;
    }
    showAdd = previous;
    iconMode = previousIconMode;

    // Hidden tab panels keep their own controls mounted. Paint the previous
    // visible row's geometry before animating this row to its new Add state.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        resetting = false;
        showAdd = next;
        iconMode = nextIconMode;
      });
    });
    return () => cancelAnimationFrame(frame);
  });

  let importInputRef = $state<HTMLInputElement>();
</script>

<div class={`page-controls ${controlsClass}`}>
  <div class="page-controls-tabs">{@render navigation?.()}</div>
  <div class="page-controls-content">{@render children()}</div>

  <div class={`page-controls-actions ${actionsClass}`}>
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

    {#if onImport && importLabel}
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
    {/if}

    {#if onExport && exportLabel}
      <Tooltip value={exportLabel}>
        <Button onclick={onExport} aria-label={exportLabel} disabled={!canExport}>
          <Export size={22} />
        </Button>
      </Tooltip>
    {/if}

    <div
      class="context-add"
      class:resetting
      class:present={showAdd}
      class:recording={contextAction?.pressed}
      inert={!hasAdd}
      aria-hidden={!hasAdd}
    >
      <div class="context-add-motion">
        <Tooltip value={contextAction?.label ?? addLabel ?? ""}>
          <Button
            type="button"
            onclick={contextAction?.onclick ?? onAdd}
            aria-label={contextAction?.label ?? addLabel}
            aria-pressed={contextAction?.pressed}
            disabled={contextAction ? contextAction.disabled : !onAdd || !canAdd}
          >
            <ContextActionIcon mode={iconMode} />
          </Button>
        </Tooltip>
      </div>
    </div>
  </div>
</div>

<style>
  .page-controls {
    /* Match the expanded search icon, padding and border on every tab. */
    --row-h: calc(1.5rem + 1.2rem + 2px);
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

  .page-controls-content {
    --search-width: min(700px, 50vw);
    min-width: 0;
  }

  .page-controls-actions {
    display: flex;
    align-items: center;
    min-height: var(--row-h);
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

  .context-add {
    width: 0;
    margin-left: calc(-1 * var(--space-2));
    overflow: clip;
    transition:
      width 220ms cubic-bezier(0.2, 0, 0.2, 1),
      margin-left 220ms cubic-bezier(0.2, 0, 0.2, 1);
  }
  .context-add.present {
    width: var(--control-height);
    margin-left: 0;
  }
  .context-add-motion {
    opacity: 0;
    transform: translateX(16px);
    visibility: hidden;
    transition:
      opacity 160ms ease,
      transform 220ms cubic-bezier(0.2, 0, 0.2, 1),
      visibility 0s 220ms;
  }
  .context-add.present .context-add-motion {
    opacity: 1;
    transform: translateX(0);
    visibility: visible;
    transition-delay: 0s;
  }
  .context-add.resetting,
  .context-add.resetting .context-add-motion {
    transition: none;
  }
  .context-add.resetting :global(svg *) {
    transition: none;
    animation: none;
  }
  .context-add :global(button) {
    flex-shrink: 0;
  }
  .context-add.recording :global(button) {
    color: var(--red);
  }
  @media (prefers-reduced-motion: reduce) {
    .context-add {
      transition: none;
      transform: none;
    }
    .context-add-motion {
      transition: none;
      transform: none;
    }
    .page-controls,
    .page-controls-actions {
      transition: none !important;
    }
  }

  @media (max-width: 700px) {
    .page-controls {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .page-controls-tabs {
      grid-column: 1 / -1;
      min-height: 3rem;
    }
  }

  @media (max-width: 570px) {
    .page-controls {
      --row-h: var(--control-height);
      --search-offset: calc(var(--row-h) + 10px);
      transition: padding-bottom 220ms cubic-bezier(0.2, 0, 0.2, 1);
    }

    .page-controls-content {
      grid-area: 2 / 1 / 3 / -1;
    }

    .page-controls-actions {
      grid-area: 2 / 2;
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
