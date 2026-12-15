import type { FlexibleAverage, IsoMonth, Variability } from "@finances/core";
import { monthOf } from "@finances/core";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { CategoryTrend } from "../../components/CategoryTrend.tsx";
import { CompareChip } from "../../components/CompareChip.tsx";
import { Card, ProgressBar } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { breakdownHref } from "../../lib/countedList.ts";
import { formatDollars, formatNet } from "../../lib/format.ts";
import { heroChip } from "../../lib/hero.ts";
import {
  leftCents,
  overLabel,
  type PlanComparison,
  type PlanRow,
  planTotals,
  shownRows,
  UNCATEGORIZED_ROW,
  vsAvgCents,
} from "../../lib/planView.ts";
import { PlanCell } from "./PlanCell.tsx";
import { PlanTable } from "./PlanTable.tsx";
import { Switch } from "./Switch.tsx";

const TYPE_LABEL: Record<Variability, string> = {
  fixed: "fixed",
  flexible: "flexible",
  non_monthly: "non-monthly",
};
const heading = (
  view: PlanComparison,
  rows: PlanRow[],
  upcoming: boolean,
  average?: FlexibleAverage,
  lumpy = false,
): string | null => {
  const t = planTotals(rows, average);
  if (lumpy && view === "avg") return formatNet(t.spentCents);
  if (average) return view === "plan" ? `${formatDollars(t.plannedCents)} planned` : null;
  const reference =
    view === "avg" ? (upcoming ? t.avgMonthCents : t.avgToDateCents) : t.plannedCents;
  if (reference === 0) return formatNet(t.spentCents);
  return view === "avg"
    ? `${formatNet(t.spentCents)} of avg ${formatDollars(reference)}`
    : `${formatNet(t.spentCents)} of ${formatDollars(reference)} planned`;
};

const AvgDrift = ({ cents, reference }: { cents: number; reference: number }) => {
  const chip = heroChip(cents, reference);
  return chip ? <CompareChip chip={chip} versus="avg month by today" /> : null;
};

const Figures = ({
  row,
  view,
  readOnly,
  chipCents,
  upcoming,
  lumpy,
  onPlanned,
}: {
  row: PlanRow;
  lumpy: boolean;
  upcoming: boolean;
  chipCents: number;
  view: PlanComparison;
  readOnly: boolean;
  onPlanned: (cents: number) => void;
}) => {
  if (row.hidden && view === "plan") return <td className="r" colSpan={2} />;
  if (view === "avg" && lumpy) return <td className="r" colSpan={2} />;
  if (view === "avg") {
    return (
      <>
        <td className="num r muted">
          {formatDollars(upcoming ? row.avgMonthCents : row.avgToDateCents)}
        </td>
        <td className="r">
          {row.avgToDateCents > 0 || row.id === UNCATEGORIZED_ROW ? (
            <AvgDrift cents={chipCents} reference={row.avgToDateCents} />
          ) : null}
        </td>
      </>
    );
  }
  const over = -leftCents(row);
  return (
    <>
      <td className="num r">
        {row.capCents <= 0 && !readOnly ? (
          <span className="plan-carry muted small">Avg {formatDollars(row.avgMonthCents)}</span>
        ) : null}
        <PlanCell name={row.name} cents={row.plannedCents} readOnly={readOnly} onSave={onPlanned} />
      </td>
      <td className="num r">
        {over > 0 && row.capCents > 0 ? <span className="chip neg">{overLabel(over)}</span> : null}
      </td>
    </>
  );
};

export const PlanGroup = ({
  title,
  rows,
  off,
  average,
  lumpy = false,
  typeOf,
  month,
  view,
  editing,
  readOnly,
  onPlanned,
  onTurnOff,
}: {
  title: string;
  rows: PlanRow[];
  off: string[];
  average?: FlexibleAverage;
  lumpy?: boolean;
  typeOf?: (categoryId: string) => Variability | undefined;
  month: IsoMonth;
  view: PlanComparison;
  editing: boolean;
  readOnly: boolean;
  onPlanned: (categoryId: string, cents: number) => void;
  onTurnOff: (categoryId: string) => void;
}) => {
  const { today } = useData();
  const upcoming = month > monthOf(today);
  const aside = typeOf
    ? null
    : heading(
        view,
        rows.filter((r) => !off.includes(r.id)),
        upcoming,
        average,
        lumpy,
      );
  return (
    <Card
      title={title}
      aside={aside ? <span className="num muted small">{aside}</span> : null}
      flush
    >
      <PlanTable
        label={title}
        heads={[
          "Category",
          "Spent",
          view === "avg" ? (lumpy ? "" : upcoming ? "Avg month" : "Avg to date") : "Plan",
          view === "avg" ? (lumpy ? "" : "Vs avg") : "Over",
        ]}
        editing={editing}
      >
        {shownRows(rows, (r) => off.includes(r.id)).map((r) => {
          const planned = view === "plan" && r.capCents > 0;
          const avg = view === "avg";
          const top = Math.max(avg || !planned ? r.avgMonthCents : r.capCents, r.spentCents);
          return (
            <tr key={r.id} className={`plan-row ${off.includes(r.id) ? "off" : ""}`}>
              <th scope="row" className="plan-name">
                <span className="plan-icon">
                  <CategoryIcon name={r.name} group={r.group} size={15} />
                </span>
                {r.hidden ? (
                  <span className="plan-link">{r.name}</span>
                ) : r.id === UNCATEGORIZED_ROW ? (
                  <a className="plan-link" href={breakdownHref(month, r.id)}>
                    {r.name}
                  </a>
                ) : (
                  <CategoryTrend id={r.id} name={r.name} month={month}>
                    <a className="plan-link" href={breakdownHref(month, r.id)}>
                      {r.name}
                    </a>
                  </CategoryTrend>
                )}
                {typeOf?.(r.id) ? (
                  <span className="sr">, {TYPE_LABEL[typeOf(r.id) as Variability]}</span>
                ) : null}
              </th>
              <td className={avg || planned ? "" : "plan-ghost"}>
                {avg && lumpy ? null : (
                  <ProgressBar
                    pct={top > 0 ? r.spentCents / top : 0}
                    tone={planned && r.spentCents > r.capCents ? "bad" : "accent"}
                    {...(avg && top > 0 ? { tick: r.avgToDateCents / top } : {})}
                  />
                )}
              </td>
              <td className={`num r ${r.spentCents < 0 ? "pos" : ""}`}>
                {formatNet(r.spentCents)}
              </td>
              <Figures
                row={r}
                chipCents={vsAvgCents(r)}
                upcoming={upcoming}
                lumpy={lumpy}
                view={view}
                readOnly={readOnly}
                onPlanned={(cents) => onPlanned(r.id, cents)}
              />
              <td className="r">
                {editing && !r.hidden ? (
                  <Switch
                    label={`Include ${r.name}`}
                    checked={!off.includes(r.id)}
                    onChange={() => onTurnOff(r.id)}
                  />
                ) : null}
              </td>
            </tr>
          );
        })}
      </PlanTable>
    </Card>
  );
};
