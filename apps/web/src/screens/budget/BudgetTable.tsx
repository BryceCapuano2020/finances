import { formatDollars } from "@finances/core";
import { Card, ProgressBar, Scroll } from "../../components/ui.tsx";
import type { BudgetSection } from "../../lib/budget.ts";
import { PlannedCell } from "./PlannedCell.tsx";
import { Switch } from "./Switch.tsx";

export const BudgetTable = ({
  section,
  unplanned,
  editing,
  suggestions,
  onPlanned,
  onTurnOff,
}: {
  section: BudgetSection;
  unplanned: boolean;
  editing: boolean;
  suggestions: Map<string, number>;
  onPlanned: (categoryId: string, cents: number) => void;
  onTurnOff: (categoryId: string) => void;
}) => (
  <Card
    title={section.label}
    aside={
      <span className="num muted small">
        {formatDollars(section.spentCents)}
        {unplanned ? "" : ` of ${formatDollars(section.plannedCents)}`}
      </span>
    }
    flush
  >
    <Scroll>
      <table className="t budget-grid">
        <colgroup>
          <col className="c-name" />
          <col className="c-progress" />
          <col className="c-money" />
          <col className="c-money" />
          <col className="c-money" />
          {editing ? <col className="c-on" /> : null}
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Category</th>
            <th scope="col" className="progress-col">
              Progress
            </th>
            <th scope="col" className="r">
              Planned
            </th>
            <th scope="col" className="r">
              Spent
            </th>
            <th scope="col" className="r">
              Left
            </th>
            {editing ? (
              <th scope="col">
                <span className="sr">On</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {section.rows.map((r) => {
            const id = r.category.id;
            const over = r.availableCents < 0;
            const suggestion = suggestions.get(id);
            return (
              <tr key={id}>
                <th scope="row">{r.category.name}</th>
                <td className="bar-cell">
                  <ProgressBar pct={r.pct} tone={r.tone} />
                </td>
                <td className="num r planned">
                  <PlannedCell
                    name={r.category.name}
                    cents={r.plannedCents}
                    blank={unplanned}
                    onSave={(cents) => onPlanned(id, cents)}
                  />
                  {!unplanned && r.plannedCents === 0 && suggestion ? (
                    <button
                      type="button"
                      className="btn ghost suggest"
                      onClick={() => onPlanned(id, suggestion)}
                    >
                      Suggest {formatDollars(suggestion)}
                    </button>
                  ) : null}
                </td>
                <td className="num r spent">{formatDollars(r.spentCents)}</td>
                <td className={`num r left ${over ? "neg" : ""}`}>
                  {unplanned ? "" : formatDollars(r.availableCents)}
                </td>
                {editing ? (
                  <td className="r on">
                    <Switch
                      label={`Include ${r.category.name}`}
                      checked
                      onChange={() => onTurnOff(id)}
                    />
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </Scroll>
  </Card>
);
