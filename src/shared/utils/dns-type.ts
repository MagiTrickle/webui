// The journal and the text log use different spellings of the same DNS types.
const records: Record<number, [string, string]> = {
  1: ["A", "var(--green-vibrant)"],
  2: ["NS", "color-mix(in oklab, var(--violet-light), var(--text))"],
  5: ["CNAME", "color-mix(in oklab, var(--blue-light-extra), var(--text))"],
  6: ["SOA", "var(--yellow)"],
  12: ["PTR", "color-mix(in oklab, var(--red) 65%, var(--text))"],
  15: ["MX", "var(--orange)"],
  16: ["TXT", "var(--green)"],
  28: ["AAAA", "var(--violet-light)"],
  33: ["SRV", "color-mix(in oklab, var(--green-vibrant), var(--blue-light-extra))"],
  41: ["OPT", "var(--grey)"],
  64: ["SVCB", "color-mix(in oklab, var(--blue), var(--text))"],
  65: ["HTTPS", "var(--yellow-bright)"],
  257: ["CAA", "color-mix(in oklab, var(--violet-light), var(--red))"],
};

const colors = new Map(Object.values(records));
colors.set("IPV4", records[1][1]);
colors.set("IPV6", records[28][1]);

export function dnsQueryType(qtype: number): string {
  return records[qtype]?.[0] ?? `TYPE${qtype}`;
}

export function dnsTypeColor(type: string | number): string | undefined {
  if (typeof type === "number") return records[type]?.[1];
  const name = type.toUpperCase();
  return name.startsWith("TYPE") ? records[Number(name.slice(4))]?.[1] : colors.get(name);
}
