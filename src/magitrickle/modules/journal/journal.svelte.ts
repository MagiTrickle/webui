import { token } from "../../../shared/data/auth.svelte";
import { JournalBuffer } from "../../../shared/modules/journal/buffer.svelte";

import type { JournalAddition, JournalQuery } from "../../../shared/modules/journal/data";
import { dnsTypeCode } from "../../../shared/utils/dns-type";
import { API_BASE, fetcher, HttpError } from "../../../shared/utils/fetcher";
import { clientHost } from "./format";
import { SSEParser } from "./sse";
import type { JournalEntry, JournalHello } from "./types";

export type JournalStatus =
  | "idle"
  | "connecting"
  | "live"
  | "reconnecting"
  | "disabled"
  | "busy"
  | "unavailable";
export type MatchFilter = "all" | "matched" | "unmatched";

const RECONNECT_MIN_MS = 1000;
const RECONNECT_MAX_MS = 15000;
type JournalRecord = JournalQuery & { entry: JournalEntry };

function readCapture(value: unknown) {
  if (
    !value ||
    typeof value !== "object" ||
    !("enabled" in value) ||
    typeof value.enabled !== "boolean" ||
    !("capacity" in value) ||
    typeof value.capacity !== "number" ||
    !Number.isSafeInteger(value.capacity) ||
    value.capacity < 0 ||
    value.capacity > 100000 ||
    (value.enabled && !value.capacity)
  )
    throw new Error("Invalid DNS recording status");
  return { enabled: value.enabled, capacity: value.capacity };
}

export function entryMatchesQuery(
  { entry }: JournalRecord,
  query: string,
  filter: MatchFilter,
  added?: JournalAddition,
) {
  const matched = !!entry.matches.length || !!added;
  if (filter === "matched" && !matched) return false;
  if (filter === "unmatched" && matched) return false;
  if (!query) return true;
  if (
    added &&
    (added.name.toLowerCase().includes(query) || added.pattern.toLowerCase().includes(query))
  )
    return true;
  if (entry.name.toLowerCase().includes(query)) return true;
  if (entry.client.toLowerCase().includes(query)) return true;
  if (entry.answers.some((answer) => answer.value.toLowerCase().includes(query))) return true;
  return entry.matches.some(
    (match) => match.name.toLowerCase().includes(query) || match.rule.toLowerCase().includes(query),
  );
}

/**
 * Live DNS journal fed by the backend's SSE stream.
 *
 * EventSource cannot send the Authorization header, so the stream is read with fetch.
 * The connection is held only while `wanted` is set (journal tab open and page visible):
 * browsers allow few connections per host over HTTP/1.1, and idle streams in background
 * tabs would starve the rest of the UI. On reconnect, Last-Event-ID resumes the stream.
 */
export class JournalStore {
  #buffer = new JournalBuffer<JournalRecord>();
  /** Newest first. */
  get entries() {
    return this.#buffer.entries;
  }
  /** Entries that arrived while the list was held (paused or scrolled away), newest first. */
  get pending() {
    return this.#buffer.pending;
  }
  status = $state<JournalStatus>("idle");
  capacity = $state(0);
  recording = $state<boolean | null>(null);

  paused = $state(false);
  /** The user scrolled down the list: new rows must not push what they are reading. */
  scrolledAway = $state(false);
  held = $derived(this.paused || this.scrolledAway);

  #wanted = false;
  #connectedOnce = false;
  #abort: AbortController | null = null;
  #lastEventId = "";
  #retryDelay = RECONNECT_MIN_MS;
  #retryTimer: number | null = null;
  #incoming: JournalRecord[] = [];
  #incomingStart = 0;
  #frame = 0;

  /** Connects or disconnects; safe to call repeatedly with the same value. */
  setWanted(wanted: boolean) {
    if (this.#wanted === wanted) return;
    this.#wanted = wanted;
    if (wanted) {
      this.#retryDelay = RECONNECT_MIN_MS;
      void this.#connect();
    } else {
      this.#disconnect();
      this.status = "idle";
    }
  }

  destroy() {
    this.setWanted(false);
  }

  togglePaused() {
    this.paused = !this.paused;
    if (!this.held) this.releasePending();
  }

  setScrolledAway(value: boolean) {
    if (this.scrolledAway === value) return;
    this.scrolledAway = value;
    if (!this.held) this.releasePending();
  }

  releasePending() {
    this.#buffer.release();
  }

  applyChange(result: unknown) {
    const capture = readCapture(result);
    this.#reset();
    this.recording = capture.enabled;
    this.capacity = capture.capacity;
  }

  #reset() {
    this.#lastEventId = "";
    this.paused = false;
    this.scrolledAway = false;
    this.#buffer.clear();
    this.#incoming = [];
    this.#incomingStart = 0;
  }

