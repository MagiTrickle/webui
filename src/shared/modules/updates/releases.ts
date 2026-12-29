import { readReleaseList, RELEASE_COUNT } from "./release-stream";

/** GitHub is contacted by the browser, never by the routing daemon's timers. */
export type UpdateConfig = {
  repo: string;
  packagePrefix: string;
  storagePrefix: string;
  allowPrereleaseTags?: boolean;
  publishedAtOnly?: boolean;
  pagedReleases?: boolean;
  autoReload?: boolean;
  installTimeoutMs?: number;
  reconnectTimeoutMs?: number;
  reconnectNotice?: string;
};

export function releaseApi(repo: string) {
  return `https://api.github.com/repos/${repo}/releases`;
}

export function releaseWeb(repo: string) {
  return `https://github.com/${repo}/releases`;
}

export type BuildInfo = {
  installed_version: string;
  installed_revision: number;
  asset_suffix: string;
  can_install: boolean;
  reason: string;
};
export type Asset = {
  name: string;
  browser_download_url: string;
  state: string;
  size: number;
  digest: string | null;
  updated_at?: string;
};
export type Release = {
  id: number;
  tag_name: string;
  name: string;
  body: string;
  published_at: string;
  draft: boolean;
  prerelease: boolean;
  assets: Asset[];
};
export const STAGES = [
  "idle",
  "queued",
  "checking",
  "downloading",
  "verifying",
  "backing_up",
  "installing",
  "restarting",
  "succeeded",
  "failed",
  "interrupted",
] as const;
export type UpdateStatus = {
  stage: (typeof STAGES)[number];
  job_id?: string;
  external?: boolean;
  tag?: string;
  target_version?: string;
  target_revision?: number;
  error?: string;
  output?: string;
  exit_code?: number;
  backup_path?: string;
};

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function integer(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
function text(value: unknown, limit = 16384): value is string {
  return typeof value === "string" && value.length <= limit;
}
export function parseBuildInfo(value: unknown): BuildInfo {
  if (
    !record(value) ||
    !text(value.installed_version, 128) ||
    !integer(value.installed_revision) ||
    !text(value.asset_suffix, 192) ||
    typeof value.can_install !== "boolean" ||
    !text(value.reason, 256)
  ) {
    throw new Error("Invalid update response");
  }
  return {
    installed_version: value.installed_version,
    installed_revision: value.installed_revision,
    asset_suffix: value.asset_suffix,
    can_install: value.can_install,
    reason: value.reason,
  };
}
export function parseStatus(value: unknown): UpdateStatus {
  if (!record(value) || !STAGES.some((stage) => stage === value.stage)) {
    throw new Error("Invalid update response");
  }
  const stage = STAGES.find((item) => item === value.stage)!;
  const external = stage === "installing" && value.external === true && value.job_id === undefined;
  // A routing startup failure can precede any WebUI update. The server has
  // no job identity to report in that case, but its recovery error is actionable.
  const recovery =
    stage === "failed" &&
    value.job_id === undefined &&
    value.error === "Service is running in recovery mode";
  if (
    stage !== "idle" &&
    !external &&
    !recovery &&
    (!text(value.job_id, 32) || !/^[a-f0-9]{32}$/.test(value.job_id))
  ) {
    throw new Error("Invalid update response");
  }
  return {
    stage,
    external,
    job_id: text(value.job_id, 32) ? value.job_id : undefined,
    tag: text(value.tag, 80) ? value.tag : undefined,
    target_version: text(value.target_version, 128) ? value.target_version : undefined,
    target_revision: integer(value.target_revision) ? value.target_revision : undefined,
    error: text(value.error, 512) ? value.error : undefined,
    output:
      text(value.output, 8192) && new TextEncoder().encode(value.output).length <= 8192
        ? value.output
        : undefined,
    exit_code:
      typeof value.exit_code === "number" &&
      Number.isSafeInteger(value.exit_code) &&
      value.exit_code >= 0 &&
      value.exit_code <= 255
        ? value.exit_code
        : undefined,
    backup_path: text(value.backup_path, 512) ? value.backup_path : undefined,
  };
}
export function isActive(status: UpdateStatus): boolean {
  return !["idle", "succeeded", "failed", "interrupted"].includes(status.stage);
}

const STRICT_VERSION_RE =
  /^(v?\d{1,9}\.\d{1,9}(?:\.\d{1,9}){0,2})(?:(-rev)(\d{1,9})|(~git\d{14}\.[a-fA-F0-9]{7,40}|_pre\d{14}))?$/;
const FLEX_VERSION_RE =
  /^(v?\d{1,9}\.\d{1,9}(?:\.\d{1,9}){0,2})(?:(-rev)(\d{1,9})|([~.]git\d{14}\.[a-fA-F0-9]{7,40}|_pre\d{14}|[-_](?:dev|alpha|beta|rc|pre)[a-zA-Z0-9._-]{0,32}))?$/;

export function parseVersion(input: string, revision = 1, allowPrereleaseTags = false) {
  const match = (allowPrereleaseTags ? FLEX_VERSION_RE : STRICT_VERSION_RE).exec(input);
  if (!match || !integer(revision)) return null;
  const parts = match[1].replace(/^v/, "").split(".").map(Number);
  while (parts.length < 4) parts.push(0);
  const rev = match[3] ? Number(match[3]) : revision;
  if (!integer(rev)) return null;
  // GitHub replaces '~' with '.' in uploaded asset filenames; normalize back to '~git'
  // so asset versions match the installed ~git version string.
  const preTag = match[4]?.startsWith(".git") ? `~${match[4].slice(1)}` : (match[4] ?? "");
  const base = match[2] ? match[1] : match[4]?.startsWith(".git") ? `${match[1]}${preTag}` : input;
  const apkBase = base.replace(/[~.]git(\d{14})\.[a-fA-F0-9]{7,40}$/, "_pre$1");
  return {
    parts,
    revision: rev,
    development: !!match[4],
    preTag,
    base,
    apkBase,
  };
}
function preCompareKey(preTag: string): string {
  return preTag.replace(/[~.]git(\d{14})\.[a-fA-F0-9]{7,40}$/, "_pre$1");
}

function compareNatural(a: string, b: string): number {
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i >= a.length) return -1;
    if (j >= b.length) return 1;
    const da = a.charCodeAt(i) >= 48 && a.charCodeAt(i) <= 57;
    const db = b.charCodeAt(j) >= 48 && b.charCodeAt(j) <= 57;
    if (da && db) {
      const ai = i;
      const aj = j;
      while (i < a.length && a.charCodeAt(i) >= 48 && a.charCodeAt(i) <= 57) i++;
      while (j < b.length && b.charCodeAt(j) >= 48 && b.charCodeAt(j) <= 57) j++;
      const na = a.slice(ai, i).replace(/^0+/, "");
      const nb = b.slice(aj, j).replace(/^0+/, "");
      if (na.length !== nb.length) return Math.sign(na.length - nb.length);
      if (na !== nb) return na > nb ? 1 : -1;
      continue;
    }
    if (a[i] !== b[j]) return a[i] > b[j] ? 1 : -1;
    i++;
    j++;
  }
  return 0;
}

