import type { BudgetSettings, Category, SinkingFundPlan } from "@finances/core";
import { useRef, useState } from "react";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { DateField } from "../../components/DateField.tsx";
import { Select } from "../../components/Select.tsx";
import { useToast } from "../../components/Toast.tsx";
import { Card } from "../../components/ui.tsx";
import { removeFund, upsertFund } from "../../lib/budgetView.ts";
import { formatDollars } from "../../lib/format.ts";
import { PlannedCell } from "./PlannedCell.tsx";

export const SinkingFunds = ({
  plans,
  settings,
  categories,
  scheduled,
  defaultDue,
  onChange,
}: {
  plans: SinkingFundPlan[];
  settings: BudgetSettings;
  categories: Category[];
  scheduled: Set<string>;
  defaultDue: string;
  onChange: (next: BudgetSettings) => void;
}) => {
  const toast = useToast();
  const latest = useRef(settings);
  latest.current = settings;
  const [adding, setAdding] = useState("");
  const [focusId, setFocusId] = useState<string | null>(null);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const candidates = categories.filter(
    (c) =>
      c.kind === "expense" &&
      !c.disabled &&
      c.variability === "non_monthly" &&
      !scheduled.has(c.id) &&
      !settings.sinkingFunds.some((f) => f.categoryId === c.id),
  );
  const funds = settings.sinkingFunds.filter((f) => !scheduled.has(f.categoryId));
  return (
    <Card title="Sinking funds" flush>
      {funds.length > 0 ? (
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
            {funds.map((fund) => {
              const plan = plans.find((p) => p.categoryId === fund.categoryId);
              const category = byId.get(fund.categoryId);
              const name = category?.name ?? fund.categoryId;
              return (
                <tr key={fund.categoryId}>
                  <th scope="row">
                    <span className="plan-name">
                      <span className="plan-icon">
                        <CategoryIcon name={name} group={category?.group ?? ""} size={15} />
                      </span>
                      {name}
                    </span>
                  </th>
                  <td className="due">
                    <DateField
                      label={`Due date for ${name}`}
                      value={plan?.nextDueDate ?? fund.dueDate}
                      onChange={(v) => onChange(upsertFund(settings, { ...fund, dueDate: v }))}
                    />
                  </td>
                  <td className="num r target" data-label="Target">
                    <PlannedCell
                      name={`${name} target`}
                      cents={fund.targetCents}
                      focusOnMount={focusId === fund.categoryId}
                      onSave={(cents) =>
                        onChange(upsertFund(settings, { ...fund, targetCents: cents }))
                      }
                    />
                  </td>
                  <td className="num r saved" data-label="Saved">
                    {formatDollars(plan?.savedCents ?? 0)}
                  </td>
                  <td className="num r setaside" data-label="Monthly">
                    {formatDollars(plan?.monthlySetAsideCents ?? 0)}
                  </td>
                  <td className="r remove">
                    <button
                      type="button"
                      className="btn ghost"
                      aria-label={`Remove fund ${name}`}
                      onClick={() => {
                        onChange(removeFund(settings, fund.categoryId));
                        toast.show(`Removed ${name}`, {
                          label: "Undo",
                          run: () => onChange(upsertFund(latest.current, fund)),
                        });
                      }}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
      {candidates.length > 0 ? (
        <div className="fund-add">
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
