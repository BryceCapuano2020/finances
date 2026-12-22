import type { IsoMonth, PlanFigure, Variability } from "@finances/core";
import { monthOf } from "@finances/core";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { CategoryLink } from "../../components/CategoryLink.tsx";
import { CategoryTrend } from "../../components/CategoryTrend.tsx";
import { CompareChip } from "../../components/CompareChip.tsx";
import { Card, ProgressBar } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { formatDollars, formatNet } from "../../lib/format.ts";
import { heroChip } from "../../lib/hero.ts";
import {
  overLabel,
  type PlanComparison,
  type PlanRow,
  UNCATEGORIZED_ROW,
} from "../../lib/planView.ts";
import { EditCell } from "./EditCell.tsx";
import { PlanTable } from "./PlanTable.tsx";
import { Switch } from "./Switch.tsx";

const TYPE_LABEL: Record<Variability, string> = {
  fixed: "fixed",
  flexible: "flexible",
  non_monthly: "non-monthly",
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

const Rollover = ({ cents }: { cents: number }) =>
  cents === 0 ? null : (
    <span className="plan-roll num muted small" data-label="Rollover">
      {cents < 0 ? "-" : "+"}
      {formatDollars(Math.abs(cents))} rollover
    </span>
  );

const Figures = ({
  row,
  view,
  readOnly,
  upcoming,
  lumpy,
  quiet,
  avgLabel,
  noPlan,
  onPlanned,
}: {
  row: PlanRow;
  avgLabel: string;
  /** A closed month with no budget: there is no plan to show or set. */
  noPlan: boolean;
  lumpy: boolean;
  quiet: boolean;
  upcoming: boolean;
  view: PlanComparison;
  readOnly: boolean;
  onPlanned: (categoryId: string, cents: number) => unknown;
}) => {
  if ((row.hidden || row.id === UNCATEGORIZED_ROW) && view === "plan")
    return <td className="r" colSpan={2} />;
  const plan = noPlan ? (
    <td />
  ) : (
    <td className="num r" data-label="Plan">
      {row.edit ? (
        <EditCell
          edit={row.edit}
          name={row.label ?? row.name}
          shownCents={row.planCents}
          readOnly={readOnly}
          onPlanned={onPlanned}
        />
      ) : null}
      <Rollover cents={row.rolloverCents} />
    </td>
  );
  const over =
    row.overCents > 0 ? <span className="chip neg">{overLabel(row.overCents)}</span> : null;
  if (view === "plan" && quiet)
    return (
      <>
        {plan}
        <td className="num r" data-label={over ? "Left" : undefined}>
          {over}
        </td>
      </>
    );
  if (view === "avg" && lumpy) return <td className="r" colSpan={2} />;
  if (view === "avg") {
    return (
      <>
        <td className="num r muted" data-label={avgLabel || undefined}>
          {formatDollars((upcoming ? row.avgMonthCents : row.avgToDateCents) ?? 0)}
        </td>
        <td className="r">
          {(row.avgToDateCents ?? 0) > 0 || row.id === UNCATEGORIZED_ROW ? (
            <AvgDrift cents={row.vsAvgCents ?? 0} reference={row.avgToDateCents ?? 0} />
          ) : null}
        </td>
      </>
    );
  }
  return (
    <>
      {plan}
      <td className="num r" data-label={row.unplanned && !over ? undefined : "Left"}>
        {over ?? (row.unplanned ? null : formatDollars(row.leftCents))}
      </td>
    </>
  );
};

export const PlanGroup = ({
  title,
  rows,
  aside,
  off,
  lumpy = false,
  quiet = false,
  typeOf,
  month,
  view,
  editing,
  readOnly,
  onPlanned,
  onTurnOff,
  unbudgeted = false,
}: {
  title: string;
  rows: PlanRow[];
  aside?: string | null;
  off: string[];
  lumpy?: boolean;
  quiet?: boolean;
  typeOf?: (categoryId: string) => Variability | undefined;
  month: IsoMonth;
  view: PlanComparison;
  editing: boolean;
  readOnly: boolean;
  onPlanned: (categoryId: string, cents: number) => unknown;
  onTurnOff: (categoryId: string) => void;
  unbudgeted?: boolean;
}) => {
  const { today } = useData();
  const noPlan = unbudgeted && readOnly;
  const upcoming = month > monthOf(today);
  const avg = view === "avg";
  const heads: [string, string, string, string] = [
    "Category",
    "Spent",
    avg ? (lumpy ? "" : upcoming ? "Avg month" : "Avg to date") : noPlan ? "" : "Plan",
    avg ? (lumpy ? "" : "Vs avg") : quiet || noPlan ? "" : "Left",
  ];
  const card = (
    <Card
      title={title}
      aside={aside ? <span className="num muted small">{aside}</span> : null}
      flush
    >
      <PlanTable
        label={title}
        heads={heads}
        editing={editing}
        wide={!avg && rows.some((r) => r.rolloverCents !== 0)}
      >
        {rows.map((r) => {
          const figure = avg ? null : r.bar;
          return (
            <tr key={r.id} className={`plan-row ${off.includes(r.id) ? "off" : ""}`}>
              <th scope="row" className="plan-name">
                <span className="plan-icon">
                  <CategoryIcon name={r.name} group={r.group} size={15} />
                </span>
                {r.hidden || r.id === UNCATEGORIZED_ROW ? (
                  <span className="plan-link">{r.name}</span>
                ) : (
                  <CategoryTrend id={r.id} name={r.name} month={month}>
                    <CategoryLink className="plan-link" id={r.id} month={month}>
                      {r.name}
                    </CategoryLink>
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
                    pct={r.avgBar?.fill ?? 0}
                    tone="accent"
                    {...(r.avgBar ? { tick: r.avgBar.tick } : {})}
                  />
                ) : null}
              </td>
              <td className={`num r ${r.spentCents < 0 ? "pos" : ""}`} data-label={heads[1]}>
                {formatNet(r.spentCents)}
              </td>
              <Figures
                row={r}
                quiet={quiet}
                upcoming={upcoming}
                lumpy={lumpy}
                avgLabel={heads[2] ?? ""}
                view={view}
                readOnly={readOnly}
                noPlan={noPlan}
                onPlanned={onPlanned}
              />
              <td className="r">
                {editing && !r.hidden && r.id !== UNCATEGORIZED_ROW ? (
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
