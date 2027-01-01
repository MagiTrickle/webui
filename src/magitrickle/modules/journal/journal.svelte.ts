import { parse } from "valibot";

import { token } from "../../../shared/data/auth.svelte";
import { JournalBuffer } from "../../../shared/modules/journal/buffer.svelte";

import { type CaptureState, parseCaptureState } from "../../../shared/modules/journal/capture";
import type { JournalAddition, JournalQuery } from "../../../shared/modules/journal/data";
import { JournalHistory } from "../../../shared/modules/journal/history";
import { dnsTypeCode } from "../../../shared/utils/dns-type";
import { API_BASE, fetcher, HttpError } from "../../../shared/utils/fetcher";
import { clientHost } from "./format";
import { SSEParser } from "./sse";
import { type JournalEntry, JournalEntrySchema } from "./types";

export type JournalStatus =
  "idle" | "connecting" | "live" | "reconnecting" | "busy" | "unavailable";
export type MatchFilter = "all" | "matched" | "unmatched";

const RECONNECT_MIN_MS = 1000;
const RECONNECT_MAX_MS = 15000;
type JournalRecord = JournalQuery & { entry: JournalEntry };

export function entryMatchesQuery(
  { entry }: JournalRecord,
  query: string,
  filter: MatchFilter,
  added?: JournalAddition,
  clientName?: string,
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
  if (clientName?.toLowerCase().includes(query)) return true;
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
  #history = new JournalHistory<JournalRecord>();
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
  #capture = $state.raw<CaptureState | null>(null);
  get recording() {
    return this.#capture?.enabled ?? null;
  }
  get dropped() {
    return this.#capture?.dropped;
  }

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
    this.#setCapture(parseCaptureState(result), true);
  }

  #setCapture(capture: CaptureState, reset = false) {
    this.#capture = capture;
    if (!reset && capture.enabled && this.#history.capacity === capture.capacity) return;
    this.#lastEventId = "";
    this.paused = false;
    this.scrolledAway = false;
    this.#buffer.clear();
    this.#history.replace([], capture.capacity);
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
  }

  #disconnect() {
    if (this.#retryTimer !== null) {
      clearTimeout(this.#retryTimer);
      this.#retryTimer = null;
    }
    this.#abort?.abort();
    this.#abort = null;
    cancelAnimationFrame(this.#frame);
    if (this.#frame) this.#flush();
  }

  #scheduleReconnect() {
    if (!this.#wanted || this.#retryTimer !== null) return;
    // "busy" stays on screen while retrying: the server's answer is not going to change soon.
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
      const capture = parseCaptureState(
        await fetcher.get<unknown>("/system/dns/capture", {
          signal: abort.signal,
          timeoutMs: 8000,
          silent: true,
          cache: "no-store",
        }),
      );
      if (abort.signal.aborted) return;
      this.#setCapture(capture);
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
      // A rejected event must not leave a live stream behind on retry.
      abort.abort();
      console.warn("DNS journal:", error);
      this.#scheduleReconnect();
    }
  }

  #handle(event: string, data: string, id: string | undefined) {
    if (event === "hello") {
      const hello = JSON.parse(data) as { size?: unknown; resumed?: unknown };
      const capture = parseCaptureState(hello);
      if (hello.size !== capture.capacity || typeof hello.resumed !== "boolean")
        throw new Error("Invalid journal cursor status");
      // Stop and clear invalidate every viewer's cursor, including held rows.
      this.#setCapture(capture, !hello.resumed);
      this.#connectedOnce = true;
      this.status = "live";
      this.#retryDelay = RECONNECT_MIN_MS;
      return;
    }
    if (event === "capture") {
      this.#setCapture(parseCaptureState(JSON.parse(data)));
      return;
    }
    if (event !== "entry" || !this.recording) return;
    const entry = parse(JournalEntrySchema, JSON.parse(data));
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
    if (!this.#history.ingest(record, entry.retained_from)) return;
    if (id) this.#lastEventId = id;
    if (!this.#frame) this.#frame = requestAnimationFrame(() => this.#flush());
  }

  /** Publish one immutable snapshot per frame, even for a burst of DNS answers. */
  #flush() {
    this.#frame = 0;
    this.#buffer.update(this.#history.rows, this.#history.capacity, this.held);
  }
}
