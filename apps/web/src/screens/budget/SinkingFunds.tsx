import {
  type BudgetSettings,
  type Category,
  formatDollars,
  type SinkingFundPlan,
} from "@finances/core";
import { useState } from "react";
import { DateField } from "../../components/DateField.tsx";
import { Select } from "../../components/Select.tsx";
import { Card } from "../../components/ui.tsx";
import { removeFund, upsertFund } from "../../lib/budgetView.ts";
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
  const [focusId, setFocusId] = useState<string | null>(null);
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const candidates = categories.filter(
    (c) =>
      c.kind === "expense" &&
      !c.disabled &&
      c.variability === "non_monthly" &&
      !settings.sinkingFunds.some((f) => f.categoryId === c.id),
  );
  return (
    <Card title="Sinking funds" flush>
      <table className="t fund-grid">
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
                <td className="due">
                  <DateField
                    label={`Due date for ${name}`}
                    value={fund.dueDate}
                    onChange={(v) => onChange(upsertFund(settings, { ...fund, dueDate: v }))}
                  />
                </td>
                <td className="num r target">
                  <PlannedCell
                    name={`${name} target`}
                    cents={fund.targetCents}
                    focusOnMount={focusId === fund.categoryId}
                    onSave={(cents) =>
                      onChange(upsertFund(settings, { ...fund, targetCents: cents }))
                    }
                  />
                </td>
                <td className="num r saved">{formatDollars(plan?.savedCents ?? 0)}</td>
                <td className="num r setaside">{formatDollars(plan?.monthlySetAsideCents ?? 0)}</td>
                <td className="r remove">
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
      {candidates.length > 0 ? (
        <div className="fund-add pad">
          <Select
            label="Add a fund"
            value={adding}
            placeholder="Choose a category"
            options={candidates.map((c) => ({ value: c.id, label: c.name }))}
            onChange={setAdding}
          />
          <button
            type="button"
            className="btn ghost"
            disabled={!adding}
            onClick={() => {
              onChange(
                upsertFund(settings, { categoryId: adding, targetCents: 0, dueDate: defaultDue }),
              );
              setFocusId(adding);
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
