<script lang="ts">
  import Button from "../../components/ui/Button.svelte";
  import GenericDialog from "../../components/ui/GenericDialog.svelte";
  import { t } from "../../data/locale.svelte";
  import type { RecordingControls } from "./recording.svelte";

  type Props = { controls: RecordingControls };
  let { controls }: Props = $props();
  const action = $derived(controls.confirmation);
  const label = $derived(
    action === "clear"
      ? t("Clear history")
      : action === "stop"
        ? t("Stop recording")
        : t("Start recording"),
  );
  const message = $derived(
    action === "clear"
      ? t("Clear DNS query history?")
      : action === "stop"
        ? t("DNS query history will be deleted for all viewers, and its memory will be freed.")
        : t(
            "History storage will use up to 1 MiB of RAM, with additional memory for streaming and the interface. Recording continues after closing this page until stopped or the service restarts.",
          ),
  );
  const close = () => (controls.confirmation = null);
  const confirm = () => void controls.confirm();
</script>

<GenericDialog
  open={action !== null}
  title={action === "start" ? t("Enable DNS recording?") : action === "stop" ? `${label}?` : label}
  maxWidth={480}
  on:close={close}
  on:submit={confirm}
>
  <p slot="body" class="confirmation-message">{message}</p>
  <div slot="actions" class="confirmation-actions">
    <Button onclick={close}>{t("Cancel")}</Button>
    <Button class="accent" onclick={confirm}>{label}</Button>
  </div>
</GenericDialog>

<style>
  .confirmation-message {
    margin: 0;
    color: var(--text-2);
    font: 400 var(--text-body) / var(--line-height-body) var(--font);
  }
  .confirmation-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }
</style>
