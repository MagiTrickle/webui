export const targets = ["mt-c", "mt-c-keenetic", "magitrickle", "magitrickle-keenetic"] as const;
export type Target = (typeof targets)[number];

export function buildTarget(value = process.env.WEBUI_TARGET ?? "magitrickle") {
  const target = targets.find((name) => name === value);
  if (!target) throw new Error(`Invalid WEBUI_TARGET: ${value}`);
  const product = target.startsWith("magitrickle") ? "magitrickle" : "mt-c";
  const keenetic = target.endsWith("-keenetic");
  return { target, product, keenetic };
}
