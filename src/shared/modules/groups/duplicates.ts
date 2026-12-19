export type DuplicateConflict = {
  ruleId: string;
  rulePattern: string;
  ruleType: string;
  groupId: string;
  groupName: string;
  groupColor: string;
  inCurrentGroup: boolean;
  totalRulesWithSameKey: number;
};
