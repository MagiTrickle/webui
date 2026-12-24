<script lang="ts" generics="Q extends JournalQuery, R extends JournalQuery">
  import { Popover } from "bits-ui";
  import { untrack, type Snippet } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { innerWidth } from "svelte/reactivity/window";

  import ColumnHeader from "../../components/layout/ColumnHeader.svelte";
  import Button from "../../components/ui/Button.svelte";
  import PanelSurface from "../../components/ui/PanelSurface.svelte";
  import Placeholder from "../../components/ui/Placeholder.svelte";
  import SearchField from "../../components/ui/SearchField.svelte";
  import Select from "../../components/ui/Select.svelte";
  import Tooltip from "../../components/ui/Tooltip.svelte";
  import VirtualList from "../../components/ui/VirtualList.svelte";
  import { locale, t } from "../../data/locale.svelte";
  import { SizeEstimate } from "../../lib/virtual/size-estimate.svelte";
  import AddRuleDialog from "./AddRuleDialog.svelte";

  import {
    Add,
    Clear,
    LayoutList,
    ListOrdered,
    MoveDown,
    Pause,
    Play,
    Save,
  } from "../../components/ui/icons";
  import {
    filterDnsQueries,
    groupDnsQueries,
    nextDnsTimeSort,
    sortDnsByCount,
    sortDnsByDomain,
    sortDnsByTime,
    type DnsTimeSort,
    type JournalQuery,
    type JournalRules,
    type RuleSource,
  } from "./data";

  type Props = {
    queries: Q[];
    timeline: (queries: Q[]) => R[];
    typeCell: Snippet<[R, (timestamp: number) => string]>;
    clientNames?: ReadonlyMap<string, string>;
    searchLabel: string;
    placeholder?: string;
    matchFilter?: Snippet;
    active: boolean;
    matches?: (row: Q, text: string) => boolean;
    result?: Snippet<[R, () => void]>;
    details?: Snippet<[R]>;
    ruleSource?: (row: R) => RuleSource;
    rules: JournalRules;
    recording: boolean;
    paused: boolean;
    onpause: () => void;
    clearLabel: string;
    onclear: () => void;
    busy?: boolean;
    dropped?: number;
    status?: string;
    notice?: {
      text: string;
      subtitle?: string;
      variant: "loading" | "empty" | "neutral" | "error";
    };
    emptyText: string;
    noMatches?: string;
    buffer?: {
      count: number;
      show: () => void;
      setScrolledAway: (away: boolean) => void;
    };
  };
  let {
    queries,
    timeline,
    typeCell,
    clientNames,
    searchLabel,
    placeholder,
    matchFilter,
    active,
    matches,
    result,
    details,
    ruleSource,
    rules,
    recording,
    paused,
    onpause,
    clearLabel,
    onclear,
    busy,
    dropped,
    status,
    notice,
    emptyText,
    noMatches,
    buffer,
  }: Props = $props();

  const querySize = new SizeEstimate({ desktop: 44, mobile: 65 });
  const groupSize = new SizeEstimate({ desktop: 55.2, mobile: 150 });
  const width = $derived(innerWidth.current ?? 1280);
  let addFor = $state.raw<RuleSource | null>(null);
  const expanded = new SvelteSet<R>();
  let grouped = $state(false);
  let sort = $state<"time" | "domain" | "count">("time");
  let timeSort = $state<DnsTimeSort>("desc");
  let domainSort = $state<DnsTimeSort>("asc");
  let countSort = $state<DnsTimeSort>("desc");
  let search = $state("");
  let device = $state("");
  let top = $state<HTMLDivElement>();
  let firstVisible = $state(0);

  const clients = $derived([...new Set(queries.map((row) => row.client))].sort());
  const deviceOptions = $derived([
    { value: "", label: t("All devices") },
    ...(device && !clients.includes(device) ? [{ value: device, label: device }] : []),
    ...clients.map((client) => ({
      value: client,
      label: clientNames?.get(client) ?? client,
      description: clientNames?.has(client) ? client : undefined,
    })),
  ]);

  const filtered = $derived(filterDnsQueries(queries, search, device, matches));
  const groupedRows = $derived.by(() => {
    const rows = groupDnsQueries(filtered);
    if (sort === "count") return sortDnsByCount(rows, countSort);
    if (sort === "domain") return sortDnsByDomain(rows, domainSort);
    return sortDnsByTime(rows, timeSort, (row) => row.lastTime);
  });
  const rows = $derived(
    sort === "domain"
      ? sortDnsByDomain(timeline(filtered), domainSort)
      : sortDnsByTime(timeline(filtered), timeSort, (row) => row.time_ms),
  );
  const total = $derived(grouped ? groupedRows.length : rows.length);
  const rowSize = $derived(grouped ? groupSize : querySize);
  const buffered = $derived(!!buffer);
  function rowKey(index: number) {
    return grouped ? `domain:${groupedRows[index].domain}` : `query:${rows[index].id}`;
  }
  function rowTime(index: number) {
    return grouped ? groupedRows[index].lastTime : rows[index].time_ms;
  }

  const hasRows = $derived(total > 0);
  const showControls = $derived(recording || !!queries.length);
  const cannotClear = $derived(busy || (!queries.length && !buffer?.count));
  const pauseLabel = $derived(paused ? t("Resume") : t("Pause"));
  const groupLabel = $derived(grouped ? t("Individual queries") : t("Group by domain"));

  $effect(() => {
    if (!buffered) return;
    if (!active || !top || !hasRows) {
      untrack(() => buffer?.setScrolledAway(false));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (entry)
          buffer?.setScrolledAway(!entry.isIntersecting && entry.boundingClientRect.top < 0);
      },
      { rootMargin: "40px 0px 0px 0px" },
    );
    observer.observe(top);
    return () => observer.disconnect();
  });

  function sortBy(field: typeof sort) {
    if (field === "time" && sort === field) timeSort = nextDnsTimeSort(timeSort);
    if (field === "count") countSort = sort === field ? nextDnsTimeSort(countSort) : "desc";
    if (field === "domain") domainSort = sort === field ? nextDnsTimeSort(domainSort) : "asc";
    sort = field;
    // A pinned header can be clicked thousands of rows into the previous order.
    if (firstVisible > 0) top?.scrollIntoView({ block: "start", behavior: "instant" });
  }
  function toggleRow(row: R) {
    if (expanded.has(row)) expanded.delete(row);
    else expanded.add(row);
  }
  // A detail row shares its query's virtual item, but has its own table row number.
  const detailPositions = $derived.by(() => {
    const positions = new Map<R, number>();
    if (details && expanded.size) {
      const open = new Set(expanded);
      for (let i = 0; i < rows.length && positions.size < open.size; i++) {
        if (open.has(rows[i])) positions.set(rows[i], i);
      }
    }
    return positions;
  });
  function queryRowNumber(index: number) {
    let number = index + 2;
    for (const position of detailPositions.values()) {
      if (position >= index) break;
      number++;
    }
    return number;
  }
  // Never retain old responses after eviction or a fresh stream snapshot.
  $effect(() => {
    for (const row of expanded) if (!detailPositions.has(row)) expanded.delete(row);
  });
  const date = $derived(
    new Intl.DateTimeFormat(locale.current, { day: "2-digit", month: "2-digit", year: "numeric" }),
  );
  const visibleDay = $derived(total ? date.format(rowTime(Math.min(firstVisible, total - 1))) : "");
  const time = $derived(
    new Intl.DateTimeFormat(locale.current, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }),
  );
  const exactTime = (value: number) =>
    `${time.format(value)}.${String(value % 1000).padStart(3, "0")}`;
