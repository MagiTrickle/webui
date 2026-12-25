import { array, check, maxLength, pipe, string, transform } from "valibot";

export const MAX_DNS_EXCLUSIONS = 128;

/** Numeric source addresses only: iptables must never resolve an exclusion. */
export function isDnsSource(value: string): boolean {
  if (!value || value.length > 49 || value !== value.trim() || /[\s%\[\]]/.test(value))
    return false;
  const parts = value.split("/");
  if (parts.length > 2) return false;
  const address = parts[0];
  const ipv6 = address.includes(":");
  if (parts.length === 2) {
    if (!/^(0|[1-9]\d*)$/.test(parts[1])) return false;
    const prefix = Number(parts[1]);
    if (prefix < 0 || prefix > (ipv6 ? 128 : 32)) return false;
  }
  if (ipv6) {
    if (!/^[a-f\d:.]+$/i.test(address)) return false;
    try {
      return new URL(`http://[${address}]/`).hostname.startsWith("[");
    } catch {
      return false;
    }
  }
  const octets = address.split(".");
  return (
    octets.length === 4 &&
    octets.every((part) => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)
  );
}

/** Compare and submit the same numeric networks the backend applies. In
 * particular, a canonical save response must not look like a different request. */
export function canonicalDnsSource(value: string): string {
  if (!isDnsSource(value)) throw new Error("Invalid DNS source exclusion");
  const [source, suffix] = value.split("/");
  const ipv6 = source.includes(":");
  const bits = ipv6 ? 128 : 32;
  const prefix = suffix === undefined ? bits : Number(suffix);
  let address: string;
  if (ipv6) {
    const compressed = new URL(`http://[${source}]/`).hostname.slice(1, -1);
    const [left, right] = compressed.split("::");
    const words = left ? left.split(":").map((word) => parseInt(word, 16)) : [];
    if (right !== undefined) {
      const tail = right ? right.split(":").map((word) => parseInt(word, 16)) : [];
      words.push(...Array(8 - words.length - tail.length).fill(0), ...tail);
    }
    const network = words.map((word, index) => {
      const remaining = prefix - index * 16;
      return remaining >= 16 ? word : remaining <= 0 ? 0 : word & (0xffff << (16 - remaining));
    });
    address = new URL(
      `http://[${network.map((word) => word.toString(16)).join(":")}]/`,
    ).hostname.slice(1, -1);
  } else {
    address = source
      .split(".")
      .map((word, index) => {
        const remaining = prefix - index * 8;
        return remaining >= 8
          ? Number(word)
          : remaining <= 0
            ? 0
            : Number(word) & (0xff << (8 - remaining));
      })
      .join(".");
  }
  return prefix === bits ? address : `${address}/${prefix}`;
}

export function normalizeDnsExclusions(values: readonly string[]): string[] {
  return [...new Set(values.map(canonicalDnsSource))].sort();
}

export const dnsExclusionsSchema = pipe(
  array(pipe(string(), check(isDnsSource, "Enter IPv4 or IPv6 addresses or CIDR networks."))),
  maxLength(MAX_DNS_EXCLUSIONS, "Use no more than 128 DNS source exclusions."),
  transform((values: string[]) => normalizeDnsExclusions(values)),
);

export function parseDnsExclusions(value: string): string[] {
  return value.split(/[\s,]+/).filter(Boolean);
}

export function proxyWildcardAddress(address: string, ipv6Enabled: boolean): boolean {
  return address === "::" || address === "[::]" || (address === "0.0.0.0" && !ipv6Enabled);
}
