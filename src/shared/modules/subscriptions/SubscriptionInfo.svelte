<script module lang="ts">
  const lastUpdateDateFormatter = new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const lastUpdateTimeFormatter = new Intl.DateTimeFormat("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
</script>

<script lang="ts">
  import { t } from "../../data/locale.svelte";
  import SearchHighlight from "../groups/SearchHighlight.svelte";
  import RuleMenu from "../RuleMenu.svelte";
  import FetchInterfaceSelect from "./FetchInterfaceSelect.svelte";
  import IntervalSelect, { type Interval } from "./IntervalSelect.svelte";

  import { CloudSync, Link } from "../../components/ui/icons";
  import type { RuleErrors } from "../rule-errors";

  type Props = {
    subscription: {
      id: string;
      name: string;
      url: string;
      interval?: number;
      lastUpdate?: number;
      fetchInterface?: string;
    };
    urlError?: string | null;
    highlight?: string;
    errors?: RuleErrors;
    normalize: () => void;
    intervalOptions?: Interval[];
    isFetchInterface?: (id: string) => boolean;
  };
  let {
    subscription,
    urlError,
    highlight,
    errors,
    normalize,
    intervalOptions,
    isFetchInterface,
  }: Props = $props();
  let url = $state<HTMLInputElement>();
  const invalidReason = $derived(
    [urlError && t(urlError), errors && t("Invalid rules")].filter(Boolean).join(" · "),
  );

  function formatTime(timestamp: number | undefined | null) {
    if (!timestamp) return t("Never updated");
    const date = new Date(timestamp * 1000);
    return `${lastUpdateDateFormatter.format(date)} ${lastUpdateTimeFormatter.format(date)}`;
  }
</script>

<div class="subscription-info">
  <div class="subscription-name-field">
    <input
      type="text"
      placeholder={t("subscription name...")}
      class="subscription-name"
      aria-invalid={!subscription.name.trim()}
      bind:value={subscription.name}
    />
    {#if highlight}<SearchHighlight value={subscription.name} query={highlight} />{/if}
  </div>
  <div class="subscription-url">
    <label class="url-line" for={`subscription-url-${subscription.id}`}>
      <span class="icon-wrap"><Link size={14} /></span>
      <span class="subscription-url-field">
        <input
          id={`subscription-url-${subscription.id}`}
          type="url"
          bind:this={url}
          class="subscription-url-input"
          class:invalid={Boolean(urlError)}
          aria-invalid={Boolean(urlError)}
          bind:value={subscription.url}
          placeholder="https://example.com/list.txt"
          aria-label={t("URL")}
          title={subscription.url}
          onblur={normalize}
        />
        {#if highlight}<SearchHighlight value={subscription.url} query={highlight} />{/if}
      </span>
    </label>
    <span class="update-line">
      <span class="icon-wrap"><CloudSync size={14} /></span>
      <span class="update-text">{formatTime(subscription.lastUpdate)}</span>
      <span class="update-interval">
        {#if subscription.interval !== 0}
          <span class="interval-label">{t("Update every")}</span>
        {/if}
        <IntervalSelect
          bind:value={subscription.interval}
          options={intervalOptions}
          class="subscription-interval"
        />
      </span>
      <span class="update-fetch">
        <span class="interval-label">{t("via")}</span>
        <FetchInterfaceSelect
          bind:value={subscription.fetchInterface}
          {isFetchInterface}
          class="subscription-fetch-interface"
          title={t("Interface to download the list through")}
        />
      </span>
    </span>
  </div>
  {#if invalidReason}
    <RuleMenu
      title={invalidReason}
      triggerClass="subscription-invalid-indicator"
      {errors}
      url={urlError ? url : undefined}
    />
  {/if}
</div>

<style>
  .subscription-info {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 2rem;
    row-gap: 0.2rem;
    flex: 1;
    min-width: 0;
    padding-left: 0.4rem;
  }

  .subscription-info :global(.subscription-invalid-indicator) {
    grid-column: 2;
    grid-row: 1 / 3;
    align-self: center;
    padding-inline: 0;
  }

  .subscription-url {
    grid-column: 1;
    font-size: 0.8rem;
    color: var(--text-2);
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.2rem;
    min-width: 0;
    width: 100%;
    max-width: 100%;
  }

  .url-line {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    min-width: 0;
    width: 100%;
    max-width: 100%;
    overflow: hidden;
  }

  .subscription-url-field {
    position: relative;
    display: block;
    flex: 1;
    min-width: 0;
  }

  .subscription-url-field :global(.search-highlight-overlay) {
    font: inherit;
    line-height: 1.3;
    color: var(--text-2);
  }

  .subscription-url-input {
    display: block;
    min-width: 0;
    width: 100%;
    border: none;
    border-bottom: 1px solid transparent;
    background: transparent;
    color: var(--text-2);
    font: inherit;
    line-height: 1.3;
    padding: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .subscription-url-input:focus-visible {
    outline: none;
    color: var(--text);
    border-bottom-color: var(--accent);
  }

  .update-line {
    display: flex;
    align-items: center;
    gap: 0.3rem 0.25em;
    flex-wrap: wrap;
    width: 100%;
    max-width: 100%;
  }

  .icon-wrap {
    display: flex;
    align-items: center;
    opacity: 0.7;
  }

  .subscription-name-field {
    position: relative;
    min-width: 0;
  }

  .subscription-name-field :global(.search-highlight-overlay) {
    font: 600 1.3rem var(--font);
  }

  .subscription-name {
    text-overflow: ellipsis;
    border: none;
    background-color: transparent;
    font-size: 1.3rem;
    font-weight: 600;
    font-family: var(--font);
    color: var(--text);
    border-bottom: 1px solid transparent;
    box-sizing: border-box;
    min-width: 0;
    width: 100%;

    &:focus-visible {
      outline: none;
      border-bottom: 1px solid var(--accent);
    }
  }

  .update-interval,
  .update-fetch {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    max-width: 100%;
    white-space: nowrap;
  }

  /* Each separator wraps with the control it introduces. */
  .update-interval::before,
  .update-fetch::before {
    content: "•";
    opacity: 0.5;
    margin-right: 0.25em;
  }

  /* Split one word space between the label and the button's hit area. */
  .interval-label {
    margin-right: 0.125em;
  }

  .update-line :global([data-select-trigger]) {
    padding: 0.125em;
    border-radius: 0.4rem;
    font: inherit;
    color: inherit;
  }

  .update-line :global([data-select-trigger]:focus-visible) {
    outline-offset: -1px;
  }

  .update-line :global(.selected) {
    gap: 0.125em;
  }

  .update-line :global(.selected-open),
  .update-line :global(.selected-open svg) {
    width: 1em;
    height: 1em;
  }

  .update-line :global(.selected-text) {
    height: auto;
  }

  .update-line :global(.selected-value) {
    padding-left: 0;
    line-height: inherit;
  }

  @media (max-width: 700px) {
    .subscription-info :global(.subscription-invalid-indicator) {
      grid-row: 1;
      align-self: stretch;
      padding: 0;
    }

    .subscription-url {
      grid-column: 1 / -1;
    }
  }
</style>
