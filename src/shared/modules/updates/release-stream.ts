// Frame only the outer array. JSON.parse still validates each complete object.
// Work in bytes so chunks can split UTF-8, quotes, escapes or nested objects.
const RELEASE_BYTES = 4 * 1024 * 1024;
export const RELEASE_COUNT = 100;

function invalid(): never {
  throw new Error("Invalid release metadata");
}

export async function readReleaseList(
  response: Response,
  accept: (value: unknown) => void,
  limit = RELEASE_COUNT,
) {
  const reader = response.body?.getReader();
  if (!reader) return invalid();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const buffer = new Uint8Array(RELEASE_BYTES);
  let state: "start" | "first" | "next" | "object" | "after" | "end" = "start";
  let count = 0;
  let total = 0;
  let length = 0;
  let depth = 0;
  let quoted = false;
  let escaped = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limit * RELEASE_BYTES + 1024) invalid();
      for (let i = 0; i < value.length; i++) {
        const ch = String.fromCharCode(value[i]);
        if (state !== "object") {
          if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") continue;
          if (state === "start" && ch === "[") state = "first";
          else if ((state === "first" || state === "after") && ch === "]") state = "end";
          else if (state === "after" && ch === ",") state = "next";
          else if ((state === "first" || state === "next") && ch === "{") {
            if (++count > limit) invalid();
            state = "object";
          } else invalid();
          if (state !== "object") continue;
        }

        if (length === RELEASE_BYTES) invalid();
        buffer[length++] = value[i];
        if (escaped) escaped = false;
        else if (quoted && ch === "\\") escaped = true;
        else if (ch === '"') quoted = !quoted;
        else if (!quoted && ch === "{") depth++;
        else if (!quoted && ch === "}" && --depth === 0) {
          let item: unknown;
          try {
            item = JSON.parse(decoder.decode(buffer.subarray(0, length)));
          } catch {
            invalid();
          }
          accept(item);
          length = 0;
          state = "after";
        }
      }
    }
    if (state !== "end") invalid();
    return count;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