</script>

{#snippet timestamp(index: number)}
  {@const value = rowTime(index)}
  {@const day = date.format(value)}
  {@const fullTime = `${day}, ${exactTime(value)}`}
  <time
    class="cell-value timestamp-value"
    title={fullTime}
    aria-label={fullTime}
    datetime={new Date(value).toISOString()}
  >
    {#if index > 0 && day !== date.format(rowTime(index - 1)) && index !== firstVisible}
      <span class="date">{day}</span>
    {/if}
    <span>{time.format(value)}</span>
  </time>
{/snippet}

{#snippet sortHeader(
  field: "time" | "domain" | "count",
  label: string,
  direction: DnsTimeSort,
  ascending: string,
  descending: string,
)}
  {@const selected = sort === field}
  {@const asc = direction === "asc"}
  {@const nextAsc = selected ? !asc : field === "domain" || (field === "time" && asc)}
  <th
    scope="col"
    class={`${field}-sort-header sortable`}
    aria-sort={selected ? (asc ? "ascending" : "descending") : "none"}
  >
    <ColumnHeader
      label={field === "time" ? visibleDay : t(label)}
      ariaLabel={field === "time" ? t(label) : undefined}
      title={t(nextAsc ? ascending : descending)}
      direction={selected ? direction : null}
      numeric={field !== "domain"}
      onSort={() => sortBy(field)}
    />
  </th>
{/snippet}

{#snippet clientIdentity(address: string)}
  <span class="client-identity">
    {#if clientNames?.get(address)}<span class="client-name" title={clientNames?.get(address)}
        >{clientNames?.get(address)}</span
      ><span class="client-address" title={address}>{address}</span>
    {:else}<span class="client-name" title={address}>{address}</span>{/if}
  </span>
{/snippet}

{#snippet addButton(add: () => void)}
  <Button small type="button" class="add" disabled={rules.busy} onclick={add}>
    <Add size={16} />{t("To group")}
  </Button>
{/snippet}

{#if rules.dirty}
  <div class="unsaved">
    <span>{t("Groups have unsaved changes")}</span>
    <Button small disabled={!rules.canSave} inactive={!rules.canSave} onclick={rules.save}
      ><Save size={16} />{t("Save")}</Button
    >
  </div>
{/if}
<div bind:this={top} class="top" aria-hidden="true"></div>
{#if buffer?.count}
  <Button
    small
    type="button"
    class="pending"
    onclick={() => {
      buffer?.show();
      top?.scrollIntoView({ block: "start" });
    }}>{paused ? t("Resume") : t("Show new")} · +{buffer.count}</Button
  >
{/if}

<PanelSurface class="dns-panel">
  {#snippet header()}
    {#if showControls}
      <div class="dns-toolbar">
        <SearchField class="dns-search" label={searchLabel} {placeholder} bind:value={search} />
        <div class="filters">
          <Select bounded options={deviceOptions} bind:selected={device} ariaLabel={t("Device")} />
          {@render matchFilter?.()}
        </div>
        <div class="dns-actions">
          <Tooltip value={groupLabel}>
            <Button
              type="button"
              aria-label={groupLabel}
              aria-pressed={grouped}
              onclick={() => {
                grouped = !grouped;
                if (!grouped && sort === "count") sort = "time";
              }}
            >
              {#if grouped}<LayoutList size={22} />{:else}<ListOrdered size={22} />{/if}
            </Button>
          </Tooltip>
          <Tooltip value={pauseLabel}>
            <Button
              type="button"
              aria-label={pauseLabel}
              aria-pressed={paused}
              disabled={!recording || busy}
              inactive={!recording || busy}
              onclick={onpause}
            >
              {#if paused}<Play size={22} />{:else}<Pause size={22} />{/if}
            </Button>
          </Tooltip>
          <Tooltip value={clearLabel}>
            <Button
              type="button"
              aria-label={clearLabel}
              disabled={cannotClear}
              inactive={cannotClear}
              onclick={onclear}><Clear size={22} /></Button
            >
          </Tooltip>
        </div>
        {#if dropped}<span class="dropped-count">{t("Queries not recorded")}: {dropped}</span>{/if}
        {#if paused || (status && !notice)}
          <span class="connection-state" role="status">
            {paused ? t("Viewing is paused; recording continues.") : status}
          </span>
        {/if}
      </div>
    {/if}
  {/snippet}
  {#if notice}
    <div class="dns-message">
      <Placeholder
        variant={notice.variant}
        subtitle={notice.subtitle}
        compact={!notice.subtitle}
        embedded
        minHeight="auto">{notice.text}</Placeholder
      >
    </div>
  {:else if !total}
    <div class="dns-message">
      <Placeholder variant="empty" compact embedded minHeight="auto">
        {queries.length ? (noMatches ?? t("No matches found")) : emptyText}
      </Placeholder>
    </div>
  {/if}
  {#if total}
    <VirtualList
      {active}
      count={total}
      getKey={rowKey}
      revision={grouped ? groupedRows : rows}
      estimateSize={rowSize.forWidth(width)}
      onmeasure={(measurements) => rowSize.learn(width, measurements)}
      onfirstvisible={(index) => (firstVisible = index)}
    >
      {#snippet table(body)}
        <table
          class="dns-table"
          class:grouped
          class:has-matches={!!result}
          aria-label={t("DNS query results")}
          aria-rowcount={total + 1 + (grouped ? 0 : detailPositions.size)}
        >
          <colgroup>
            {#if grouped}
              <col class="domain-column" /><col class="number-column" /><col
                class="clients-column"
              /><col class="time-column" />
            {:else}
              <col class="time-column" /><col class="client-column" /><col
                class="type-column"
              /><col class="domain-column" /><col class="result-column" />
            {/if}
          </colgroup>
          <thead>
            <tr aria-rowindex="1">
              {#if !grouped}
                {@render sortHeader("time", "Time", timeSort, "Oldest first", "Newest first")}
                <th scope="col"><ColumnHeader label={t("Client")} /></th>
                <th scope="col"><ColumnHeader label={t("Type")} /></th>
              {/if}
              {@render sortHeader("domain", "Domain", domainSort, "A to Z", "Z to A")}
              {#if grouped}
                {@render sortHeader(
                  "count",
                  "Requests",
                  countSort,
                  "Fewest requests first",
                  "Most requests first",
                )}
                <th scope="col"><ColumnHeader label={t("Clients")} /></th>
                {@render sortHeader("time", "Time", timeSort, "Oldest first", "Newest first")}
              {:else}
                <th scope="col"><ColumnHeader label={t("Group")} /></th>
              {/if}
            </tr>
          </thead>
          {@render body()}
        </table>
      {/snippet}
      {#snippet children(index)}
        {#if grouped}
          {@const item = groupedRows[index]}
          <tr aria-rowindex={index + 2}>
            <td class="domain"
              ><span class="cell-label" aria-hidden="true">{t("Domain")}</span><span
                class="cell-value"
                title={item.domain}>{item.domain}</span
              ></td
            >
            <td class="number"
              ><span class="cell-label" aria-hidden="true">{t("Requests")}</span><span
                class="cell-value">{item.count}</span
              ></td
            >
            <td
              ><span class="cell-label" aria-hidden="true">{t("Clients")}</span><span
                class="cell-value client-identities"
              >
                {#each item.clients.slice(0, item.clients.length > 2 ? 1 : 2) as client (client)}
                  {@render clientIdentity(client)}
                {/each}
                {#if item.clients.length > 2}
                  <Popover.Root>
                    <Popover.Trigger
                      class="dns-more-clients"
                      aria-label={`${t("Show all clients")} (${item.clients.length})`}
                      >+{item.clients.length - 1}</Popover.Trigger
                    >
                    <Popover.Portal>
                      <Popover.Content
                        role="dialog"
                        class="dns-query-popover dns-clients-popover"
                        aria-label={t("Clients")}
                        sideOffset={6}
                        collisionPadding={12}
                      >
                        {#each item.clients as client (client)}
                          <div class="dns-client-popover-row">
                            {@render clientIdentity(client)}
                          </div>
                        {/each}
                      </Popover.Content>
                    </Popover.Portal>
                  </Popover.Root>
                {/if}</span
              ></td
            >
            <td class="timestamp"
              ><span class="cell-label" aria-hidden="true">{t("Time")}</span>{@render timestamp(
                index,
              )}</td
            >
          </tr>
        {:else}
          {@const row = rows[index]}
          {@const open = expanded.has(row)}
          {@const rowNumber = queryRowNumber(index)}
          {@const add = () => (addFor = ruleSource?.(row) ?? { name: row.domain })}
          {@const toggle = () => toggleRow(row)}
          <tr
            class="entry"
            class:expandable={!!details}
            class:open
            data-entry-id={row.id}
            aria-rowindex={rowNumber}
            onclick={details
              ? (event) => {
                  if (
                    (event.target as Element).closest("button, a") ||
                    window.getSelection()?.toString()
                  )
                    return;
                  toggle();
                }
              : undefined}
          >
            <td class="timestamp">{@render timestamp(index)}</td>
            <td class="client">{@render clientIdentity(row.client)}</td>
            <td class="type">{@render typeCell(row, exactTime)}</td>
            <td class="domain">
              <div class="domain-content">
                <span class="cell-value name" title={row.domain}>{row.domain}</span>
                {#if row.responseError}<span class="rcode">{row.responseError}</span>{/if}
              </div>
            </td>
            <td class="result">
              <div class="result-content">
                {#if result && row.matched}{@render result(row, toggle)}{:else}{@render addButton(
                    add,
                  )}{/if}
                {#if details}
                  <Button
                    small
                    type="button"
                    class="row"
                    aria-expanded={open}
                    aria-label={row.domain}
                    onclick={toggle}
                  >
                    <MoveDown size={16} />
                  </Button>
                {/if}
              </div>
            </td>
          </tr>
          {#if open && details}
            <tr class="details" aria-rowindex={rowNumber + 1}>
              <td colspan="5">
                {@render details(row)}
                <Button type="button" small class="detail-add" onclick={add} disabled={rules.busy}>
                  <Add size={16} />{t("Add rule to group")}
                </Button>
              </td>
            </tr>
          {/if}
        {/if}
      {/snippet}
    </VirtualList>
  {/if}
</PanelSurface>
<AddRuleDialog entry={addFor} {rules} onclose={() => (addFor = null)} />

<style>
  .client-identity,
  .client-identities {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 0.1rem;
    overflow-wrap: anywhere;
  }
  .client-identity {
    line-height: 1.3;
  }
  .client-identities {
    gap: 0.4rem;
  }
  .client-address {
    color: var(--text-2);
    font-size: var(--text-caption);
  }
  .client-name,
  .client-address {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  /* Reserve two single-line slots so name resolution cannot resize rows.
   * More clients are available in the popover instead of growing the table. */
  .dns-table.grouped .client-identities {
    height: 2.5rem;
    gap: 0.1rem;
    justify-content: center;
  }
  .dns-table.grouped .client-identity {
    flex-direction: row;
    align-items: baseline;
    gap: 0.35rem;
    line-height: 1.2rem;
    white-space: nowrap;
    overflow-wrap: normal;
  }
  .dns-table.grouped .client-identity .client-name {
    min-width: 0;
  }
  .dns-table.grouped .client-identity .client-address {
    flex-shrink: 0;
    max-width: 48%;
  }
  .dns-table :global(button.dns-more-clients) {
    width: fit-content;
    min-height: 1.2rem;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--text-2);
    font: inherit;
    line-height: 1.2rem;
    cursor: pointer;
  }
  .dns-table :global(button.dns-more-clients:hover) {
    color: var(--text);
  }
  .dns-toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .dns-toolbar :global(.dns-search) {
    flex: 1 1 10rem;
  }
  .connection-state,
  .dropped-count {
    flex-basis: 100%;
    color: var(--text-2);
    font-size: var(--text-small);
  }

  .filters {
    display: flex;
    min-width: 0;
    gap: var(--space-2);
    max-width: 45%;
  }
  .filters :global(.select-wrap) {
    min-width: 0;
  }

  .dns-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-left: auto;
    min-width: 0;
  }
  .dns-actions :global(button[aria-pressed="true"]) {
    color: var(--text);
    background-color: var(--bg-dark);
    border-color: var(--bg-light-extra);
  }
  :global(.dns-panel button:focus-visible),
  :global(.query-details:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .dns-message {
    padding: var(--space-4) var(--panel-inset);
  }
  :global(.dns-panel > .virtual-list) {
    overflow: clip;
    border-radius: 0 0 var(--radius-panel) var(--radius-panel);
  }
  .dns-table {
    width: 100%;
    border-spacing: 0;
    background: var(--bg-dark);
    table-layout: fixed;
    text-align: left;
    color: var(--text);
    font: 400 var(--text-body) / var(--line-height-body) var(--font);
  }
  thead {
    position: sticky;
    top: var(--sticky-offset, 0px);
    z-index: 2;
    background: var(--bg-medium);
  }
  .time-sort-header {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .time-column {
    width: 7rem;
  }
  .client-column {
    width: 9.5rem;
  }
  .type-column {
    width: 6rem;
  }
  .has-matches .type-column {
    width: 4.5rem;
  }
  .result-column {
    width: 7.25rem;
  }
  .has-matches .result-column {
    width: 10rem;
  }
  .number-column {
    width: 7rem;
  }
  .clients-column {
    width: 31%;
  }
  th {
    padding: 0;
    vertical-align: middle;
    border-bottom: 1px solid var(--bg-light-extra);
    font-weight: 400;
  }
  td {
    box-sizing: border-box;
    height: 2.75rem;
    padding: 0.1rem var(--space-2);
    vertical-align: middle;
    border-bottom: 1px solid var(--border-light);
  }
  .dns-table.grouped td {
    height: 3rem;
  }
  .domain-content {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .domain .cell-value {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .entry.expandable {
    cursor: pointer;
  }
  .entry:hover,
  .entry:focus-within {
    background: var(--bg-light);
  }
  .cell-value {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .cell-label {
    display: none;
  }
  .timestamp-value {
    display: inline-flex;
    flex-direction: column;
    line-height: 1.25;
  }
  .date {
    color: var(--text);
    font-size: var(--text-caption);
  }
  .timestamp {
    white-space: nowrap;
  }
  .timestamp,
  .client,
  .number,
  .client-identities {
    color: var(--text-2);
    font-size: var(--text-small);
    font-variant-numeric: tabular-nums;
  }
  .type {
    font-size: var(--text-small);
    color: var(--violet-light);
    overflow-wrap: anywhere;
  }
  :global(.dns-query-popover) {
    z-index: 20;
    box-sizing: border-box;
    max-width: min(26rem, calc(100vw - 24px));
    padding: 0.65rem;
    border: 1px solid var(--bg-light-extra);
    border-radius: 0.5rem;
    background: var(--bg-dark-extra);
    color: var(--text-2);
    font: 400 var(--text-caption) / var(--line-height-body) var(--font);
    box-shadow: var(--shadow-popover);
    overflow-wrap: anywhere;
  }
  :global(.dns-query-popover .raw-query) {
    display: block;
  }
  :global(.dns-clients-popover) {
    max-height: min(24rem, calc(100vh - 24px));
    overflow-y: auto;
  }
  :global(.dns-clients-popover .dns-client-popover-row + .dns-client-popover-row) {
    margin-top: 0.5rem;
  }
  @media (min-width: 701px) {
    .type,
    .number,
    .timestamp {
      text-align: center;
    }
  }
  .top {
    height: 1px;
    scroll-margin-top: var(--sticky-offset, 0px);
  }
  .unsaved,
  .result-content,
  :global(.dns-panel button.add) {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    min-width: 0;
  }
  .unsaved {
    justify-content: space-between;
    color: var(--yellow-bright);
    padding: var(--space-2);
    font-size: var(--text-small);
  }
  .unsaved :global(button),
  :global(.dns-panel button.detail-add),
  :global(.dns-panel button.add) {
    gap: var(--space-1);
    font-size: var(--text-small);
  }
  .result-content {
    justify-content: flex-end;
  }
  .result-content :global(button.add) {
    padding: 0.15rem 0.55rem;
    border: 1px dashed var(--bg-light-extra);
    border-radius: 999px;
    font-size: 0.85rem;
    white-space: nowrap;
  }
  .result-content :global(button.add:hover) {
    color: var(--accent);
    border-color: var(--accent);
  }
  :global(.dns-panel button.detail-add) {
    display: flex;
    margin: var(--space-2) 0 0 auto;
  }
  :global(button.pending) {
    position: sticky;
    top: calc(var(--sticky-offset, 0px) + 2.75rem);
    z-index: 3;
    display: flex;
    margin: 0 auto var(--space-2);
    border-color: var(--accent);
    background: var(--bg-dark);
    color: var(--accent);
    box-shadow: var(--shadow-popover);
  }
  .result-content :global(button.row) {
    padding: var(--space-1);
    flex-shrink: 0;
    border: 0;
    background: transparent;
  }
  .open :global(button.row svg) {
    transform: rotate(180deg);
  }
  .rcode {
    padding: 0 0.35rem;
    border-radius: 0.3rem;
    border: 1px solid color-mix(in oklab, var(--red) 50%, transparent);
    color: var(--red);
    font-size: 0.75rem;
    flex-shrink: 0;
    max-width: 50%;
    overflow-wrap: anywhere;
  }
  tr.open,
  tr.details {
    background: var(--bg-medium);
  }
  .dns-table tr.details td {
    padding: var(--space-3);
    font-size: var(--text-small);
  }
  @media (max-width: 700px) {
    .dns-toolbar :global(.dns-search) {
      flex-basis: 100%;
    }
    .filters {
      max-width: 100%;
      flex: 1 1 auto;
    }
    .filters:has(:global(.filter)) {
      justify-content: space-between;
    }
    .dns-table,
    .dns-table :global(tbody) {
      display: block;
    }
    .dns-table colgroup {
      display: none;
    }
    .dns-table thead,
    .dns-table thead tr {
      display: flex;
      flex-wrap: wrap;
    }
    .dns-table thead {
      border-bottom: 1px solid var(--bg-light-extra);
    }
    .dns-table th.sortable {
      padding-inline: var(--space-1);
      border: 0;
    }
    .dns-table th:not(.sortable) {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .dns-table tr:not(thead tr) {
      display: grid;
      border-bottom: 1px solid var(--border-light);
      gap: var(--space-1) var(--space-2);
      padding: var(--space-2);
      align-items: center;
      grid-template-columns: minmax(0, 1fr);
    }
    .dns-table tr.entry {
      grid-template-columns: max-content minmax(0, 1fr) fit-content(6rem) auto;
      grid-template-areas: "domain domain domain domain" "time client type result";
      row-gap: 0.15rem;
      padding-block: 0.35rem;
    }
    .dns-table td,
    .dns-table.grouped td {
      min-width: 0;
      height: auto;
      padding: 0;
      border: 0;
    }
    .entry .domain {
      grid-area: domain;
    }
    .domain .cell-value {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      white-space: normal;
    }
    .entry .client {
      grid-area: client;
    }
    .entry .type {
      grid-area: type;
    }
    .entry .result {
      grid-area: result;
      max-width: 9.5rem;
    }
    .entry .timestamp {
      grid-area: time;
    }
    .grouped td {
      display: grid;
      grid-template-columns: 5.6rem minmax(0, 1fr);
      align-items: start;
      gap: var(--space-2);
    }
    .grouped .domain {
      order: -1;
    }
    .cell-label {
      display: block;
      color: var(--text-2);
      font-size: var(--text-small);
    }
  }
  @media (max-width: 379px) {
    .dns-table th.sortable {
      padding-inline: 0;
    }
    .dns-table tr.entry {
      grid-template-columns: max-content minmax(0, 1fr) auto;
      grid-template-areas: "domain domain result" "time client type";
    }
    .entry .type {
      justify-self: end;
      max-width: 6rem;
      text-align: right;
    }
  }
</style>