  #disconnect() {
    if (this.#retryTimer !== null) {
      clearTimeout(this.#retryTimer);
      this.#retryTimer = null;
    }
    this.#abort?.abort();
    this.#abort = null;
    cancelAnimationFrame(this.#frame);
    this.#flush();
  }

  #scheduleReconnect() {
    if (!this.#wanted || this.#retryTimer !== null) return;
    // "disabled" and "busy" stay on screen while retrying: the server's answer is not going to change soon.
    if (this.status === "live" || (this.status === "connecting" && this.#connectedOnce)) {
      this.status = "reconnecting";
    }
    const delay = this.#retryDelay;
    this.#retryDelay = Math.min(this.#retryDelay * 2, RECONNECT_MAX_MS);
    this.#retryTimer = window.setTimeout(() => {
      this.#retryTimer = null;
      void this.#connect();
    }, delay);
  }

  async #connect() {
    this.#disconnect();
    const abort = new AbortController();
    this.#abort = abort;
    if (this.status !== "reconnecting") this.status = "connecting";

    // On older daemons opening the stream itself starts recording. Check
    // for explicit recording controls before every new connection.
    try {
      const capture = readCapture(
        await fetcher.get<unknown>("/system/dns/capture", {
          signal: abort.signal,
          timeoutMs: 8000,
          silent: true,
          cache: "no-store",
        }),
      );
      if (abort.signal.aborted) return;
      if (!capture.enabled) this.#reset();
      this.recording = capture.enabled;
      this.capacity = capture.capacity;
    } catch (error) {
      if (abort.signal.aborted) return;
      this.status = "unavailable";
      if (!(error instanceof HttpError && [401, 403, 404, 405].includes(error.status)))
        this.#scheduleReconnect();
      return;
    }

    const headers: Record<string, string> = { Accept: "text/event-stream" };
    if (token.current) headers.Authorization = `Bearer ${token.current}`;
    if (this.#lastEventId) headers["Last-Event-ID"] = this.#lastEventId;

    try {
      const res = await fetch(`${API_BASE}/dns/journal`, {
        headers,
        signal: abort.signal,
        cache: "no-store",
      });
      if (abort.signal.aborted) return;
      if (res.status === 401 || res.status === 403) {
        token.reset();
        return;
      }
      if (res.status === 429) {
        this.status = "busy";
        throw new Error("too many journal connections");
      }
      if (!res.ok || !res.body) throw new Error(`journal stream: HTTP ${res.status}`);

      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      const parser = new SSEParser();
      for (;;) {
        const { value, done } = await reader.read();
        if (abort.signal.aborted) return;
        if (done) break;
        for (const message of parser.push(value)) {
          this.#handle(message.event, message.data, message.id);
        }
      }
      throw new Error("journal stream closed");
    } catch (error) {
      if (abort.signal.aborted) return;
      console.warn("DNS journal:", error);
      this.#scheduleReconnect();
    }
  }

  #handle(event: string, data: string, id: string | undefined) {
    if (event === "hello") {
      const hello = JSON.parse(data) as JournalHello;
      const capture = readCapture({ enabled: hello.enabled, capacity: hello.size });
      if (typeof hello.resumed !== "boolean") throw new Error("Invalid journal cursor status");
      // Stop and clear invalidate every viewer's cursor, including held rows.
      if (!hello.resumed || !capture.enabled) this.#reset();
      this.capacity = capture.capacity;
      this.recording = capture.enabled;
      this.#buffer.update(this.#buffer.latest, this.capacity, this.held);
      if (hello.size > 0) this.#connectedOnce = true;
      this.status = hello.size > 0 ? "live" : "disabled";
      this.#retryDelay = RECONNECT_MIN_MS;
      return;
    }
    if (event !== "entry" || !this.recording) return;
    if (id) this.#lastEventId = id;
    if (this.capacity < 1) return;
    const entry = JSON.parse(data) as JournalEntry;
    const record: JournalRecord = {
      id: entry.id,
      time_ms: entry.time,
      domain: entry.name,
      qtype: dnsTypeCode(entry.type) ?? entry.type,
      protocol: entry.network,
      client: clientHost(entry.client),
      endpoint: entry.client,
      match_id: entry.matches.at(-1)?.id,
      responseError: entry.rcode === "NOERROR" ? undefined : entry.rcode,
      entry,
    };
    // Bound arrivals even if many SSE chunks are handled before the next frame.
    if (this.#incoming.length < this.capacity) this.#incoming.push(record);
    else {
      this.#incoming[this.#incomingStart] = record;
      this.#incomingStart = (this.#incomingStart + 1) % this.capacity;
    }
    this.#scheduleFlush();
  }

  /** Batches entries per frame: a burst of DNS answers must not re-render the list per message. */
  #scheduleFlush() {
    if (!this.#frame) this.#frame = requestAnimationFrame(() => this.#flush());
  }

  #flush() {
    this.#frame = 0;
    if (!this.#incoming.length) return;
    const batch = [
      ...this.#incoming.slice(this.#incomingStart),
      ...this.#incoming.slice(0, this.#incomingStart),
    ].reverse();
    this.#incoming = [];
    this.#incomingStart = 0;
    this.#buffer.append(batch, this.capacity, this.held);
  }
}
