<script lang="ts">
  import Switch from "../../../../shared/components/ui/Switch.svelte";
  import { t } from "../../../../shared/data/locale.svelte";

  type Props = {
    id: string;
    enabled: boolean;
    exclusions: string;
    disabled?: boolean;
    inactiveHint?: string;
    error?: string;
  };
  let {
    id,
    enabled = $bindable(false),
    exclusions = $bindable(""),
    disabled = false,
    inactiveHint,
    error,
  }: Props = $props();
</script>

<div class="interception-fields">
  <div class="switch-row">
    <Switch
      id={`${id}-enabled`}
      bind:checked={enabled}
      {disabled}
      aria-describedby={`${id}-hint`}
    />
    <label for={`${id}-enabled`}>{t("Intercept DNS queries to external servers")}</label>
  </div>
  <p id={`${id}-hint`} class="hint">
    {t(
      "Redirects unencrypted UDP and TCP queries on port 53 from the selected interfaces to the configured upstream DNS server. DoH and DoT are unaffected.",
    )}
  </p>
  {#if inactiveHint}<p class="hint">{t(inactiveHint)}</p>{/if}
  {#if enabled || error}
    <div class="exclusions-field">
      <label for={`${id}-exclusions`}>{t("Excluded DNS sources")}</label>
      <textarea
        id={`${id}-exclusions`}
        class="form-control"
        rows="3"
        bind:value={exclusions}
        {disabled}
        spellcheck="false"
        autocomplete="off"
        placeholder={t("Example: 192.168.1.2, 2001:db8::2, 192.168.2.0/24")}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-exclusions-hint${error ? ` ${id}-exclusions-error` : ""}`}
      ></textarea>
      <p id={`${id}-exclusions-hint`} class="hint">
        {t(
          "Add the source addresses of local DNS servers such as Pi-hole or AdGuard Home to prevent DNS loops. Queries from these sources bypass interception. Separate IP addresses or networks with commas or new lines; up to 128 entries.",
        )}
      </p>
      {#if error}<p id={`${id}-exclusions-error`} class="error" role="alert">{t(error)}</p>{/if}
    </div>
  {/if}
</div>

<style>
  .interception-fields,
  .exclusions-field {
    display: grid;
    gap: var(--space-2);
    min-width: 0;
  }
  .switch-row {
    display: flex;
    align-items: flex-start;
    gap: 0.65rem;
    font: 400 var(--text-body) / var(--line-height-body) var(--font);
  }
  .switch-row :global([data-switch-root]) {
    margin-top: calc((1.5rem - 18px) / 2);
  }
  label {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .switch-row label {
    cursor: pointer;
  }
  .hint,
  .error {
    margin: 0;
    color: var(--text-2);
    font-size: var(--text-small);
    line-height: var(--line-height-body);
    overflow-wrap: anywhere;
  }
  .exclusions-field {
    margin-block: var(--space-2);
  }
  .exclusions-field label {
    color: var(--text-2);
    font-size: var(--text-small);
  }
  textarea {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    resize: vertical;
    padding: var(--space-2);
    border: 1px solid var(--bg-light-extra);
    border-radius: var(--radius-panel);
    background: var(--bg-light);
    color: var(--text);
    font: 400 var(--text-body) / var(--line-height-body) var(--font);
  }
  textarea:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 1px;
  }
  textarea[aria-invalid="true"] {
    border-color: var(--red);
  }
  textarea:disabled {
    opacity: 0.55;
  }
  .error {
    color: var(--red);
  }
</style>
