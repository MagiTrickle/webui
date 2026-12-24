import { safeParse } from "valibot";

import { parseDnsExclusions } from "../../../shared/modules/dns/interception";
import { fetcher } from "../../../shared/utils/fetcher";
import { HttpError } from "../../../shared/utils/http-error";
import { interceptionSettingsSchema, readDnsProxySnapshot, type DnsProxySnapshot } from "./config";

class DnsProxyState {
  snapshot = $state.raw<DnsProxySnapshot>();
  interceptAll = $state(false);
  exclusions = $state("");
  loading = $state(false);
  saving = $state(false);
  unavailable = $state(false);
  persistencePending = $state(false);
  error = $state("");
  private request?: AbortController;
  private generation = 0;

  built = $derived(
    safeParse(interceptionSettingsSchema, {
      interceptAll: this.interceptAll,
      interceptExclude: parseDnsExclusions(this.exclusions),
    }),
  );
  dirty = $derived(
    Boolean(
      this.snapshot &&
      (this.persistencePending ||
        !this.built.success ||
        JSON.stringify(this.built.output) !== JSON.stringify(this.snapshot.settings)),
    ),
  );
  canSave = $derived(
    Boolean(this.snapshot && this.dirty && this.built.success && !this.loading && !this.saving),
  );

  private accept(snapshot: DnsProxySnapshot) {
    this.snapshot = snapshot;
    this.interceptAll = snapshot.settings.interceptAll;
    this.exclusions = snapshot.settings.interceptExclude.join("\n");
    this.unavailable = false;
    this.error = "";
  }

  async load(discardDraft = false): Promise<void> {
    if (this.loading || this.saving || (!discardDraft && (this.snapshot || this.dirty))) return;
    this.request?.abort();
    const controller = new AbortController();
    this.request = controller;
    const generation = ++this.generation;
    this.loading = true;
    this.error = "";
    try {
      const snapshot = readDnsProxySnapshot(
        await fetcher.get<unknown>("/system/dns/proxy", {
          silent: true,
          timeoutMs: 6000,
          signal: controller.signal,
        }),
      );
      if (generation !== this.generation) return;
      this.accept(snapshot);
      this.persistencePending = false;
    } catch (error) {
      if (generation !== this.generation || controller.signal.aborted) return;
      this.unavailable = error instanceof HttpError && error.status === 404;
      this.error =
        error instanceof Error ? error.message : "Failed to load DNS interception settings.";
    } finally {
      if (generation === this.generation) this.loading = false;
    }
  }

  async save(): Promise<boolean> {
    if (!this.canSave || !this.snapshot || !this.built.success) return false;
    const requested = this.built.output;
    this.request?.abort();
    ++this.generation;
    this.loading = false;
    this.saving = true;
    this.error = "";
    try {
      const snapshot = readDnsProxySnapshot(
        await fetcher.put<unknown>("/system/dns/proxy", {
          settings: requested,
          revision: this.snapshot.revision,
        }),
      );
      if (JSON.stringify(snapshot.settings) !== JSON.stringify(requested))
        throw new Error(
          "The server did not confirm the DNS settings request. Your draft is preserved.",
        );
      this.accept(snapshot);
      this.persistencePending = false;
      return true;
    } catch (error) {
      if (error instanceof HttpError) {
        const body = error.data;
        if (body && typeof body === "object") {
          const response = body as Record<string, unknown>;
          if (response.code === "PERSISTENCE_FAILED" && response.applied === true) {
            try {
              const snapshot = readDnsProxySnapshot(body);
              if (JSON.stringify(snapshot.settings) !== JSON.stringify(requested))
                throw new Error("DNS settings acknowledgement mismatch");
              this.accept(snapshot);
              this.persistencePending = true;
            } catch {
              this.error =
                "The server did not confirm the DNS settings request. Your draft is preserved.";
            }
          } else if (response.code === "REVISION_CONFLICT") {
            this.error = "DNS settings changed on the router. Reload saved settings before saving.";
          } else {
            this.error = typeof response.error === "string" ? response.error : error.message;
          }
        } else this.error = error.message;
      } else {
        this.error =
          error instanceof Error ? error.message : "Could not save DNS interception settings.";
      }
      return false;
    } finally {
      this.saving = false;
    }
  }
}

export const dnsProxy = new DnsProxyState();
