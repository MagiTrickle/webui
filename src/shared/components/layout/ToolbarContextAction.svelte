<script module lang="ts">
  export type ContextAction = {
    label: string;
    icon: "record" | "stop";
    pressed: boolean;
    description?: string;
    disabled: boolean;
    onclick: () => void;
  };
</script>

<script lang="ts">
  import Button from "../ui/Button.svelte";
  import ContextActionIcon from "../ui/ContextActionIcon.svelte";
  import Tooltip from "../ui/Tooltip.svelte";
  import type { pageControlsMotion } from "./page-controls-motion.svelte";

  type Props = {
    motion: ReturnType<typeof pageControlsMotion>;
    contextAction?: ContextAction;
    addLabel?: string;
    onAdd?: () => void;
    canAdd?: boolean;
  };

  let { motion, contextAction, addLabel, onAdd, canAdd = true }: Props = $props();
  const hasAdd = $derived(Boolean(contextAction || (onAdd && addLabel)));
</script>

<div
  class="context-add"
  class:resetting={motion.resetting}
  class:present={motion.current.hasAdd}
  class:recording={motion.current.iconMode === "stop"}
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
        aria-description={contextAction?.description}
        inactive={!contextAction && !canAdd}
        disabled={contextAction ? contextAction.disabled : !onAdd || !canAdd}
      >
        <ContextActionIcon mode={motion.current.iconMode} />
      </Button>
    </Tooltip>
  </div>
</div>

<style>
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
  }
</style>
