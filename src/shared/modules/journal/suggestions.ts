/** Rule patterns worth offering for a domain: the name itself and its parents down to two labels. */
export function domainSuggestions(names: string[]): string[] {
  const result: string[] = [];
  for (const raw of names) {
    const name = raw.trim().toLowerCase().replace(/\.$/, "");
    if (!name) continue;
    const labels = name.split(".");
    const last = Math.max(0, labels.length - 2);
    for (let i = 0; i <= last; i++) {
      const candidate = labels.slice(i).join(".");
      if (!result.includes(candidate)) result.push(candidate);
    }
  }
  return result;
}

/** Turns a suggested domain into a pattern for the chosen rule type. */
export function patternFor(type: string, domain: string): string {
  return type === "wildcard" ? `*${domain}` : domain;
}

/** Inverse of patternFor: the domain a pattern of a given type was built from. */
export function domainOf(type: string, pattern: string): string {
  return type === "wildcard" && pattern.startsWith("*") ? pattern.slice(1) : pattern;
}

// Only the three editable journal types are previewed. Server matches take precedence.
export function matchesJournalRule(name: string, type: string, pattern: string): boolean {
  if (!pattern) return false;
  const domain = name.replace(/\.$/, "");
  if (type === "domain") return domain === pattern;
  if (type === "namespace") return domain === pattern || domain.endsWith("." + pattern);
  if (type !== "wildcard") return false;

  // Match the literal dots and the two wildcard operators without compiling user input as a regex.
  let i = 0,
    j = 0,
    star = -1,
    retry = 0;
  while (i < domain.length) {
    if (pattern[j] === "*") {
      star = j++;
      retry = i;
    } else if (pattern[j] === "?" || pattern[j] === domain[i]) {
      i++;
      j++;
    } else if (star !== -1) {
      j = star + 1;
      i = ++retry;
    } else return false;
  }
  while (pattern[j] === "*") j++;
  return j === pattern.length;
}