export function compareVersions(
  a: string,
  b: string,
  aRevision = 1,
  bRevision = 1,
  allowPrereleaseTags = false,
): number | null {
  const left = parseVersion(a, aRevision, allowPrereleaseTags);
  const right = parseVersion(b, bRevision, allowPrereleaseTags);
  if (!left || !right) return null;
  for (let i = 0; i < 4; i++) {
    if (left.parts[i] !== right.parts[i]) return Math.sign(left.parts[i] - right.parts[i]);
  }
  if (left.development !== right.development) return left.development ? -1 : 1;
  if (allowPrereleaseTags && left.development) {
    const preCmp = compareNatural(preCompareKey(left.preTag), preCompareKey(right.preTag));
    if (preCmp !== 0) return preCmp;
  }
  return Math.sign(left.revision - right.revision);
}

const ISO_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

function isIsoTime(value: unknown): value is string {
  return text(value, 20) && ISO_TIME_RE.test(value) && Number.isFinite(Date.parse(value));
}

export function parseRelease(value: unknown): Release {
  if (
    !record(value) ||
    !integer(value.id) ||
    !text(value.tag_name, 80) ||
    typeof value.draft !== "boolean" ||
    typeof value.prerelease !== "boolean" ||
    !isIsoTime(value.published_at) ||
    !Array.isArray(value.assets)
  ) {
    throw new Error("Invalid release metadata");
  }
  const assets: Asset[] = [];
  for (const item of value.assets) {
    if (
      !record(item) ||
      !text(item.name, 256) ||
      !text(item.browser_download_url, 1024) ||
      !text(item.state, 32) ||
      !integer(item.size)
    )
      continue;
    assets.push({
      name: item.name,
      browser_download_url: item.browser_download_url,
      state: item.state,
      size: item.size,
      digest: text(item.digest, 128) ? item.digest : null,
      updated_at: isIsoTime(item.updated_at) ? item.updated_at : undefined,
    });
  }
  return {
    id: value.id,
    tag_name: value.tag_name,
    name: text(value.name, 256) ? value.name : value.tag_name,
    body: text(value.body, 65536) ? value.body : "",
    published_at: value.published_at,
    draft: value.draft,
    prerelease: value.prerelease,
    assets,
  };
}
type Selection = { stable: Release | null; preview: Release | null };

