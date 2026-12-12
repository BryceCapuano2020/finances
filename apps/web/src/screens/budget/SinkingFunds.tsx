import {
  type BudgetSettings,
  type Category,
  formatDollars,
  type SinkingFundPlan,
} from "@finances/core";
import { useState } from "react";
import { Card, Scroll } from "../../components/ui.tsx";
import { removeFund, upsertFund } from "../../lib/budgetView.ts";
import { fullDate } from "../../lib/dates.ts";
import { PlannedCell } from "./PlannedCell.tsx";

export const SinkingFunds = ({
  plans,
  settings,
  categories,
  defaultDue,
  onChange,
}: {
  plans: SinkingFundPlan[];
  settings: BudgetSettings;
  categories: Category[];
  defaultDue: string;
  onChange: (next: BudgetSettings) => void;
}) => {
  const [adding, setAdding] = useState("");
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const candidates = categories.filter(
    (c) =>
      c.kind === "expense" &&
      !c.disabled &&
      c.variability === "non_monthly" &&
      !settings.sinkingFunds.some((f) => f.categoryId === c.id),
  );
  return (
    <Card
      title="Sinking funds"
      aside={
        <span className="muted small">
          Set aside a little each month for bills that come once a year
        </span>
      }
      flush
    >
      <Scroll>
        <table className="t">
          <thead>
            <tr>
              <th scope="col">Fund</th>
              <th scope="col">Next due</th>
              <th scope="col" className="r">
                Target
              </th>
              <th scope="col" className="r">
                Saved
              </th>
              <th scope="col" className="r">
                Set aside a month
              </th>
              <th scope="col">
                <span className="sr">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {settings.sinkingFunds.map((fund) => {
              const plan = plans.find((p) => p.categoryId === fund.categoryId);
              const name = names.get(fund.categoryId) ?? fund.categoryId;
              return (
                <tr key={fund.categoryId}>
                  <th scope="row">{name}</th>
                  <td>
                    <input
                      type="date"
                      className="cell-input"
                      aria-label={`Due date for ${name}`}
                      value={fund.dueDate}
                      onChange={(e) =>
                        e.target.value &&
                        onChange(upsertFund(settings, { ...fund, dueDate: e.target.value }))
                      }
                    />
                    <span className="muted small"> {plan ? fullDate(plan.nextDueDate) : ""}</span>
                  </td>
                  <td className="num r">
                    <PlannedCell
                      name={`${name} target`}
                      cents={fund.targetCents}
                      onSave={(cents) =>
                        onChange(upsertFund(settings, { ...fund, targetCents: cents }))
                      }
                    />
                  </td>
                  <td className="num r">{formatDollars(plan?.savedCents ?? 0)}</td>
                  <td className="num r">{formatDollars(plan?.monthlySetAsideCents ?? 0)}</td>
                  <td className="r">
                    <button
                      type="button"
                      className="btn ghost"
                      aria-label={`Remove fund ${name}`}
                      onClick={() => onChange(removeFund(settings, fund.categoryId))}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Scroll>
      {candidates.length > 0 ? (
        <div className="fund-add pad">
          <label className="field">
            Add a fund
            <select value={adding} onChange={(e) => setAdding(e.target.value)}>
              <option value="">Choose a category</option>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn ghost"
            disabled={!adding}
            onClick={() => {
              onChange(
                upsertFund(settings, { categoryId: adding, targetCents: 0, dueDate: defaultDue }),
              );
              setAdding("");
            }}
          >
            Add fund
          </button>
        </div>
      ) : null}
    </Card>
  );
};
