import { fetcher } from "../../utils/fetcher";
import { HttpError } from "../../utils/http-error";
import {
  type BuildInfo,
  candidate,
  compareVersions,
  isActive,
  parseBuildInfo,
  parseStatus,
  parseVersion,
  type Release,
  ReleaseClient,
  type UpdateConfig,
  type UpdateStatus,
} from "./releases";

type PendingInstall = { tag: string; version: string; revision: number };
const UNCONFIRMED = "Update could not be confirmed; check the package manager from CLI";
const CHECK_FAILED = "Update check failed";
const RECONNECT_NOTICE_DELAY_MS = 20_000;

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function createUpdatesStore(config: UpdateConfig) {
  const PENDING_KEY = `${config.storagePrefix}.update-pending.v1`;
  const PREVIEW_KEY = `${config.storagePrefix}.update-preview`;
  const allowPre = Boolean(config.allowPrereleaseTags);

  const updates = $state({
    info: null as BuildInfo | null,
    release: null as Release | null,
    status: { stage: "idle" } as UpdateStatus,
    preview: false,
    checking: false,
    submitting: false,
    reconnecting: false,
    reconnectNotice: "",
    checkedAt: 0,
    error: "",
    dialogOpen: false,
    installedThisSession: false,
  });

  let pending: PendingInstall | null = null;
  let owner: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let mounts = 0;
  let client: ReleaseClient | null = null;
  let reconnectAttempts = 0;
  let reconnectSince = 0;
  let polling: AbortSignal | null = null;
  let operationEpoch = 0;
  let infoRequest: { signal: AbortSignal; promise: Promise<void> } | null = null;

  function rememberPending(value: PendingInstall | null) {
    pending = value;
    try {
      if (value) window.sessionStorage.setItem(PENDING_KEY, JSON.stringify(value));
      else window.sessionStorage.removeItem(PENDING_KEY);
    } catch {
      /* Optional per-tab intent, never an installation log. */
    }
  }

  function restorePending() {
    pending = null;
    try {
      const value = JSON.parse(window.sessionStorage.getItem(PENDING_KEY) ?? "null");
      if (
        value &&
        typeof value.tag === "string" &&
        value.tag.length > 0 &&
        value.tag.length <= 80 &&
        typeof value.version === "string" &&
        Number.isSafeInteger(value.revision) &&
        value.revision > 0 &&
        parseVersion(value.version, value.revision, allowPre)
      )
        pending = { tag: value.tag, version: value.version, revision: value.revision };
    } catch {
      /* A blocked or stale session must not break the header. */
    }
  }

  async function refreshBuildInfo(signal: AbortSignal) {
    if (infoRequest?.signal === signal) return infoRequest.promise;
    const promise = (async () => {
      const info = parseBuildInfo(
        await fetcher.get<unknown>("/system/update", { silent: true, signal, timeoutMs: 7000 }),
      );
      if (!signal.aborted) updates.info = info;
    })();
    infoRequest = { signal, promise };
    try {
      await promise;
    } finally {
      if (infoRequest?.promise === promise) infoRequest = null;
    }
  }

  async function checkUpdates(force = false) {
    if (
      !owner ||
      updates.checking ||
      updates.submitting ||
      updates.reconnecting ||
      isActive(updates.status)
    )
      return;
    if (!force && updates.info) {
      const cached = client?.cached(updates.preview);
      if (cached) {
        updates.release = cached.release;
        updates.checkedAt = cached.checkedAt;
        updates.error = cached.release ? "" : "No releases found for this channel";
        return;
      }
    }
    const signal = owner.signal;
    updates.checking = true;
    updates.error = "";
    updates.release = null;
    updates.checkedAt = 0;
    try {
      if (force && !(await pollStatus())) return;
      if (signal.aborted || updates.reconnecting || isActive(updates.status)) return;
      if (force || !updates.info) await refreshBuildInfo(signal);
      if (signal.aborted) return;
      const result = await client!.latest(updates.preview, force, signal);
      if (signal.aborted) return;
      updates.release = result.release;
      updates.checkedAt = result.checkedAt;
      if (!result.release) updates.error = "No releases found for this channel";
    } catch {
      if (!signal.aborted) updates.error = CHECK_FAILED;
    } finally {
      if (!signal.aborted) updates.checking = false;
    }
  }

  function setUpdateChannel(preview: boolean) {
    if (updates.submitting || updates.checking || updates.reconnecting || isActive(updates.status))
      return;
    updates.preview = preview;
    const selected = client?.cached(preview);
    updates.release = selected?.release ?? null;
    updates.checkedAt = selected?.checkedAt ?? 0;
    if (selected) updates.error = selected.release ? "" : "No releases found for this channel";
    else if (config.pagedReleases) void checkUpdates();
    try {
      storage()?.setItem(PREVIEW_KEY, String(preview));
    } catch {
      /* Optional. */
    }
  }

  function stopWaiting() {
    rememberPending(null);
    reconnectAttempts = 0;
    reconnectSince = 0;
    updates.reconnecting = false;
    updates.reconnectNotice = "";
    updates.status = { stage: "idle" };
    updates.error = UNCONFIRMED;
  }

  async function pollStatus() {
    if (!owner || owner.signal.aborted || polling === owner.signal || updates.submitting)
      return false;
    const signal = owner.signal;
    const epoch = operationEpoch;
    polling = signal;
    try {
      const status = parseStatus(
        await fetcher.get<unknown>("/system/update/status", {
          silent: true,
          signal,
          timeoutMs: 7000,
        }),
      );
      if (signal.aborted || epoch !== operationEpoch) return false;
      const wasActive = isActive(updates.status);
      updates.status = status;
      updates.reconnecting = false;
      updates.reconnectNotice = "";
      if (isActive(status)) {
        if (!pending && status.tag && status.target_version && status.target_revision) {
          rememberPending({
            tag: status.tag,
            version: status.target_version,
            revision: status.target_revision,
          });
        }
        reconnectAttempts = 0;
        reconnectSince = 0;
        updates.error = "";
      } else if (status.stage === "failed" || status.stage === "interrupted") {
        const finished = wasActive || pending !== null;
        rememberPending(null);
        updates.installedThisSession = false;
        reconnectSince = 0;
        if (finished) {
          updates.info = null;
          await refreshBuildInfo(signal);
          if (!signal.aborted) void checkUpdates();
        }
      } else if (pending) {
        updates.reconnecting = true;
        const expected = pending;
        await refreshBuildInfo(signal);
        if (signal.aborted) return false;
        if (
          updates.info &&
          compareVersions(
            updates.info.installed_version,
            expected.version,
            updates.info.installed_revision,
            expected.revision,
            allowPre,
          ) === 0
        ) {
          rememberPending(null);
          updates.installedThisSession = true;
          updates.reconnecting = false;
          updates.error = "";
          reconnectAttempts = 0;
          reconnectSince = 0;
          if (config.autoReload) {
            // Prime HTTP cache with fresh index.html (new hashed asset filenames) before reloading.
            void fetch(window.location.href, { cache: "reload" })
              .catch(() => {})
              .finally(() => {
                if (!signal.aborted) window.location.reload();
              });
          }
        } else {
          stopWaiting();
        }
      } else if (wasActive) {
        updates.info = null;
        await refreshBuildInfo(signal);
        if (!signal.aborted) void checkUpdates();
      }
      return !signal.aborted;
    } catch {
      if (!signal.aborted) {
        if (pending || isActive(updates.status) || updates.submitting || updates.reconnecting) {
          updates.reconnecting = true;
          reconnectAttempts++;
          if (!reconnectSince) reconnectSince = Date.now();
          const elapsed = Date.now() - reconnectSince;
          if (pending && elapsed >= RECONNECT_NOTICE_DELAY_MS) {
            if (config.reconnectNotice) {
              updates.reconnectNotice = config.reconnectNotice;
              updates.error = "";
            } else {
              updates.error = "Installed version could not be confirmed";
            }
          }
          const expired =
            config.reconnectTimeoutMs === undefined
              ? reconnectAttempts >= 30
              : elapsed >= config.reconnectTimeoutMs;
          if (expired) stopWaiting();
        } else {
          updates.error = CHECK_FAILED;
        }
      }
      return false;
    } finally {
      if (polling === signal) polling = null;
      if (
        !signal.aborted &&
        (pending || isActive(updates.status) || updates.reconnecting || updates.submitting)
      ) {
        if (timer) clearTimeout(timer);
        timer = setTimeout(
          () => void pollStatus(),
          Math.min(10000, 2000 + reconnectAttempts * 1000),
        );
      }
    }
  }

  async function installUpdate() {
    const selected = candidate(updates.release, updates.info, updates.status, config);
    if (
      !owner ||
      !updates.release ||
      !selected.asset ||
      selected.reason ||
      updates.submitting ||
      updates.checking ||
      updates.reconnecting ||
      pending ||
      isActive(updates.status)
    )
      return;
    const signal = owner.signal;
    const release = updates.release;
    operationEpoch++;
    reconnectSince = 0;
    updates.submitting = true;
    updates.installedThisSession = false;
    updates.error = "";
    rememberPending({
      tag: release.tag_name,
      version: selected.version,
      revision: selected.revision,
    });
    try {
      const result = parseStatus(
        await fetcher<unknown>("/system/update/install", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tag: release.tag_name,
            release_id: release.id,
            preview: updates.preview,
          }),
          silent: true,
          signal,
          timeoutMs: config.installTimeoutMs ?? 10_000,
        }),
      );
      if (!signal.aborted) updates.status = result;
    } catch (error) {
      if (!signal.aborted) {
        if (error instanceof HttpError && error.status < 500) rememberPending(null);
        updates.error = "Could not confirm update start; checking router status";
        updates.reconnecting = true;
      }
    } finally {
      if (!signal.aborted) {
        updates.submitting = false;
        if (timer) clearTimeout(timer);
        void pollStatus();
      }
    }
  }

  function mountUpdates() {
    if (++mounts === 1) {
      owner = new AbortController();
      operationEpoch++;
      const signal = owner.signal;
      client = new ReleaseClient(config);
      updates.info = null;
      updates.status = { stage: "idle" };
      updates.error = "";
      updates.checking = false;
      updates.submitting = false;
      updates.reconnecting = false;
      updates.reconnectNotice = "";
      updates.installedThisSession = false;
      reconnectAttempts = 0;
      reconnectSince = 0;
      restorePending();
      updates.reconnecting = pending !== null;
      try {
        updates.preview = storage()?.getItem(PREVIEW_KEY) === "true";
      } catch {
        /* Default stable. */
      }
      updates.release = null;
      updates.checkedAt = 0;
      void (async () => {
        await pollStatus();
        if (signal.aborted) return;
        try {
          if (!updates.info) await refreshBuildInfo(signal);
        } catch {
          if (!signal.aborted && !pending) updates.error = CHECK_FAILED;
          return;
        }
        if (!signal.aborted && !pending && !updates.error) void checkUpdates();
      })();
    }
    return () => {
      if (--mounts === 0) {
        owner?.abort();
        owner = null;
        if (timer) clearTimeout(timer);
        updates.dialogOpen = false;
      }
    };
  }

  return {
    config,
    updates,
    checkUpdates,
    setUpdateChannel,
    installUpdate,
    mountUpdates,
  };
}

export type UpdatesStore = ReturnType<typeof createUpdatesStore>;
