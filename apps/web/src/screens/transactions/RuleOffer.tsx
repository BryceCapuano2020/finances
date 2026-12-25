import { listedRows, matchesRule } from "@finances/core";
import { ErrorText } from "../../components/ErrorText.tsx";
import { useData } from "../../data.tsx";
import { useAction } from "../../hooks/useAction.ts";
import { coreSnapshot, type Transaction } from "../../lib/merchant.ts";
import { ruleExists, ruleFromTransaction } from "../../lib/rules.ts";
import { useRuleActions } from "../rules/useRuleActions.ts";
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
  const { snapshot } = useData();
  const actions = useRuleActions();
  const [error, run] = useAction({ exclusive: true });
  const body = ruleFromTransaction(tx, categoryId);
  if (!body || ruleExists(snapshot.rules, tx, categoryId)) return null;
  const preview = { id: "preview", ...body };
  const matches = listedRows(coreSnapshot(snapshot)).filter((t) => matchesRule(preview, t)).length;

  return (
    <div className="rule-offer">
      <button
        type="button"
        className="btn ghost"
        onClick={() => run(async () => actions.create(body, () => {}))}
      >
        Always categorize <TxName tx={tx} /> as {categoryName}
      </button>
      <span className="muted small num">Matches {matches}</span>
      <ErrorText message={error ?? actions.error} />
    </div>
  );
};
