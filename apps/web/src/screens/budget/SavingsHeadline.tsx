import {
  type BudgetSettings,
  formatDollars,
  formatPercent,
  type IsoMonth,
  type Snapshot,
  savingsProgress,
} from "@finances/core";
import { Bar } from "../../components/ui.tsx";
import { PlannedCell } from "./PlannedCell.tsx";

export const SavingsHeadline = ({
  snapshot,
  month,
  settings,
  onTarget,
}: {
  snapshot: Snapshot;
  month: IsoMonth;
  settings: BudgetSettings;
  onTarget: (cents: number) => void;
}) => {
  const p = savingsProgress(snapshot, month, settings);
  const pct = p.targetCents > 0 ? p.savedCents / p.targetCents : 0;
  return (
    <section className="savings" aria-label="Savings">
      <div className="label">Saved this month</div>
      <div className="savings-line">
        <span className="num value">{formatDollars(p.savedCents)}</span>
        <span className="muted">
          of a
          <PlannedCell name="savings target" cents={p.targetCents} onSave={onTarget} />
          target
        </span>
        <span className="num muted small">
          Savings rate {p.rate === null ? "-" : formatPercent(p.rate)}
        </span>
      </div>
      <Bar pct={pct} tone={pct >= 1 ? "good" : "plain"} />
    </section>
  );
};
