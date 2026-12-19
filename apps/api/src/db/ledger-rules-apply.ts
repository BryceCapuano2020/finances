import {
  addDays,
  applyRule,
  type ChangeActor,
  type ChangeRow,
  type CommandError,
  categorize,
  type Rule,
  recategorizeTransactions,
  sourceMerchantOf,
  type Transaction,
  type TransactionState,
} from "@finances/core";
import type { LedgerReads } from "./ledger-read.ts";
import { ALL_RULES } from "./write/recategorize.ts";
import type { CommandOutcome, CommandRunner, RunOptions } from "./write/run.ts";

const WINDOW_DAYS = 730;

type RulesApplyOutcome =
  | { ok: true; before: TransactionState[]; after: TransactionState[]; preview: ChangeRow[] }
  | ({ ok: false } & CommandError);

export interface LedgerRulesApply {
  applyRuleToExisting(
    ruleId: string | null,
    today: string,
    options?: Pick<RunOptions, "dryRun" | "sessionId">,
  ): Promise<RulesApplyOutcome>;
  restoreStates(rows: TransactionState[]): Promise<CommandOutcome>;
}

const stateOf = (t: Transaction): TransactionState => ({
  id: t.id,
  categoryId: t.categoryId,
  merchant: sourceMerchantOf(t),
  ...(t.tagIds ? { tagIds: t.tagIds } : {}),
  ...(t.countAsSpending === undefined ? {} : { countAsSpending: t.countAsSpending }),
});

const ruleActor = (rule: Rule | undefined): ChangeActor =>
  rule
    ? {
        kind: "rule",
        ruleId: rule.id,
        name: rule.criteria.merchant?.value ?? rule.criteria.statementContains ?? "Rule",
      }
    : ALL_RULES;

export const ledgerRulesApply = (
  reads: Pick<LedgerReads, "ruleInputs">,
  commands: CommandRunner,
): LedgerRulesApply => ({
  async applyRuleToExisting(ruleId, today, options = {}) {
    const snapshot = await reads.ruleInputs(addDays(today, -WINDOW_DAYS), today);
    const rule = ruleId === null ? undefined : snapshot.rules.find((r) => r.id === ruleId);
    if (ruleId !== null && !rule)
      return { ok: false, code: "not_found", message: "rule not found" };
    const changed = rule ? applyRule(snapshot, rule) : categorize(snapshot);
    const ids = new Set(changed.map((t) => t.id));
    const after = changed.map(stateOf);
    const outcome = await commands.run(recategorizeTransactions, after, {
      ...options,
      actor: ruleActor(rule),
    });
    if (!outcome.ok) return outcome;
    return {
      ok: true,
      before: snapshot.transactions.filter((t) => ids.has(t.id)).map(stateOf),
      after,
      preview: outcome.plan.preview,
    };
  },

  restoreStates: (rows) => commands.run(recategorizeTransactions, rows),
});
