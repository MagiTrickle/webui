/** Defensive wire validation, derived from the router byte budget and minimum
 * lossless record size. This is not a configurable/history eviction quota.
 * Actual retention comes from the server's retained_from sequence boundary. */
export const DNS_HISTORY_MEMORY_LIMIT = 1024 * 1024;
export const DNS_HISTORY_RECORD_BYTES = 10;
export const MAX_DNS_CAPACITY = Math.floor(DNS_HISTORY_MEMORY_LIMIT / DNS_HISTORY_RECORD_BYTES);

export type CaptureState = {
  enabled: boolean;
  memory_limit: number;
  memory_used: number;
  count: number;
  capacity: number;
  dropped?: number;
};
export function parseCaptureState(value: unknown): CaptureState {
  if (!value || typeof value !== "object") throw new Error("Invalid capture state");
  const state = value as CaptureState;
  if (
    typeof state.enabled !== "boolean" ||
    ![state.memory_limit, state.memory_used, state.count, state.capacity].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    (state.dropped !== undefined && (!Number.isSafeInteger(state.dropped) || state.dropped < 0)) ||
    state.capacity < 1 ||
    state.capacity > MAX_DNS_CAPACITY ||
    state.count > state.capacity ||
    state.memory_limit > DNS_HISTORY_MEMORY_LIMIT ||
    (state.memory_limit > 0 && state.memory_used > state.memory_limit)
  )
    throw new Error("Invalid capture state");
  return state;
}
