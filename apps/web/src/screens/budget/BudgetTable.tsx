import { type BudgetSettings, formatDollars } from "@finances/core";
import { Card, ProgressBar, Scroll } from "../../components/ui.tsx";
import type { BudgetSection } from "../../lib/budget.ts";
import { driftMarker, MAX_CAPS } from "../../lib/budgetView.ts";
import { PlannedCell } from "./PlannedCell.tsx";

export const BudgetTable = ({
  section,
  unplanned,
  flexLeftCents,
  settings,
  drifts,
  suggestions,
  onPlanned,
  onToggleCap,
}: {
  section: BudgetSection;
  unplanned: boolean;
  flexLeftCents?: number | undefined;
  settings: BudgetSettings;
  drifts: Map<string, number | null>;
  suggestions: Map<string, number>;
  onPlanned: (categoryId: string, cents: number) => void;
  onToggleCap: (categoryId: string) => void;
}) => (
  <Card
    title={section.label}
    aside={
      <span className="num muted small">
        {flexLeftCents === undefined ? null : (
          <span className={flexLeftCents < 0 ? "neg" : ""} data-testid="flex-left">
            Flex left {formatDollars(flexLeftCents)}{" "}
          </span>
        )}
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
          <col className="c-drift" />
          <col className="c-money" />
          <col className="c-cap" />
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
              Rollover
            </th>
            <th scope="col" className="r">
              Spent
            </th>
            <th scope="col" className="drift">
              Versus usual
            </th>
            <th scope="col" className="r">
              Left
            </th>
            <th scope="col">
              <span className="sr">Cap</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {section.rows.map((r) => {
            const id = r.category.id;
            const capped = settings.cappedCategoryIds.includes(id);
            const over = capped && r.availableCents < 0;
            const suggestion = suggestions.get(id);
            return (
              <tr key={id} className={capped ? "capped" : ""}>
                <th scope="row">{r.category.name}</th>
                <td className="bar-cell">
                  <ProgressBar pct={r.pct} tone={capped ? r.tone : "plain"} />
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
                <td className="num r muted rollover">
                  {r.rolloverCents === 0 ? "" : formatDollars(r.rolloverCents)}
                </td>
                <td className="num r spent">{formatDollars(r.spentCents)}</td>
                <td className="muted small drift">{driftMarker(drifts.get(id) ?? null)}</td>
                <td className={`num r left ${over ? "neg" : ""}`}>
                  {unplanned ? "" : formatDollars(r.availableCents)}
                </td>
                <td className="r cap">
                  <button
                    type="button"
                    className="btn ghost cap-btn"
                    aria-pressed={capped}
                    aria-label={`${capped ? "Remove cap on" : "Cap"} ${r.category.name}`}
                    disabled={!capped && settings.cappedCategoryIds.length >= MAX_CAPS}
                    onClick={() => onToggleCap(id)}
                  >
                    {capped ? "Capped" : "Cap"}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Scroll>
  </Card>
);
