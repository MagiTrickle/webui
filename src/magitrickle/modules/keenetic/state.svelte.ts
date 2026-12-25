import { locales } from "../../../shared/data/locale.svelte";

import { fetcher } from "../../../shared/utils/fetcher";
import { HttpError } from "../../../shared/utils/http-error";
import ru from "./ru.json";

// Imported only in magitrickle-keenetic builds; runs at module load so the Settings tab label translates immediately.
Object.assign(locales.ru, ru);

export type PolicyMode = "include" | "exclude";
export type PolicySettings = { enabled: boolean; policy_id: string; mode: PolicyMode };
export type Policy = { id: string; name: string; available: boolean };

const defaults: PolicySettings = { enabled: false, policy_id: "", mode: "include" };

export const policy = $state({
  draft: { ...defaults },
  baseline: JSON.stringify(defaults),
  loaded: false,
  loading: false,
  failed: false,
  saving: false,
  persistencePending: false,
  policies: [] as Policy[],
  listing: false,
  listLoaded: false,
  listFailed: false,
});

export const rciToken = $state({
  configured: false,
  draft: "",
  clearPending: false,
  saving: false,
});

export function rciTokenDirty() {
  return rciToken.clearPending || rciToken.draft.trim().length > 0;
}

export function rciTokenValid() {
  if (rciToken.clearPending) return true;
  const trimmed = rciToken.draft.trim();
  if (!trimmed) return true;
  return trimmed.length <= 4096 && !/[^\x21-\x7e]/.test(trimmed);
}

export function policyDirty() {
  return policy.persistencePending || JSON.stringify(policy.draft) !== policy.baseline;
}

function decodeSettings(value: unknown): PolicySettings {
  const s = (value as { settings?: PolicySettings } | undefined)?.settings;
  if (
    !s ||
    typeof s.enabled !== "boolean" ||
    typeof s.policy_id !== "string" ||
    (s.mode !== "include" && s.mode !== "exclude")
  ) {
    throw new Error("Invalid policy settings response");
  }
  return { enabled: s.enabled, policy_id: s.policy_id, mode: s.mode };
}

function accept(settings: PolicySettings) {
  policy.draft = { ...settings };
  policy.baseline = JSON.stringify(settings);
  policy.loaded = true;
  policy.failed = false;
}

export async function loadPolicyPage() {
  if (policy.loading) return;
  policy.loading = true;
  policy.listing = true;
  const [settingsResult, listResult, tokenResult] = await Promise.allSettled([
    fetcher.get<unknown>("/keenetic/policy", { timeoutMs: 5000 }),
    fetcher.get<{ policies: Policy[] }>("/keenetic/policies", { silent: true, timeoutMs: 5000 }),
    fetcher.get<{ configured?: boolean }>("/keenetic/token", { silent: true, timeoutMs: 5000 }),
  ]);

  if (tokenResult.status === "fulfilled" && typeof tokenResult.value?.configured === "boolean") {
    rciToken.configured = tokenResult.value.configured;
  }

  if (settingsResult.status === "fulfilled") {
    try {
      accept(decodeSettings(settingsResult.value));
    } catch {
      policy.failed = !policy.loaded;
    }
  } else if (!policy.loaded) {
    policy.failed = true;
  }

  if (listResult.status === "fulfilled") {
    const list = listResult.value?.policies;
    if (
      Array.isArray(list) &&
      list.length <= 256 &&
      list.every(
        (p) =>
          typeof p.id === "string" &&
          p.id.length > 0 &&
          typeof p.name === "string" &&
          typeof p.available === "boolean",
      )
    ) {
      policy.policies = list;
      policy.listLoaded = true;
      policy.listFailed = false;
      if (policy.draft.enabled && !policy.draft.policy_id && list.length > 0) {
        policy.draft.policy_id = list[0].id;
      }
    } else {
      policy.listFailed = true;
    }
  } else {
    policy.listFailed = true;
  }

  policy.loading = false;
  policy.listing = false;
}

export async function savePolicySettings() {
  if (policy.saving) return;
  policy.saving = true;
  try {
    const res = await fetcher.put<unknown>("/keenetic/policy", {
      enabled: policy.draft.enabled,
      policy_id: policy.draft.policy_id,
      mode: policy.draft.mode,
    });
    accept(decodeSettings(res));
    policy.persistencePending = false;
  } catch (error) {
    if (error instanceof HttpError) {
      const body = error.data as { code?: string; applied?: boolean } | undefined;
      if (body?.code === "PERSISTENCE_FAILED" && body.applied === true) {
        try {
          accept(decodeSettings(error.data));
          policy.persistencePending = true;
        } catch {
          /* Keep draft if acknowledgement payload is malformed. */
        }
      }
    }
    throw error;
  } finally {
    policy.saving = false;
  }
}

export async function saveRciTokenChanges() {
  if (rciToken.saving || !rciTokenDirty()) return;
  rciToken.saving = true;
  try {
    if (rciToken.clearPending) {
      await fetcher.delete<{ configured?: boolean }>("/keenetic/token");
      rciToken.configured = false;
      rciToken.clearPending = false;
      rciToken.draft = "";
    } else {
      const token = rciToken.draft.trim();
      const res = await fetcher.put<{ configured?: boolean }>("/keenetic/token", { token });
      rciToken.configured = Boolean(res?.configured);
      rciToken.draft = "";
    }
  } finally {
    rciToken.saving = false;
  }
}
