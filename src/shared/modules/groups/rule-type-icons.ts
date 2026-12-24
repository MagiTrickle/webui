import { Asterisk, ListTree, Regex, ScanText, Target, Waypoints } from "../../components/ui/icons";

export const RULE_TYPE_ICONS: Record<string, typeof Target> = {
  auto: ScanText,
  namespace: ListTree,
  wildcard: Asterisk,
  regex: Regex,
  domain: Target,
  subnet: Waypoints,
  subnet6: Waypoints,
};
