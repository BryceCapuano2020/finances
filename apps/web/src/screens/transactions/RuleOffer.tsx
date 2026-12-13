import type { Rule } from "@finances/core";
import { deleteJson, postJson } from "../../api.ts";
import { ErrorText } from "../../components/ErrorText.tsx";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { useAction } from "../../hooks/useAction.ts";
import { deleteRule, saveRule } from "../../lib/edits.ts";
import type { Transaction } from "../../lib/merchant.ts";
import { ruleExists, ruleFromTransaction, ruleMatches } from "../../lib/rules.ts";
import { TxName } from "./TxTitle.tsx";

export const RuleOffer = ({
  tx,
  categoryId,
  categoryName,
}: {
  tx: Transaction;
  categoryId: string;
  categoryName: string;
}) => {
  const { snapshot, demo, editSnapshot } = useData();
  const toast = useToast();
  const [error, run] = useAction({ exclusive: true });
  const body = ruleFromTransaction(tx, categoryId);
  const preview = { id: "preview", ...body };
  const matches = snapshot.transactions.filter((t) => ruleMatches(preview, t)).length;
  const exists = ruleExists(snapshot.rules, tx, categoryId);
  if (exists) return <p className="muted small">A rule already does this.</p>;

  const create = () =>
    run(async () => {
      const rule: Rule = demo
        ? { id: `local-${Date.now()}`, ...body }
        : await postJson<Rule>("/api/rules", body);
      await editSnapshot(
        (s) => saveRule(s, rule),
        async () => {},
      );
      toast.show(`Rule saved. ${matches} updated.`, {
        label: "Undo",
        run: () =>
          editSnapshot(
            (s) => deleteRule(s, rule.id),
            () => (demo ? Promise.resolve() : deleteJson(`/api/rules/${rule.id}`)),
          ),
      });
    });

  return (
    <div className="rule-offer">
      <button type="button" className="btn ghost" onClick={create}>
        Always categorize <TxName tx={tx} /> as {categoryName}
      </button>
      <span className="muted small num">Matches {matches} transactions</span>
      <ErrorText message={error} />
    </div>
  );
};
