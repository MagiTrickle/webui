import { requireAuthentication, token } from "../data/auth.svelte";
import { t } from "../data/locale.svelte";

import { toast } from "./events";
import { HttpError } from "./http-error";

const viteEnv = (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env;
export const API_BASE = viteEnv?.DEV ? "http://localhost:6969/api/v1" : "/api/v1";

export type FetchOptions = RequestInit & {
  silent?: boolean;
  timeoutMs?: number;
  /** Applying access settings may require reauthentication after the reply. */
  authFailure?: "reset" | "preserve";
};

export async function fetcher<T>(url: string, settings: FetchOptions = {}): Promise<T> {
  const { silent = false, timeoutMs, authFailure = "reset", ...options } = settings;
  const requestToken = token.current;
  if (requestToken) {
    const headers = new Headers(options.headers);
    headers.set("Authorization", "Bearer " + requestToken);
    options.headers = headers;
  }

  const parentSignal = options.signal;
  const controller = timeoutMs ? new AbortController() : null;
  const abort = () => controller?.abort();
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (controller) {
    options.signal = controller.signal;
    parentSignal?.addEventListener("abort", abort, { once: true });
    if (parentSignal?.aborted) controller.abort();
    timer = setTimeout(abort, timeoutMs);
  }

  try {
    const res = await fetch(`${API_BASE}${url}`, options);

    if (res.status === 401 || res.status === 403) {
      // A reply to an old request must not invalidate a renewed login.
      if (token.current !== requestToken) throw new Error("Unauthorized");
      if (authFailure === "preserve") throw new HttpError(res.status, await res.text());
      requireAuthentication();
      throw new Error("Unauthorized");
    }

    if (!res.ok || res.status < 200 || res.status > 299) {
      if (res.body) {
        throw new HttpError(res.status, await res.text());
      } else {
        throw new HttpError(res.status, res.statusText);
      }
    }
    return (await res.json()) as T;
  } catch (e) {
    if (!silent) console.error("Fetch error:", e);

    if (!silent && (e as Error).message !== "Unauthorized") {
      let errorMessage = t("Request failed");
      try {
        const resBody = JSON.parse((e as Error).message);
        if (resBody?.error) {
          errorMessage = `${errorMessage}: ${resBody.error}`;
        }
      } catch {}
      toast.error(errorMessage);
    }
    throw e;
  } finally {
    if (timer) clearTimeout(timer);
    if (controller) parentSignal?.removeEventListener("abort", abort);
  }
}

fetcher.get = <T>(url: string, options: FetchOptions = {}) =>
  fetcher<T>(url, {
    ...options,
    method: "GET",
  });

function jsonRequest<T>(method: string, url: string, body: unknown, options: FetchOptions = {}) {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetcher<T>(url, { ...options, method, headers, body: JSON.stringify(body) });
}

fetcher.post = <T>(url: string, body: unknown, options?: FetchOptions) =>
  jsonRequest<T>("POST", url, body, options);

fetcher.put = <T>(url: string, body: unknown, options?: FetchOptions) =>
  jsonRequest<T>("PUT", url, body, options);

fetcher.patch = <T>(url: string, body: unknown, options?: FetchOptions) =>
  jsonRequest<T>("PATCH", url, body, options);

fetcher.delete = <T>(url: string) =>
  fetcher<T>(url, {
    method: "DELETE",
  });

export { HttpError };
