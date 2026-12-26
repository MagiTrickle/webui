<script lang="ts" generics="Rule extends RuleListItem">
  import { tick } from "svelte";

  import { t } from "../../data/locale.svelte";
  import RuleListImportDialog from "./RuleListImportDialog.svelte";

  import { toast } from "../../utils/events";
  import type { RuleListItem } from "./rule-list-parser";
  import { RuleListParserClient, type CreateRule } from "./rule-list-parser-client";

  type Props = {
    groupId: string | null;
    store: {
      data: readonly { id: string }[];
      addRulesToGroup(
        index: number,
        rules: Rule[],
        options: { signal: AbortSignal },
      ): Promise<void>;
    };
    createRule: CreateRule<Rule>;
    wildcardFirst?: boolean;
    autoFocus?: boolean;
    onclose: () => void;
  };
  let {
    groupId,
    store,
    createRule,
    wildcardFirst = false,
    autoFocus = false,
    onclose,
  }: Props = $props();
  const parser = new RuleListParserClient(
    () => new Worker(new URL("./rule-list-parser.worker.ts", import.meta.url), { type: "module" }),
    (part, pattern) => createRule(part, pattern),
  );

  async function importRules(rules: Rule[], signal: AbortSignal) {
    try {
      // A refresh during preview may have moved or removed the original group.
      const index = store.data.findIndex((group) => group.id === groupId);
      if (index < 0) throw new Error("Configuration changed while importing rules");
      await store.addRulesToGroup(index, rules, { signal });
      await tick();
      toast.success(t("Imported rules: ") + rules.length);
    } catch (error) {
      if (!signal.aborted) {
        console.error("Failed to import rules:", error);
        toast.error(t("Failed to import rules"));
      }
      throw error;
    }
  }
</script>

<RuleListImportDialog
  open={groupId !== null}
  {parser}
  {wildcardFirst}
  {autoFocus}
  contextVersion={groupId ?? "none"}
  canImport={groupId !== null}
  onimport={importRules}
  {onclose}
/>
