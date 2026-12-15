import type { FlexibleAverage, IsoMonth, PlanFigure, Variability } from "@finances/core";
import { monthOf, planFigure, planSums } from "@finances/core";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { CategoryTrend } from "../../components/CategoryTrend.tsx";
import { CompareChip } from "../../components/CompareChip.tsx";
import { Card, ProgressBar } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { breakdownHref } from "../../lib/countedList.ts";
import { formatDollars, formatNet } from "../../lib/format.ts";
import { heroChip } from "../../lib/hero.ts";
import {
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
const figureOf = (r: PlanRow, variability: Variability): PlanFigure | null =>
  planFigure({ ...r, variability });

const heading = (
  view: PlanComparison,
  rows: PlanRow[],
  upcoming: boolean,
  variability: Variability,
  average?: FlexibleAverage,
): string | null => {
  if (view === "plan") {
    const sums = planSums(rows.map((r) => ({ ...r, variability })));
    return sums.plannedCents > 0
      ? `${formatNet(sums.spentCents)} of ${formatDollars(sums.plannedCents)} planned`
      : null;
  }
  const t = planTotals(rows, average);
  if (variability === "non_monthly") return formatNet(t.spentCents);
  if (average) return null;
  const reference = upcoming ? t.avgMonthCents : t.avgToDateCents;
  if (reference === 0) return formatNet(t.spentCents);
  return `${formatNet(t.spentCents)} of avg ${formatDollars(reference)}`;
};

const PlanBar = ({ figure }: { figure: PlanFigure }) => (
  <div className="bar plan-track" role="presentation">
    <div className="fill accent" style={{ width: `${figure.fill * 100}%` }} />
    {figure.spill > 0 ? (
      <div className="plan-spill" style={{ width: `${figure.spill * 100}%` }} />
    ) : null}
  </div>
);

const AvgDrift = ({ cents, reference }: { cents: number; reference: number }) => {
  const chip = heroChip(cents, reference);
  return chip ? <CompareChip chip={chip} versus="avg month by today" /> : null;
};

const Figures = ({
  row,
  figure,
  view,
  readOnly,
  chipCents,
  upcoming,
  lumpy,
  quiet,
  onPlanned,
}: {
  row: PlanRow;
  figure: PlanFigure | null;
  lumpy: boolean;
  quiet: boolean;
  upcoming: boolean;
  chipCents: number;
  view: PlanComparison;
  readOnly: boolean;
  onPlanned: (cents: number) => void;
}) => {
  if (row.hidden && view === "plan") return <td className="r" colSpan={2} />;
  if (view === "plan" && quiet)
    return (
      <td className="num r" colSpan={2} data-label="Plan">
        <PlanCell name={row.name} cents={row.plannedCents} readOnly={readOnly} onSave={onPlanned} />
      </td>
    );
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
  return (
    <>
      <td className="num r" data-label="Plan">
        <PlanCell name={row.name} cents={row.plannedCents} readOnly={readOnly} onSave={onPlanned} />
      </td>
      <td className="num r" data-label={figure ? "Left" : undefined}>
        {!figure ? null : figure.overCents > 0 ? (
          <span className="chip neg">{overLabel(figure.overCents)}</span>
        ) : (
          formatDollars(figure.leftCents)
        )}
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
  quiet = false,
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
  quiet?: boolean;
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
  const kind: Variability = lumpy ? "non_monthly" : "flexible";
  const avg = view === "avg";
  const aside =
    typeOf || quiet
      ? null
      : heading(
          view,
          rows.filter((r) => !off.includes(r.id)),
          upcoming,
          kind,
          average,
        );
  const card = (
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
          avg ? (lumpy ? "" : upcoming ? "Avg month" : "Avg to date") : "Plan",
          avg ? (lumpy ? "" : "Vs avg") : quiet ? "" : "Left",
        ]}
        editing={editing}
      >
        {shownRows(rows, (r) => off.includes(r.id)).map((r) => {
          const figure = avg ? null : figureOf(r, typeOf?.(r.id) ?? kind);
          const top = Math.max(r.avgMonthCents, r.spentCents);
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
              <td>
                {figure ? (
                  <PlanBar figure={figure} />
                ) : avg && !lumpy ? (
                  <ProgressBar
                    pct={top > 0 ? r.spentCents / top : 0}
                    tone="accent"
                    {...(top > 0 ? { tick: r.avgToDateCents / top } : {})}
                  />
                ) : null}
              </td>
              <td
                className={`num r ${r.spentCents < 0 ? "pos" : ""}`}
                data-label={avg ? undefined : "Spent"}
              >
                {formatNet(r.spentCents)}
              </td>
              <Figures
                row={r}
                figure={figure}
                quiet={quiet}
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
  return quiet ? <div className="plan-quiet">{card}</div> : card;
};
