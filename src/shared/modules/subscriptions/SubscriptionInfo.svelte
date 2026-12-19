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
  import type { Snippet } from "svelte";

  import AlertIndicator from "../../components/ui/AlertIndicator.svelte";
  import { t } from "../../data/locale.svelte";
  import IntervalSelect, { type Interval } from "./IntervalSelect.svelte";

  import { CloudSync, Link } from "../../components/ui/icons";

  type Props = {
    subscription: { id: string; name: string; url: string; interval?: number; lastUpdate?: number };
    urlError?: string | null;
    hasInvalidRules: boolean;
    normalize: () => void;
    intervalOptions?: Interval[];
    inlineDownload?: Snippet;
    download?: Snippet;
  };
  let {
    subscription,
    urlError,
    hasInvalidRules,
    normalize,
    intervalOptions,
    inlineDownload,
    download,
  }: Props = $props();
  const invalidReason = $derived(
    [urlError && t(urlError), hasInvalidRules && t("Invalid rules")].filter(Boolean).join(" · "),
  );

  function formatTime(timestamp: number | undefined | null) {
    if (!timestamp) return t("Never updated");
    const date = new Date(timestamp * 1000);
    return `${lastUpdateDateFormatter.format(date)} ${lastUpdateTimeFormatter.format(date)}`;
  }
</script>

<div class="subscription-info">
  <input
    type="text"
    placeholder={t("subscription name...")}
    class="subscription-name"
    aria-invalid={!subscription.name.trim()}
    class:has-warning={!!invalidReason}
    bind:value={subscription.name}
  />
  <div class="subscription-url">
    <label class="url-line" for={`subscription-url-${subscription.id}`}>
      <span class="icon-wrap"><Link size={14} /></span>
      <input
        id={`subscription-url-${subscription.id}`}
        type="url"
        class="subscription-url-input"
        class:invalid={Boolean(urlError)}
        aria-invalid={Boolean(urlError)}
        bind:value={subscription.url}
        placeholder="https://example.com/list.txt"
        aria-label={t("URL")}
        title={subscription.url}
        onblur={normalize}
      />
    </label>
    <span class="update-line">
      <span class="icon-wrap"><CloudSync size={14} /></span>
      <span class="update-text">{formatTime(subscription.lastUpdate)}</span>
      <span class="update-sep">•</span>
      <span class="update-interval">
        <span class="interval-label">{t("Update every")}</span>
        <IntervalSelect
          bind:value={subscription.interval}
          options={intervalOptions}
          class="subscription-interval"
        />
      </span>
      {@render inlineDownload?.()}
    </span>
    {@render download?.()}
  </div>
</div>

{#if invalidReason}
  <div class="subscription-invalid-indicator">
    <AlertIndicator tooltip={invalidReason} />
  </div>
{/if}

<style>
  .subscription-invalid-indicator {
    display: inline-flex;
    align-items: center;
    margin-right: -0.5rem;
    flex-shrink: 0;
  }

  .subscription-info {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    gap: 0.2rem;
    padding-left: 0.4rem;
  }

  .subscription-url {
    font-size: 0.8rem;
    color: var(--text-2);
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.2rem;
    min-width: 0;
    width: 100%;
    max-width: 100%;
    overflow: hidden;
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

  .subscription-url-input {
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
    gap: 0.3rem;
    flex-wrap: wrap;
    width: 100%;
    max-width: 100%;
    overflow: hidden;
  }

  .icon-wrap {
    display: flex;
    align-items: center;
    opacity: 0.7;
  }

  .subscription-name {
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

  .update-sep {
    opacity: 0.5;
  }

  .update-interval {
    display: inline-flex;
    align-items: center;
  }

  @media (max-width: 700px) {
    .subscription-invalid-indicator {
      position: absolute;
      top: 0;
      right: 0;
      margin-right: 0;
    }

    .subscription-name.has-warning {
      padding-right: 2.4rem;
    }
  }
</style>
