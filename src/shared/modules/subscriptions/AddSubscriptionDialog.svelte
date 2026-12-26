<script lang="ts" generics="Preview extends { count: number; types: Record<string, number> }">
  import { onDestroy, type Component } from "svelte";

  import Button from "../../components/ui/Button.svelte";
  import GenericDialog from "../../components/ui/GenericDialog.svelte";
  import { interfaces, waitForInterfaces } from "../../data/interfaces.svelte";
  import { t } from "../../data/locale.svelte";
  import FetchInterfaceSelect from "./FetchInterfaceSelect.svelte";
  import IntervalSelect, { type Interval } from "./IntervalSelect.svelte";

  import {
    CloudSync,
    Info,
    Link,
    LoaderCircle,
    Network,
    Refresh,
    Type,
  } from "../../components/ui/icons";
  import { normalizeSubscriptionUrl, validateSubscriptionUrl } from "./urls";

  type Route = { interface: string };
  type Props = {
    open: boolean;
    existingUrls: string[];
    intervalOptions?: Interval[];
    validateUrl?: (url: string) => boolean;
    validateName?: (name: string) => boolean;
    isFetchInterface?: (id: string) => boolean;
    RouteSelect?: Component<{
      interface?: string;
      id?: string;
      class?: string;
      ariaLabel?: string;
      onChange: (choice: Route) => void;
    }>;
    routeLabel?: string;
    loadPreview: (url: string, signal: AbortSignal, fetchInterface: string) => Promise<Preview>;
    onadd: (
      fields: Route & { url: string; name: string; fetchInterface: string; interval: number },
      preview: Preview,
    ) => void;
    onclose: () => void;
  };
  let {
    open,
    existingUrls,
    intervalOptions,
    validateUrl = validateSubscriptionUrl,
    validateName,
    isFetchInterface,
    RouteSelect,
    routeLabel,
    loadPreview,
    onadd,
    onclose,
  }: Props = $props();

  let url = $state("");
  let name = $state("");
  let route = $state.raw<Route>({ interface: "" });
  let fetchInterface = $state("");
  let selectedInterval = $state(86400);
  let preview = $state.raw<Preview>();
  let pending = $state.raw<AbortController>();
  let fetchError = $state(false);
  let urlTouched = $state(false);
  const isLoading = $derived(!!pending);
  const normalizedUrl = $derived(normalizeSubscriptionUrl(url));
  const existing = $derived(new Set(existingUrls.map(normalizeSubscriptionUrl)));
  const isDuplicate = $derived(existing.has(normalizedUrl));
  const isValidUrl = $derived(validateUrl(url) && !isDuplicate);
  const invalid = $derived((urlTouched || isDuplicate) && url !== "" && !isValidUrl);
  const canAdd = $derived(
    !!preview?.count && !isDuplicate && (!validateName || validateName(name)),
  );
  const typeBreakdown = $derived(
    Object.entries(preview?.types ?? {})
      .filter(([, count]) => count > 0)
      .map(([type, count]) => String(count) + " " + t(type))
      .join(", "),
  );

  onDestroy(() => pending?.abort());

  function cancelPreview() {
    pending?.abort();
    pending = undefined;
    preview = undefined;
    fetchError = false;
  }

  function close() {
    cancelPreview();
    url = name = fetchInterface = "";
    selectedInterval = 86400;
    urlTouched = false;
    onclose();
  }

  async function next() {
    urlTouched = true;
    if (!isValidUrl || pending) return;
    fetchError = false;
    url = normalizedUrl;
    const request = new AbortController();
    pending = request;
    try {
      const result = await loadPreview(url, request.signal, fetchInterface);
      await waitForInterfaces();
      // An input edit or a closed dialog invalidates even an already queued response.
      if (request.signal.aborted) return;
      route = { interface: interfaces.list[0]?.id ?? "" };
      preview = result;
    } catch {
      if (!request.signal.aborted) fetchError = true;
    } finally {
      if (pending === request) pending = undefined;
    }
  }

  function add() {
    if (!preview || !canAdd) return;
    onadd(
      { url: normalizedUrl, name, ...route, fetchInterface, interval: selectedInterval },
      preview,
    );
    close();
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (preview) add();
    else void next();
  }
</script>

<GenericDialog
  {open}
  title={!preview ? t("Add Subscription") : t("Confirm Subscription")}
  on:close={close}
  maxWidth={400}
