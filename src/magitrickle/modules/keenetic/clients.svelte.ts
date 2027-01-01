import { fetcher } from "../../../shared/utils/fetcher";

const MAX_CLIENTS = 4096;
const MAX_NAME_BYTES = 128;

const encoder = new TextEncoder();

export function parseKeeneticClients(value: unknown): Map<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Invalid Keenetic clients response");
  }
  const raw = (value as { clients?: unknown }).clients;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Invalid Keenetic clients map");
  }
  const result = new Map<string, string>();
  for (const [ip, name] of Object.entries(raw as Record<string, unknown>)) {
    if (result.size >= MAX_CLIENTS) break;
    if (!ip || ip.length > 48 || typeof name !== "string") continue;
    const trimmed = name.trim();
    if (
      !trimmed ||
      /[\u0000-\u001f\u007f-\u009f]/.test(trimmed) ||
      encoder.encode(trimmed).length > MAX_NAME_BYTES
    ) {
      continue;
    }
    result.set(ip, trimmed);
  }
  return result;
}

export class KeeneticClientsStore {
  names = $state.raw<ReadonlyMap<string, string>>(new Map());
  #active = false;
  #abort: AbortController | null = null;

  setActive(active: boolean) {
    if (this.#active === active) return;
    this.#active = active;
    if (active) {
      void this.#load();
    } else {
      this.#abort?.abort();
      this.#abort = null;
    }
  }

  destroy() {
    this.setActive(false);
  }

  async #load() {
    this.#abort?.abort();
    const abort = new AbortController();
    this.#abort = abort;
    try {
      const raw = await fetcher.get<unknown>("/keenetic/clients", {
        signal: abort.signal,
        timeoutMs: 5000,
        silent: true,
        cache: "no-store",
      });
      if (abort.signal.aborted) return;
      this.names = parseKeeneticClients(raw);
    } catch {
      // Keep the last known labels; DNS journal must keep working if RCI is unavailable.
    } finally {
      if (this.#abort === abort) this.#abort = null;
    }
  }
}

export function createClientNames(): KeeneticClientsStore | undefined {
  return new KeeneticClientsStore();
}
