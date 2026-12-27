export const target = process.env.WEBUI_TARGET ?? "magitrickle";
if (!/^(mt-c|magitrickle)(-keenetic)?$/.test(target)) {
  throw new Error(`Invalid WEBUI_TARGET: ${target}`);
}

export const product = target.startsWith("mt-c") ? "mt-c" : "magitrickle";
export const keenetic = target.endsWith("-keenetic");