function consider(selection: Selection, value: unknown, publishedAtOnly: boolean) {
  if (!record(value) || value.draft !== false || !value.published_at) return;
  const item = parseRelease(value);
  if (
    !item.prerelease &&
    (!selection.stable || item.published_at > selection.stable.published_at)
  ) {
    selection.stable = item;
  }
  if (
    !selection.preview ||
    releaseTimestamp(item, publishedAtOnly) > releaseTimestamp(selection.preview, publishedAtOnly)
  ) {
    selection.preview = item;
  }
  return item.prerelease;
}

export function pickRelease(
  value: unknown,
  preview: boolean,
  publishedAtOnly = false,
): Release | null {
  if (!Array.isArray(value)) throw new Error("Invalid release metadata");
  const selection: Selection = { stable: null, preview: null };
  for (const item of value) consider(selection, item, publishedAtOnly);
  return preview ? selection.preview : selection.stable;
}

// Rolling prereleases can replace assets without changing published_at.
// Clients whose installer selects by publication time must use that same clock.
function releaseTimestamp(release: Release, publishedAtOnly: boolean): string {
  let ts = release.published_at;
  if (!publishedAtOnly && release.prerelease) {
    for (const asset of release.assets) {
      if (asset.state === "uploaded" && asset.updated_at && asset.updated_at > ts) {
        ts = asset.updated_at;
      }
    }
  }
  return ts;
}
function parseAssetVersion(name: string, prefix: string, suffix: string, allowPre: boolean) {
  const head = `${prefix}_`;
  const tail = `_${suffix}`;
  if (!name.startsWith(head) || !name.endsWith(tail)) return null;
  const mid = name.slice(head.length, name.length - tail.length);
  const dash = mid.lastIndexOf("-");
  if (dash <= 0 || dash === mid.length - 1) return null;
  const verPart = mid.slice(0, dash);
  let revPart = mid.slice(dash + 1);
  if (suffix.endsWith(".apk") && revPart.startsWith("r")) revPart = revPart.slice(1);
  if (!/^\d{1,9}$/.test(revPart)) return null;
  const rev = Number(revPart);
  if (!integer(rev)) return null;
  return parseVersion(verPart, rev, allowPre);
}

