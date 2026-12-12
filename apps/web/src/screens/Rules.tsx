import { matchesRule } from "@finances/core";
import { deleteJson, putJson } from "../api.ts";
import { ErrorText } from "../components/ErrorText.tsx";
import { Card, PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useAction } from "../hooks/useAction.ts";
import { deleteRule, moveRule } from "../lib/edits.ts";
import { matchCountLabel } from "../lib/labels.ts";
import { summarizeRule } from "../lib/rules.ts";

export const Rules = () => {
  const { snapshot, editSnapshot } = useData();
  const [error, run] = useAction();
  const categoryName = new Map(snapshot.categories.map((c) => [c.id, c.name]));

  const move = (id: string, direction: -1 | 1) =>
    run(() =>
      editSnapshot(
        (s) => moveRule(s, id, direction),
        () =>
          putJson("/api/rules/order", {
            ids: moveRule(snapshot, id, direction).rules.map((r) => r.id),
          }),
      ),
    );

  const remove = (id: string, label: string) =>
    window.confirm(`Delete the rule "${label}"?`) &&
    run(() =>
      editSnapshot(
        (s) => deleteRule(s, id),
        () => deleteJson(`/api/rules/${id}`),
      ),
    );

  return (
    <>
      <PageHead title="Rules" />
      <ErrorText message={error} />
      <Card
        title="In order"
        aside={
          <details>
            <summary>Details</summary>
            <p className="muted small">The first match wins. Create rules from a transaction.</p>
          </details>
        }
        flush
      >
        {snapshot.rules.length === 0 ? <p className="muted pad">No rules yet.</p> : null}
        {snapshot.rules.map((rule, i) => {
          const matches = snapshot.transactions.filter((t) => matchesRule(rule, t)).length;
          const target = rule.actions.setCategoryId
            ? categoryName.get(rule.actions.setCategoryId)
            : undefined;
          return (
            <div className="row-between line pad" key={rule.id}>
              <span className="grow">
                {summarizeRule(rule)}
                {target ? <span className="muted"> sets {target}</span> : null}
              </span>
              <span className="num muted small">{matchCountLabel(matches)}</span>
              <div className="icon-actions">
                <button
                  type="button"
                  className="btn ghost"
                  aria-label="Move up"
                  disabled={i === 0}
                  onClick={() => move(rule.id, -1)}
                >
                  Up
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  aria-label="Move down"
                  disabled={i === snapshot.rules.length - 1}
                  onClick={() => move(rule.id, 1)}
                >
                  Down
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => remove(rule.id, summarizeRule(rule))}
                >
                  Delete
                </button>
              </div>
            </div>
          );
        })}
      </Card>
    </>
  );
};
