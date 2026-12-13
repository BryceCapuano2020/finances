import { formatDollars, formatSigned } from "@finances/core";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { Card, ProgressBar } from "../../components/ui.tsx";
import {
  leftCents,
  type PlanComparison,
  type PlanRow,
  planTotals,
  vsAvgCents,
} from "../../lib/planView.ts";
import { PlanCell } from "./PlanCell.tsx";
import { PlanTable } from "./PlanTable.tsx";
import { Switch } from "./Switch.tsx";

const heading = (view: PlanComparison, rows: PlanRow[]): string => {
  const t = planTotals(rows);
  return view === "avg"
    ? `${formatDollars(t.spentCents)} of avg ${formatDollars(t.avgMonthCents)}`
    : `${formatDollars(t.plannedSpentCents)} of ${formatDollars(t.plannedCents)} planned, ${t.plannedCount} of ${t.count} categories`;
};

const AvgChip = ({ cents }: { cents: number }) => {
  const even = Math.abs(cents) < 50;
  return (
    <span className={`chip num ${even ? "" : cents > 0 ? "accent" : "pos"}`}>
      {even ? "Even" : formatSigned(cents)}
    </span>
  );
};

const Figures = ({
  row,
  view,
  onPlanned,
}: {
  row: PlanRow;
  view: PlanComparison;
  onPlanned: (cents: number) => void;
}) => {
  if (view === "avg") {
    return (
      <>
        <td className="num r muted">{formatDollars(row.avgMonthCents)}</td>
        <td className="r">
          <AvgChip cents={vsAvgCents(row)} />
        </td>
      </>
    );
  }
  const left = leftCents(row);
  return (
    <>
      <td className="num r">
        <PlanCell name={row.name} cents={row.plannedCents} onSave={onPlanned} />
      </td>
      <td className="num r">
        {row.capCents <= 0 ? (
          <span className="muted small">Avg {formatDollars(row.avgMonthCents)}</span>
        ) : left < 0 ? (
          <span className="chip neg">{formatDollars(-left)} over</span>
        ) : (
          `${formatDollars(left)} left`
        )}
      </td>
    </>
  );
};

export const PlanGroup = ({
  title,
  rows,
  view,
  editing,
  onPlanned,
  onTurnOff,
}: {
  title: string;
  rows: PlanRow[];
  view: PlanComparison;
  editing: boolean;
  onPlanned: (categoryId: string, cents: number) => void;
  onTurnOff: (categoryId: string) => void;
}) => (
  <Card title={title} aside={<span className="num muted small">{heading(view, rows)}</span>} flush>
    <PlanTable
      label={title}
      heads={[
        "Category",
        "Spent",
        view === "avg" ? "Avg month" : "Plan",
        view === "avg" ? "Vs avg" : "Left",
      ]}
      editing={editing}
    >
      {rows.map((r) => {
        const planned = view === "plan" && r.capCents > 0;
        const avg = view === "avg";
        const top = Math.max(avg || !planned ? r.avgMonthCents : r.capCents, r.spentCents);
        return (
          <tr key={r.id} className={`plan-row ${editing ? "editing" : ""}`}>
            <th scope="row" className="plan-name">
              <span className="plan-icon">
                <CategoryIcon name={r.name} group={r.group} size={15} />
              </span>
              {r.name}
            </th>
            <td className={avg || planned ? "" : "plan-ghost"}>
              <ProgressBar
                pct={top > 0 ? r.spentCents / top : 0}
                tone={planned && r.spentCents > r.capCents ? "bad" : "accent"}
                {...(avg && top > 0 ? { tick: r.avgToDateCents / top } : {})}
              />
            </td>
            <td className="num r">{formatDollars(r.spentCents)}</td>
            <Figures row={r} view={view} onPlanned={(cents) => onPlanned(r.id, cents)} />
            {editing ? (
              <td className="r">
                <Switch label={`Include ${r.name}`} checked onChange={() => onTurnOff(r.id)} />
              </td>
            ) : null}
          </tr>
        );
      })}
    </PlanTable>
  </Card>
);