export type CandidateResult =
  | { newer: boolean; asset: null; reason: string }
  | { newer: boolean; asset: Asset; version: string; revision: number; reason: string };

export function candidate(
  release: Release | null,
  info: BuildInfo | null,
  status: UpdateStatus | undefined,
  config: UpdateConfig,
): CandidateResult {
  if (!info || !release) return { newer: false, asset: null, reason: "" };
  const allowPre = Boolean(config.allowPrereleaseTags);
  let target = parseVersion(release.tag_name, 1, allowPre);
  let prematched: Asset | null = null;
  if (!target && allowPre && release.prerelease) {
    if (!info.asset_suffix) {
      return { newer: false, asset: null, reason: "Unsupported build target" };
    }
    const found: { asset: Asset; version: NonNullable<ReturnType<typeof parseVersion>> }[] = [];
    for (const item of release.assets) {
      const parsed = parseAssetVersion(item.name, config.packagePrefix, info.asset_suffix, true);
      if (parsed) found.push({ asset: item, version: parsed });
    }
    if (found.length !== 1) {
      return {
        newer: false,
        asset: null,
        reason: found.length ? "Ambiguous package assets" : "No compatible package",
      };
    }
    prematched = found[0].asset;
    target = found[0].version;
  }
  const comparison = target
    ? compareVersions(
        target.base,
        info.installed_version,
        target.revision,
        info.installed_revision,
        allowPre,
      )
    : null;
  if (!target || (!allowPre && target.development) || comparison === null) {
    return {
      newer: false,
      asset: null,
      reason: "Unknown installed or release version",
    };
  }
  // A package can replace the binary before its configuration fails. Only
  // the server's failed attempt permits retrying that exact installed version.
  const retry =
    comparison === 0 &&
    status?.stage === "failed" &&
    status.tag === release.tag_name &&
    status.target_version !== undefined &&
    status.target_revision === target.revision &&
    status.target_revision === info.installed_revision &&
    compareVersions(
      status.target_version,
      target.base,
      status.target_revision,
      target.revision,
      allowPre,
    ) === 0 &&
    compareVersions(
      status.target_version,
      info.installed_version,
      status.target_revision,
      info.installed_revision,
      allowPre,
    ) === 0;
  const newer = comparison > 0;
  if (!newer && !retry) return { newer: false, asset: null, reason: "" };
  if (!info.asset_suffix) return { newer, asset: null, reason: "Unsupported build target" };
  let asset = prematched;
  if (!asset) {
    const names = [
      `${config.packagePrefix}_${target.base}-${target.revision}_${info.asset_suffix}`,
    ];
    if (info.asset_suffix.endsWith(".apk")) {
      names.push(
        `${config.packagePrefix}_${target.apkBase}-r${target.revision}_${info.asset_suffix}`,
      );
      if (target.apkBase !== target.base) {
        names.push(
          `${config.packagePrefix}_${target.base}-r${target.revision}_${info.asset_suffix}`,
        );
      }
    }
    const matches = release.assets.filter((item) => names.includes(item.name));
    if (matches.length !== 1)
      return {
        newer,
        asset: null,
        reason: matches.length ? "Ambiguous package assets" : "No compatible package",
      };
    asset = matches[0];
  }
  const web = releaseWeb(config.repo);
  if (
    asset.state !== "uploaded" ||
    asset.size > 64 * 1024 * 1024 ||
    !/^sha256:[a-f0-9]{64}$/.test(asset.digest ?? "") ||
    asset.browser_download_url !== `${web}/download/${release.tag_name}/${asset.name}`
  ) {
    return { newer, asset: null, reason: "Package verification metadata missing" };
  }
  return {
    newer,
    asset,
    version: target.base,
    revision: target.revision,
    reason: info.can_install ? "" : info.reason,
  };
}

