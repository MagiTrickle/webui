<script lang="ts" generics="Q extends JournalQuery">
  import { Popover } from "bits-ui";
  import { type Snippet, untrack } from "svelte";
  import { SvelteMap, SvelteSet } from "svelte/reactivity";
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
  import JournalUpdates from "./JournalUpdates.svelte";
  import MatchBadge from "./MatchBadge.svelte";
  import type { RecordingControls } from "./recording.svelte";
  import RecordingDialog from "./RecordingDialog.svelte";

  import { Add, Clear, List, ListOrdered, MoveDown, Pause, Play } from "../../components/ui/icons";
  import { dnsQueryLabel, dnsTypeColor } from "../../utils/dns-type";
  import {
    type DnsTimeSort,
    filterDnsQueries,
    groupDnsQueries,
    type JournalAddition,
    type JournalQuery,
    type JournalRules,
    nextDnsTimeSort,
    type RuleSource,
    sortDnsByCount,
    sortDnsByDomain,
    sortDnsByTime,
  } from "./data";
  import { matchesJournalRule } from "./suggestions";

  type Row = Q & { queries?: Q[] };
  type Notice = {
    text: string;
    subtitle?: string;
    variant: "loading" | "empty" | "neutral" | "error";
  };
  type Props = {
    queries: Q[];
    timeline?: (queries: Q[]) => Row[];
    clientNames?: ReadonlyMap<string, string>;
    searchLabel: string;
    placeholder?: string;
    matchFilter?: Snippet;
    active: boolean;
    matches?: (row: Q, text: string, added?: JournalAddition) => boolean;
    result?: Snippet<[Q, () => void]>;
    details?: Snippet<[Q, boolean]>;
    ruleSource?: (row: Q) => RuleSource;
    rules: JournalRules;
    recording: boolean;
    paused: boolean;
    onpause: () => void;
    controls: RecordingControls;
    dropped?: number;
    status?: string;
    notice?: Notice;
    buffer?: {
      count: number;
      show: () => void;
      setScrolledAway: (away: boolean) => void;
    };
  };
  let {
    queries,
    timeline,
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
    controls,
    dropped,
    status,
    notice,
    buffer,
  }: Props = $props();

  const initialRowSize = { desktop: 44, mobile: 65 };
  const querySize = new SizeEstimate(initialRowSize);
  const groupSize = new SizeEstimate(initialRowSize);
  const width = $derived(innerWidth.current ?? 1280);
  const noGroups = $derived(!rules.busy && rules.groups.length === 0);
  const disableAdd = $derived(rules.busy || noGroups);
  let addFor = $state.raw<RuleSource | null>(null);
  const expanded = new SvelteSet<Q>();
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

  // Keep just the IDs of rules added here. Look up the current draft so renames,
  // edits, deletes and a save that replaces the editor objects stay in sync.
  const addedIds = new SvelteMap<string, string>();
  const additions = $derived.by(() => {
    const current: JournalAddition[] = [];
    for (const [ruleId, groupId] of addedIds) {
      const group = rules.groups.find((item) => item.id === groupId);
      const rule = group?.rules.find((item) => item.id === ruleId);
      if (group && rule?.enable) {
        current.push({
          groupId,
          name: group.name || groupId,
          color: group.color,
          ruleId,
          type: rule.type,
          pattern: rule.rule,
        });
      }
    }
    return current.reverse();
  });
  function addedMatch(row: Q) {
    if (row.match_id || !additions.length) return;
    const aliases = ruleSource?.(row).aliases;
    return additions.find(
      ({ type, pattern }) =>
        matchesJournalRule(row.domain, type, pattern) ||
        aliases?.some((name) => matchesJournalRule(name, type, pattern)),
    );
  }

  const filtered = $derived(
    filterDnsQueries(
      queries,
      search,
      device,
      matches && ((row, text) => matches(row, text, addedMatch(row))),
    ),
  );
  const groupedRows = $derived.by(() => {
    const rows = groupDnsQueries(filtered);
    if (sort === "count") return sortDnsByCount(rows, countSort);
    if (sort === "domain") return sortDnsByDomain(rows, domainSort);
    return sortDnsByTime(rows, timeSort, (row) => row.lastTime);
  });
  const individual: Row[] = $derived(timeline?.(filtered) ?? filtered);
  const rows = $derived(
    sort === "domain"
      ? sortDnsByDomain(individual, domainSort)
      : sortDnsByTime(individual, timeSort, (row) => row.time_ms),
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
  const message = $derived.by((): Notice | undefined => {
    if (controls.error) return { variant: "error", text: controls.error };
    if (notice) return notice;
    if (hasRows) return;
    if (queries.length) return { variant: "empty", text: t("No matching DNS queries") };
    if (recording) return { variant: "empty", text: t("No DNS queries captured yet") };
    return {
      variant: "empty",
      text: t("DNS recording is off"),
      subtitle: t("No DNS history is collected until you start recording."),
    };
  });
  const busy = $derived(controls.busy);
  const clearLabel = $derived(t("Clear history"));
  const cannotClear = $derived(busy || (!queries.length && !buffer?.count));
  const pauseLabel = $derived(paused ? t("Resume") : t("Pause"));
  const groupLabel = $derived(grouped ? t("Individual queries") : t("Group by domain"));

  function showUpdates() {
    buffer?.show();
    top?.scrollIntoView({ block: "start" });
  }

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
  // A live burst can be rebuilt when a sibling arrives. Its first query stays the same.
  function anchor(row: Row): Q {
    return row.queries?.[0] ?? row;
  }
  function toggleRow(row: Q) {
    if (expanded.has(row)) expanded.delete(row);
    else expanded.add(row);
  }
  // A detail row shares its query's virtual item, but has its own table row number.
  const detailPositions = $derived.by(() => {
    const positions = new Map<Q, number>();
    if (expanded.size) {
      const open = new Set(expanded);
      for (let i = 0; i < rows.length && positions.size < open.size; i++) {
        const query = anchor(rows[i]);
        if (open.has(query)) positions.set(query, i);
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
    class:with-updates={field === "domain" && buffered}
    aria-label={field === "domain" ? t(label) : undefined}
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
    {#if field === "domain" && buffered}
      <div class="updates-slot">
        {#if buffer?.count}
          <JournalUpdates count={buffer.count} {paused} compact onshow={showUpdates} />
        {/if}
      </div>
    {/if}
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

{#snippet addButton(add: () => void, withLabel = false)}
  <Tooltip value={noGroups ? t("No groups yet") : t("Add to group")}>
    <Button
      small
      type="button"
      class="add"
      aria-label={t("Add to group")}
      aria-description={noGroups ? t("No groups yet") : undefined}
      disabled={disableAdd}
      onclick={disableAdd ? undefined : add}
    >
      <Add size={withLabel ? 18 : 20} aria-hidden="true" />
      {#if withLabel}{t("Add to group")}{/if}
    </Button>
  </Tooltip>
{/snippet}

<RecordingDialog {controls} />
<div bind:this={top} class="top" aria-hidden="true"></div>
<PanelSurface class="dns-panel">
  {#snippet header()}
    {#if showControls}
      <div class="dns-toolbar">
        <SearchField class="dns-search" label={searchLabel} {placeholder} bind:value={search} />
        <div class="filters">
          <Select
            bounded
            compact
            truncate
            options={deviceOptions}
            bind:selected={device}
            ariaLabel={t("Device")}
          />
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
              {#if grouped}<List size={22} />{:else}<ListOrdered size={22} />{/if}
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
              onclick={() => (controls.confirmation = "clear")}><Clear size={22} /></Button
            >
          </Tooltip>
        </div>
        {#if dropped}<span class="dropped-count">{t("Queries not recorded")}: {dropped}</span>{/if}
        {#if paused || (status && !notice && !controls.error)}
          <span class="connection-state" role="status">
            {paused ? t("Viewing is paused; recording continues.") : status}
          </span>
        {/if}
      </div>
    {/if}
  {/snippet}
  {#if buffer?.count && !hasRows}
    <JournalUpdates count={buffer.count} {paused} onshow={showUpdates} />
  {/if}
  {#if message}
    <div class="dns-message">
      <Placeholder
        variant={message.variant}
        subtitle={message.subtitle}
        compact={!message.subtitle}
        embedded
        minHeight="auto">{message.text}</Placeholder
      >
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
          aria-label={t("DNS query results")}
          aria-rowcount={total + 1 + (grouped ? 0 : detailPositions.size)}
        >
          <colgroup>
            <col class="time-column" />
            <col class="client-column" />
            <col class="domain-column" />
            <col class="result-column" />
          </colgroup>
          <thead>
            <tr aria-rowindex="1">
              {@render sortHeader("time", "Time", timeSort, "Oldest first", "Newest first")}
              <th scope="col">
                <ColumnHeader label={grouped ? t("Clients") : t("Client")} />
              </th>
              {@render sortHeader("domain", "Domain", domainSort, "A to Z", "Z to A")}
              {#if grouped}
                {@render sortHeader(
                  "count",
                  "Requests",
                  countSort,
                  "Fewest requests first",
                  "Most requests first",
                )}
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
          <tr class="summary" aria-rowindex={index + 2}>
            <td class="timestamp">{@render timestamp(index)}</td>
            <td class="client">
              <span class="cell-value client-identities">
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
                {/if}
              </span>
            </td>
            <td class="domain">
              <span class="cell-value" title={item.domain}>{item.domain}</span>
            </td>
            <td class="number"><span class="cell-value">{item.count}</span></td>
          </tr>
        {:else}
          {@const row = rows[index]}
          {@const query = anchor(row)}
          {@const added = addedMatch(row)}
          {@const open = expanded.has(query)}
          {@const rowNumber = queryRowNumber(index)}
          {@const add = () => (addFor = ruleSource?.(row) ?? { name: row.domain })}
          {@const toggle = () => toggleRow(query)}
          <tr
            class="entry"
            class:open
            data-entry-id={row.id}
            aria-rowindex={rowNumber}
            onclick={(event) => {
              if (
                (event.target as Element).closest("button, a") ||
                window.getSelection()?.toString()
              )
                return;
              toggle();
            }}
          >
            <td class="timestamp">{@render timestamp(index)}</td>
            <td class="client">{@render clientIdentity(row.client)}</td>
            <td class="domain">
              <div class="domain-content">
                <span class="cell-value name" title={row.domain}>{row.domain}</span>
                {#if row.responseError}<span class="rcode">{row.responseError}</span>{/if}
              </div>
            </td>
            <td class="result">
              <div class="result-content" class:matched={!!row.match_id || !!added}>
                {#if result && row.match_id}
                  {@render result(row, toggle)}
                {:else if added}
                  <MatchBadge
                    name={added.name}
                    color={added.color}
                    title={t("Go to rule")}
                    onclick={() => rules.open(added.groupId, added.ruleId)}
                  />
                {:else}
                  {@render addButton(add)}
                {/if}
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
              </div>
            </td>
          </tr>
          {#if open}
            <tr class="details" aria-rowindex={rowNumber + 1}>
              <td colspan="4">
                <dl aria-label={t("DNS query details")}>
                  <dt>{t("Domain")}</dt>
                  <dd>{row.domain}</dd>
                  <dt>{t("Client")}</dt>
                  <dd>
                    {[
                      clientNames?.get(row.client),
                      row.endpoint || row.client || "—",
                      row.protocol.toUpperCase(),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </dd>
                  <dt>{t("Type")}</dt>
                  <dd class="query-types">
                    {#each row.queries ?? [row] as item (item.id)}
                      <span class="raw-query">
                        <span
                          class="query-type"
                          style:color={dnsTypeColor(item.qtype)}
                          title={typeof item.qtype === "number" ? "TYPE " + item.qtype : undefined}
                          >{dnsQueryLabel(item.qtype)}</span
                        >
                        <time datetime={new Date(item.time_ms).toISOString()}
                          >{exactTime(item.time_ms)}</time
                        >
                      </span>
                    {/each}
                  </dd>
                  {@render details?.(row, !!added)}
                </dl>
                {#if row.match_id}
                  <div class="detail-actions">
                    {@render addButton(add, true)}
                  </div>
                {/if}
              </td>
            </tr>
          {/if}
        {/if}
      {/snippet}
    </VirtualList>
  {/if}
</PanelSurface>
<AddRuleDialog
  entry={addFor}
  {rules}
  onadded={(groupId, ruleId) => addedIds.set(ruleId, groupId)}
  onclose={() => (addFor = null)}
/>

<style>
  .client-identity {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 0.1rem;
    overflow-wrap: anywhere;
    line-height: 1.3;
  }
  /* A second client and the overflow button occupy the same line. */
  .client-identities {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-auto-rows: 1.2rem;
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
    max-width: max(5rem, 48%);
  }
  .dns-table :global(button.dns-more-clients) {
    width: fit-content;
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

  :global(.dns-panel) {
    --client-column: 9.5rem;
  }
  .filters {
    display: flex;
    align-items: center;
    min-width: 0;
    gap: var(--space-2);
    max-width: 45%;
    --select-label-max: var(--client-column);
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
  :global(.dns-panel button:focus-visible) {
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
    --time-column: 7rem;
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
  /* Keep the update action inside the sticky header. Reserving its slot also
     keeps the header and the row being read still when the first batch arrives. */
  .with-updates {
    --journal-updates-width: 3.25rem;
    position: relative;
    padding-inline: calc(var(--journal-updates-width) + var(--space-1));
  }
  .updates-slot {
    position: absolute;
    inset-block: 0;
    inset-inline-end: var(--space-1);
    width: var(--journal-updates-width);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .time-column {
    width: var(--time-column);
  }
  .client-column {
    width: var(--client-column);
  }
  .result-column {
    width: clamp(8rem, 16vw, 10rem);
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
  .entry {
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
  .number {
    color: var(--text-2);
    font-size: var(--text-small);
    font-variant-numeric: tabular-nums;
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
  :global(.dns-clients-popover) {
    max-height: min(24rem, calc(100vh - 24px));
    overflow-y: auto;
  }
  :global(.dns-clients-popover .dns-client-popover-row + .dns-client-popover-row) {
    margin-top: 0.5rem;
  }
  @media (min-width: 701px) {
    .number,
    .timestamp {
      text-align: center;
    }
  }
  /* Keep the scroll target measurable without adding a gap above the panel. */
  .top {
    position: absolute;
    width: 1px;
    height: 1px;
    pointer-events: none;
    scroll-margin-top: var(--sticky-offset, 0px);
  }
  td.result {
    padding-inline: var(--space-1);
  }
  .result-content {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-1);
    min-width: 0;
  }
  @media (min-width: 701px) {
    .result-content:not(.matched) {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
    }
    .result-content :global([data-tooltip-trigger]) {
      grid-column: 2;
    }
    .result-content :global(button.row) {
      justify-self: end;
    }
  }
  .dns-table :global(button.add:disabled) {
    opacity: 0.3;
    cursor: default;
    background: transparent;
    border-color: transparent;
    color: var(--text-2);
  }
  .result-content :global(button.add:enabled:hover) {
    color: var(--accent);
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
    padding: var(--space-3) var(--space-2);
    font-size: var(--text-small);
  }
  .detail-actions {
    display: flex;
    justify-content: flex-end;
    margin-top: var(--space-2);
  }
  .detail-actions :global(button) {
    gap: var(--space-1);
    font-size: var(--text-small);
  }
  dl {
    display: grid;
    grid-template-columns: var(--time-column) minmax(0, 1fr);
    row-gap: 0.35rem;
    margin: 0;
  }
  dl :global(dt) {
    padding-inline-start: var(--space-5);
    color: var(--text-2);
  }
  dl :global(dd) {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .query-types {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
  }
  .raw-query {
    display: inline-flex;
    align-items: baseline;
    gap: var(--space-2);
  }
  .raw-query time {
    color: var(--text-2);
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 700px) {
    .dns-table tr.details td {
      padding: var(--space-1) 0;
    }
    dl {
      grid-template-columns: max-content minmax(0, 1fr);
      column-gap: var(--space-2);
    }
    dl :global(dt) {
      padding-inline-start: 0;
    }
    .query-types {
      display: grid;
      grid-template-columns: auto auto;
      justify-content: start;
      column-gap: var(--space-2);
    }
    .raw-query {
      display: contents;
    }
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
    .dns-table thead tr {
      width: 100%;
    }
    .count-sort-header {
      margin-left: auto;
    }
    .dns-table th.sortable {
      padding-inline: var(--space-1);
      border: 0;
    }
    .dns-table th.with-updates {
      flex: 1 0 auto;
      padding-inline-end: calc(var(--journal-updates-width) + var(--space-1));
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
    .dns-table tr.entry,
    .dns-table tr.summary {
      row-gap: 0.15rem;
      padding-block: 0.35rem;
    }
    .dns-table tr.entry {
      grid-template-columns: max-content minmax(0, 1fr) auto;
      grid-template-areas: "domain domain domain" "time client result";
    }
    .dns-table tr.summary {
      grid-template-columns: max-content minmax(0, 1fr) 5.6rem;
      grid-template-rows: auto minmax(1.5rem, auto);
      grid-template-areas: "domain domain domain" "time client count";
    }
    .dns-table td {
      min-width: 0;
      height: auto;
      padding: 0;
      border: 0;
    }
    .domain {
      grid-area: domain;
    }
    .domain .cell-value {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      white-space: normal;
    }
    .client {
      grid-area: client;
    }
    .entry .result {
      grid-area: result;
      justify-self: end;
      max-width: 9.5rem;
    }
    .timestamp {
      grid-area: time;
    }
    .number {
      grid-area: count;
      text-align: center;
    }
  }
  @media (max-width: 379px) {
    .dns-table tr.entry {
      column-gap: var(--space-1);
    }
    .dns-table th.sortable {
      padding-inline-start: 0;
    }
    .dns-table th.sortable:not(.with-updates) {
      padding-inline-end: 0;
    }
    .entry .timestamp,
    .entry .client {
      font-size: var(--text-caption);
    }
  }
</style>
