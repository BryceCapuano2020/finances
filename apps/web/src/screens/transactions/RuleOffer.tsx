import { matchesRule, type Transaction } from "@finances/core";
import { postJson } from "../../api.ts";
import { ErrorText } from "../../components/ErrorText.tsx";
import { useData } from "../../data.tsx";
import { useAction } from "../../hooks/useAction.ts";
import { saveRule } from "../../lib/edits.ts";
import { ruleFromTransaction } from "../../lib/rules.ts";

export const RuleOffer = ({
  tx,
  categoryId,
  categoryName,
}: {
  tx: Transaction;
  categoryId: string;
  categoryName: string;
}) => {
  const { snapshot, editSnapshot, refresh } = useData();
  const [error, run] = useAction();
  const body = ruleFromTransaction(tx, categoryId);
  const rule = { id: `local-${Date.now()}`, ...body };
  const matches = snapshot.transactions.filter((t) => matchesRule(rule, t)).length;
  const exists = snapshot.rules.some(
    (r) => r.criteria.merchant?.value === tx.merchant && r.actions.setCategoryId === categoryId,
  );
  if (exists) return <p className="muted small">A rule already does this.</p>;
  return (
    <div className="rule-offer">
      <button
        type="button"
        className="btn ghost"
        onClick={() =>
          run(async () => {
            await editSnapshot(
              (s) => saveRule(s, rule),
              () => postJson("/api/rules", body),
            );
            await refresh();
          })
        }
      >
        Always categorize {tx.merchant} as {categoryName}
      </button>
      <span className="muted small num">Matches {matches} transactions</span>
      <ErrorText message={error} />
    </div>
  );
};
