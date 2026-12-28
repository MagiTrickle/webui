import {
  releaseApi,
  releaseWeb,
  candidate as sharedCandidate,
  pickRelease as sharedPickRelease,
  ReleaseClient as SharedReleaseClient,
  type BuildInfo,
  type Release,
  type UpdateConfig,
  type UpdateStatus,
} from "../../../shared/modules/updates/releases";

export const MTC_UPDATE_CONFIG: UpdateConfig = {
  repo: "MagiTrickle/mt-c",
  packagePrefix: "mt-c",
  storagePrefix: "mt-c",
  publishedAtOnly: true,
  pagedReleases: true,
};

export const RELEASE_API = releaseApi(MTC_UPDATE_CONFIG.repo);
export const RELEASE_WEB = releaseWeb(MTC_UPDATE_CONFIG.repo);

export {
  compareVersions,
  isActive,
  parseBuildInfo,
  parseRelease,
  parseStatus,
  parseVersion,
  STAGES,
  type Asset,
  type BuildInfo,
  type Release,
  type ReleaseResult,
  type UpdateStatus,
} from "../../../shared/modules/updates/releases";

export function pickRelease(value: unknown, preview: boolean): Release | null {
  return sharedPickRelease(value, preview, MTC_UPDATE_CONFIG.publishedAtOnly);
}

export function candidate(release: Release | null, info: BuildInfo | null, status?: UpdateStatus) {
  return sharedCandidate(release, info, status, MTC_UPDATE_CONFIG);
}

export class ReleaseClient extends SharedReleaseClient {
  constructor(request?: ConstructorParameters<typeof SharedReleaseClient>[1]) {
    super(MTC_UPDATE_CONFIG, request);
  }
}
