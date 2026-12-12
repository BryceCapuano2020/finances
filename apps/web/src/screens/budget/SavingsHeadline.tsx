import {
  type BudgetSettings,
  formatDollars,
  formatPercent,
  type IsoMonth,
  monthSummary,
  type Snapshot,
} from "@finances/core";
import { ProgressBar } from "../../components/ui.tsx";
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
  const p = monthSummary(snapshot, month);
  const target = settings.savingsTargetCents;
  const pct = target > 0 ? p.savedCents / target : 0;
  return (
    <section className="savings" aria-label="Savings">
      <div className="tiles">
        <div className="tile">
          <div className="label">Saved</div>
          <div className="num value">{formatDollars(p.savedCents)}</div>
        </div>
        <div className="tile">
          <div className="label">Target</div>
          <div className="num value">
            <PlannedCell name="savings target" cents={target} onSave={onTarget} />
          </div>
        </div>
        <div className="tile">
          <div className="label">Savings rate</div>
          <div className="num value">{formatPercent(p.savingsRate)}</div>
        </div>
      </div>
      <ProgressBar pct={pct} tone={pct >= 1 ? "good" : "plain"} />
    </section>
  );
};