>
  <div slot="body" class="subscription-dialog-content">
    {#if !preview}
      <div class="field">
        <label for="sub-url">{t("URL")}</label>
        <div class="subscription-input-wrapper">
          <span class="icon"><Link size={18} /></span>
          <!-- svelte-ignore a11y_autofocus -->
          <input
            id="sub-url"
            type="url"
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            enterkeyhint="next"
            bind:value={url}
            placeholder="https://example.com/list.txt"
            class:invalid
            aria-invalid={invalid}
            onkeydown={handleKeydown}
            onblur={() => {
              if (url !== "") urlTouched = true;
            }}
            oninput={cancelPreview}
            autofocus
          />
        </div>
      </div>
      <div class="field">
        <label for="sub-fetch-interface">{t("Download via")}</label>
        <div class="subscription-input-wrapper">
          <span class="icon"><CloudSync size={18} /></span>
          <FetchInterfaceSelect
            id="sub-fetch-interface"
            {isFetchInterface}
            class="interface-select"
            disabled={isLoading}
            bind:value={fetchInterface}
          />
        </div>
      </div>
    {:else}
      <div class="subscription-preview">
        <div class="rules-count-row">
          <span class="total">{t("Found rules")}: {preview.count}</span>
          {#if typeBreakdown}
            <span class="breakdown">({typeBreakdown})</span>
          {/if}
        </div>

        <div class="field">
          <label for="sub-name">{t("Name")}</label>
          <div class="subscription-input-wrapper">
            <span class="icon"><Type size={18} /></span>
            <!-- svelte-ignore a11y_autofocus -->
            <input
              id="sub-name"
              type="text"
              bind:value={name}
              placeholder={t("Subscription Name")}
              onkeydown={handleKeydown}
              autofocus
            />
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="sub-interval">{t("Update every")}</label>
            <div class="subscription-input-wrapper">
              <span class="icon"><Refresh size={18} /></span>
              <IntervalSelect
                id="sub-interval"
                class="interval-select"
                options={intervalOptions}
                bind:value={selectedInterval}
              />
            </div>
          </div>

          {#if RouteSelect}
            <div class="field">
              <label for="sub-interface">{routeLabel}</label>
              <div class="subscription-input-wrapper">
                <span class="icon"><Network size={18} /></span>
                <RouteSelect
                  {...route}
                  id="sub-interface"
                  ariaLabel={routeLabel}
                  class="interface-select"
                  onChange={(choice) => (route = choice)}
                />
              </div>
            </div>
          {/if}
        </div>
      </div>
    {/if}
  </div>

  <div slot="actions" class="subscription-dialog-actions">
    <div class="helper-text" class:visible={isDuplicate || fetchError}>
      <Info size={16} /><span>
        {t(isDuplicate ? "Subscription already exists" : "Failed to fetch rules")}</span
      >
    </div>
    <div class="button-container">
      {#if !preview}
        <Button
          type="button"
          class={fetchError ? "fail" : ""}
          onclick={next}
          disabled={!isValidUrl || isLoading}
          style="width: 100%"
        >
          <div class="button-content">
            {#if isLoading}
              <LoaderCircle class="spin" size={18} />
            {/if}
            <span>{t("Next")}</span>
          </div>
        </Button>
      {:else}
        <Button type="button" onclick={add} disabled={!canAdd} style="width: 100%">
          {t("Add")}</Button
        >
      {/if}
    </div>
  </div>
</GenericDialog>

<style>
  .subscription-dialog-content {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
    padding: 1rem 0;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .field-row {
    display: flex;
    gap: 1rem;
    align-items: flex-start;
  }

  .field-row .field {
    flex: 1 1 0;
  }

  @media (max-width: 700px) {
    .field-row {
      flex-direction: column;
    }
  }

  :global(.interface-select),
  :global(.interval-select) {
    width: 100%;
  }

  :global(.interface-select .selected),
  :global(.interval-select .selected) {
    justify-content: space-between;
    width: 100%;
  }

  label {
    color: var(--text-2);
    font-size: 0.9rem;
  }

  .subscription-input-wrapper {
    position: relative;
    display: flex;
    align-items: center;
  }

  .icon {
    position: absolute;
    left: 0.75rem;
    color: var(--text-2);
    display: flex;
    align-items: center;
    pointer-events: none;
  }

  input,
  :global(.interface-select [data-select-trigger]),
  :global(.interval-select [data-select-trigger]) {
    background-color: var(--bg-dark-extra) !important;
    border: 1px solid var(--bg-light-extra) !important;
    color: var(--text) !important;
    padding: 0.75rem !important;
    padding-left: 2.3rem !important;
    padding-right: 0.5rem !important;
    border-radius: 0.5rem !important;
    font-size: 1rem !important;
    font-family: var(--font) !important;
    outline: none !important;
    transition: border-color 0.2s !important;
    width: 100% !important;
    box-sizing: border-box !important;
  }

  :global(.interface-select [data-select-trigger]),
  :global(.interval-select [data-select-trigger]) {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    height: auto !important;
    min-height: 2.85rem;
  }

  input:focus,
  :global(.interface-select [data-select-trigger]:focus) {
    border-color: var(--accent) !important;
  }

  input.invalid {
    border-color: var(--red) !important;
  }

  /* Autofill styling */
  input:autofill,
  input:autofill:hover,
  input:autofill:focus,
  input:autofill:active,
  input:-webkit-autofill,
  input:-webkit-autofill:hover,
  input:-webkit-autofill:focus,
  input:-webkit-autofill:active {
    -webkit-box-shadow: 0 0 0 30px var(--bg-dark-extra) inset !important;
    -webkit-text-fill-color: var(--text) !important;
  }

  .subscription-dialog-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    width: 100%;
    margin-top: 1rem;
  }

  .helper-text {
    flex: 1;
    color: var(--red);
    font-size: 0.8rem;
    font-style: italic;
    display: flex;
    align-items: center;
    gap: 0.35rem;
    opacity: 0;
    transition: opacity 0.3s ease-in-out;
    pointer-events: none;
  }

  .helper-text.visible {
    opacity: 1;
  }

  .button-container {
    width: 33.33%;
  }

  .button-content {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
  }

  .subscription-preview {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    color: var(--text);
  }

  .rules-count-row {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    margin-bottom: -0.2rem;
  }

  .total {
    font-weight: 600;
  }

  .breakdown {
    font-size: 0.8rem;
    color: var(--text-2);
    font-style: italic;
  }

  @media (prefers-reduced-motion: no-preference) {
    :global(.spin) {
      animation: spin 1s linear infinite;
    }
  }

  @keyframes spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }
</style>
