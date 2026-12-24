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

const codes = new Map(Object.entries(records).map(([code, [name]]) => [name, Number(code)]));
codes.set("IPV4", 1);
codes.set("IPV6", 28);

export function dnsTypeCode(type: string | number): number | undefined {
  if (typeof type === "number") return type;
  const name = type.toUpperCase();
  return /^TYPE\d+$/.test(name) ? Number(name.slice(4)) : codes.get(name);
}

export function dnsQueryType(qtype: number | string): string {
  if (typeof qtype === "string") return qtype;
  return records[qtype]?.[0] ?? `TYPE${qtype}`;
}

export function dnsQueryLabel(qtype: number | string): string {
  if (qtype === 1) return "IPv4 (A)";
  if (qtype === 28) return "IPv6 (AAAA)";
  return dnsQueryType(qtype);
}

export function dnsTypeColor(type: string | number): string | undefined {
  const code = dnsTypeCode(type);
  return code === undefined ? undefined : records[code]?.[1];
}
