export const targets = ["mt-c", "mt-c-keenetic", "magitrickle"] as const;
export type Target = (typeof targets)[number];

export function buildTarget(value = process.env.WEBUI_TARGET ?? "magitrickle") {
  const target = targets.find((name) => name === value);
  if (!target) throw new Error(`Invalid WEBUI_TARGET: ${value}`);
  const product = target === "magitrickle" ? "magitrickle" : "mt-c";
  const keenetic = target === "mt-c-keenetic";
  return { target, product, keenetic };
}
