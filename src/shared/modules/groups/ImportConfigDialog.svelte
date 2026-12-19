<script lang="ts">
  import type { Snippet } from "svelte";

  import Button from "../../components/ui/Button.svelte";
  import GenericDialog from "../../components/ui/GenericDialog.svelte";
  import Switch from "../../components/ui/Switch.svelte";
  import { t } from "../../data/locale.svelte";

  type Props = {
    open: boolean;
    replaceMode: boolean;
    maxWidth?: number;
    working?: boolean;
    onclose: () => void;
    onsubmit?: () => void;
    children: Snippet;
    apply?: Snippet;
  };
  let {
    open,
    replaceMode = $bindable(),
    working = false,
    maxWidth = 420,
    onclose,
    onsubmit,
    children,
    apply,
  }: Props = $props();
</script>

<GenericDialog
  {open}
  title={t("Import Config")}
  {maxWidth}
  on:close={onclose}
  on:submit={() => onsubmit?.()}
>
  <svelte:fragment slot="body">{@render children()}</svelte:fragment>
  <div slot="actions" class="dialog-actions">
    <div class="mode-toggle">
      <span class:active={!replaceMode}>{t("Append")}</span>
      <Switch bind:checked={replaceMode} disabled={working} aria-label={t("Replace")} />
      <span class:active={replaceMode}>{t("Replace")}</span>
    </div>
    <div class="buttons">
      <Button type="button" onclick={onclose} disabled={working}>{t("Cancel")}</Button>
      {#if apply}{@render apply()}{:else}<Button type="submit">{t("Import")}</Button>{/if}
    </div>
  </div>
</GenericDialog>

<style>
  .mode-toggle {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.85rem;
    color: var(--text-2);
  }

  .mode-toggle span {
    transition: color 0.2s ease;
  }

  .mode-toggle span.active {
    color: var(--text);
    font-weight: 500;
  }

  .dialog-actions {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: 0.75rem;
  }

  @media (max-width: 500px) {
    .dialog-actions {
      flex-direction: column;
      align-items: stretch;
      gap: 1rem;
    }

    .mode-toggle {
      justify-content: center;
    }

    .buttons {
      display: flex;
      width: 100%;
      justify-content: space-between;
    }
  }

  .buttons {
    display: flex;
    gap: 0.5rem;
  }
</style>