export type ReleaseResult = { release: Release | null; checkedAt: number };
type ReleaseList = Selection & {
  checkedAt: number;
  offset: number;
  foundPrerelease: boolean;
  complete: boolean;
};
type ReleaseRequest = (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch>;

/** Pages and channel selections live only for the current tab. Both channels
 * share the first page and any continuation already in progress. */
export class ReleaseClient {
  private inFlight: Promise<void> | null = null;
  private snapshot: ReleaseList | null = null;
  private blockedUntil = 0;
  private apiUrl: string;
  constructor(
    private config: Pick<UpdateConfig, "repo" | "publishedAtOnly" | "pagedReleases">,
    private request: ReleaseRequest = (...args) => fetch(...args),
  ) {
    this.apiUrl = releaseApi(config.repo);
  }

  cached(preview: boolean): ReleaseResult | null {
    const list = this.snapshot;
    if (!list || (!list.complete && !(preview ? list.foundPrerelease : list.stable))) return null;
    return { release: preview ? list.preview : list.stable, checkedAt: list.checkedAt };
  }

  async latest(preview: boolean, force = false, signal?: AbortSignal): Promise<ReleaseResult> {
    if (force && !this.inFlight) this.snapshot = null;
    const deadline = Date.now() + 60000;
    for (;;) {
      const ready = this.cached(preview);
      if (ready) return ready;
      if (!this.inFlight) {
        if (Date.now() < this.blockedUntil) throw new Error("GitHub rate limit; try again later");
        this.inFlight = this.loadPage(deadline, signal)
          .then((list) => {
            this.snapshot = list;
          })
          .finally(() => {
            this.inFlight = null;
          });
      }
      await this.inFlight;
    }
  }

  private async loadPage(deadline: number, signal?: AbortSignal): Promise<ReleaseList> {
    const previous = this.snapshot;
    const offset = previous?.offset ?? 0;
    // Double from two, preserving (page - 1) * limit === offset.
    // Eight requests at most even if the selected channel has no releases.
    const limit = this.config.pagedReleases
      ? Math.min(offset || 2, 32, RELEASE_COUNT - offset)
      : RELEASE_COUNT;
    const page = offset ? "&page=" + (1 + offset / limit) : "";
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error("Cannot check GitHub releases");
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) controller.abort();
    const timeout = setTimeout(abort, remaining);
    try {
      const response = await this.request(`${this.apiUrl}?per_page=${limit}${page}`, {
        credentials: "omit",
        headers: { Accept: "application/vnd.github+json" },
        signal: controller.signal,
        cache: "no-store",
      });
      if (response.status === 403 || response.status === 429) {
        const reset = Number(response.headers.get("X-RateLimit-Reset")) * 1000;
        const retry = Number(response.headers.get("Retry-After")) * 1000;
        this.blockedUntil = Math.max(
          Date.now() + 60000,
          Number.isFinite(reset) ? reset : 0,
          Date.now() + (Number.isFinite(retry) ? retry : 0),
        );
        throw new Error("GitHub rate limit; try again later");
      }
      if (!response.ok) throw new Error("Cannot check GitHub releases");
      // Do not expose a candidate until this entire page has been validated.
      // A stable result can still win on dev if it is newer than the beta.
      const selection: Selection = { stable: null, preview: previous?.preview ?? null };
      let foundPrerelease = previous?.foundPrerelease ?? false;
      const count = await readReleaseList(
        response,
        (item) => {
          if (consider(selection, item, !!this.config.publishedAtOnly)) foundPrerelease = true;
        },
        limit,
      );
      if (controller.signal.aborted) throw new Error("Cannot check GitHub releases");
      return {
        stable: previous?.stable ?? selection.stable,
        preview: previous?.foundPrerelease ? previous.preview : selection.preview,
        foundPrerelease,
        checkedAt: Date.now(),
        offset: offset + count,
        complete: count < limit || offset + count === RELEASE_COUNT,
      };
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
    }
  }
}
