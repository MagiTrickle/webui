export function isValidWildcard(pattern: string): boolean {
  return /^(?!\.)(?!.*\.$)(?!.*\.\.)(?!.*\*\*)[a-zA-Z0-9\-.*?]+$/.test(pattern);
}

export function isValidDomain(pattern: string): boolean {
  return /^(?!\.)(?!.*\.$)(?!.*\.\.)[a-zA-Z0-9\-.]+$/.test(pattern);
}

export function isValidNamespace(pattern: string): boolean {
  return isValidDomain(pattern);
}

export function isValidSubnet(pattern: string): boolean {
  const matches = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/.exec(pattern);
  return !(
    !matches ||
    parseInt(matches[1]) > 255 ||
    parseInt(matches[2]) > 255 ||
    parseInt(matches[3]) > 255 ||
    parseInt(matches[4]) > 255 ||
    (matches[5] != "" && parseInt(matches[5]) > 32)
  );
}

function isValidIPv6(ip: string): boolean {
  return /^[0-9a-fA-F:]+$/.test(ip) && ip.includes(":");
}

export function isValidSubnet6(pattern: string): boolean {
  const parts = pattern.split("/");
  if (parts.length === 1) {
    return isValidIPv6(parts[0]);
  }

  if (parts.length !== 2) return false;

  const prefix = Number(parts[1]);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 128) {
    return false;
  }

  return isValidIPv6(parts[0]);
}

export function isValidRegex(pattern: string): boolean {
  try {
    new RegExp(pattern);
    return true;
  } catch (e) {
    if (e instanceof SyntaxError) {
      return false;
    }
    return false;
  }
}

const DSCP_CLASS_NAMES = new Set([
  "le",
  "cs1",
  "af11",
  "af12",
  "af13",
  "cs2",
  "af21",
  "af22",
  "af23",
  "cs3",
  "af31",
  "af32",
  "af33",
  "cs4",
  "af41",
  "af42",
  "af43",
  "cs5",
  "va",
  "ef",
  "cs6",
  "cs7",
]);

export function isValidDscp(pattern: string): boolean {
  if (/^(?:[1-9]|[1-5]\d|6[0-3])$/.test(pattern)) return true;
  return DSCP_CLASS_NAMES.has(pattern.toLowerCase());
}

export const VALIDATOR_MAP: Record<string, (pattern: string) => boolean> = {
  regex: isValidRegex,
  wildcard: isValidWildcard,
  domain: isValidDomain,
  namespace: isValidNamespace,
  subnet: isValidSubnet,
  subnet6: isValidSubnet6,
  dscp: isValidDscp,
};

export function isEmptyRule(rule: { rule: string }): boolean {
  return !rule.rule.trim();
}

export function isValidRule(rule: { rule: string; type: string }): boolean {
  if (isEmptyRule(rule)) return true;
  const validator = VALIDATOR_MAP[rule.type];
  return validator ? validator(rule.rule) : true;
}

export function invalidRulePanels<R>(
  panels: readonly { id: string; rules: readonly R[] }[],
  isValid: (panelId: string, rule: R) => boolean,
): Set<string> {
  const invalid = new Set<string>();
  for (const panel of panels) {
    if (panel.rules.some((rule) => !isValid(panel.id, rule))) invalid.add(panel.id);
  }
  return invalid;
}
