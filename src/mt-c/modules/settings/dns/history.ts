import { parseCaptureState, type CaptureState } from "../../../../shared/modules/journal/capture";
import { JournalHistory } from "../../../../shared/modules/journal/history";
import { dnsClientNames, normalizeDnsClient, type DnsQuery, type DnsQueryResponse } from "./data";
import { applyDnsEvent, isDnsQuery, type StreamEvent } from "./stream";

export { parseCaptureState, type CaptureState } from "../../../../shared/modules/journal/capture";
export function applyCaptureHistory(state: DnsQueryResponse, event: StreamEvent): DnsQueryResponse {
  const result = applyDnsEvent(state, event);
  if (event.event !== "query") return result;
  const value = JSON.parse(event.data) as { retained_from?: number; id: number };
  if (value.retained_from === undefined) return result;
  if (
    !Number.isSafeInteger(value.retained_from) ||
    value.retained_from < 1 ||
    value.retained_from > value.id
  )
    throw new Error("Invalid DNS retention boundary");
  return { ...result, queries: result.queries.filter((row) => row.id >= value.retained_from!) };
}

export type DnsHistoryView = {
  queries: DnsQuery[];
  capacity: number;
  capture: CaptureState | null;
  clientNames: ReadonlyMap<string, string>;
};

/** Bounded, non-reactive ingest ring. Each network event is O(1), apart from
 * evicting rows that actually leave retention. The component publishes an
 * immutable view once per animation frame, not once per DNS request. No event
 * queue grows while the browser is busy; only the retained history is stored.
 * Snapshots/aliases are committed atomically by the SSE receiver. */
export function createDnsHistory(initial: DnsHistoryView) {
  const history = new JournalHistory<DnsQuery>();
  history.replace(initial.queries, initial.capacity);
  let capture = initial.capture ? { ...initial.capture } : null;
  /* Reusing a viewer's last committed labels keeps them visible while a
   * resumed SSE waits for the router's first fresh inventory. An explicit
   * clients event (even an empty one) always replaces this provisional map. */
  let labelsKnown = initial.clientNames.size > 0;
  let names = new Map(initial.clientNames);
  let cachedNames: ReadonlyMap<string, string> = names;
  let namesDirty = true;
  let labeledRows: DnsQuery[] | undefined;

  function ingest(event: StreamEvent) {
    if (event.event === "capture") {
      const state = parseCaptureState(JSON.parse(event.data));
      if (!state.enabled || state.capacity !== history.capacity) history.clear(state.capacity);
      if (!state.enabled) {
        // Stopping capture is a new lifecycle, not a transient tab suspension.
        names = new Map();
        labelsKnown = false;
        namesDirty = true;
      }
      capture = { ...state };
      return;
    }
    if (event.event === "clients") {
      // Only completed/validated metadata reaches us from createSnapshotReceiver.
      if (!event.clients || event.clients.length > 2048)
        throw new Error("Invalid DNS client inventory");
      names = new Map(event.clients.map((entry) => [entry.ip, entry.name]));
      labelsKnown = true;
      labeledRows = undefined;
      namesDirty = true;
      return;
    }
    if (event.event === "snapshot") {
      const state = applyDnsEvent({ queries: [], capacity: history.capacity }, event);
      history.replace(state.queries, state.capacity);
      return;
    }
    if (event.event === "clear") {
      const value = JSON.parse(event.data) as Partial<CaptureState>;
      if (typeof value.enabled === "boolean") capture = { ...parseCaptureState(value) };
      history.clear();
      return;
    }
    if (event.event !== "query" || capture?.enabled === false) return;
    const value: unknown = JSON.parse(event.data);
    if (!isDnsQuery(value)) throw new Error("Invalid DNS query event");
    const extra = value as DnsQuery & { retained_from?: number; memory_used?: number };
    const retained = extra.retained_from ?? Math.max(1, value.id - history.capacity + 1);
    if (
      capture &&
      extra.memory_used !== undefined &&
      (!Number.isSafeInteger(extra.memory_used) ||
        extra.memory_used < 0 ||
        (capture.memory_limit && extra.memory_used > capture.memory_limit))
    )
      throw new Error("Invalid DNS memory usage");
    if (!history.ingest(normalizeDnsClient(value), retained) || !capture) return;
    if (extra.memory_used !== undefined) capture.memory_used = extra.memory_used;
    capture.count = history.count;
  }

  function view(): DnsHistoryView {
    const queries = history.rows;
    // Legacy inline labels are rebuilt only from retained rows, never an
    // unbounded map of every device ever seen. Once/frame, not once/event.
    if (!labelsKnown && labeledRows !== queries) {
      names = dnsClientNames(queries);
      labeledRows = queries;
      namesDirty = true;
    }
    if (namesDirty) {
      cachedNames = new Map(names);
      namesDirty = false;
    }
    return {
      queries,
      capacity: history.capacity,
      capture: capture ? { ...capture } : null,
      clientNames: cachedNames,
    };
  }
  return { ingest, view };
}
