import { headlineFigures } from "@finances/core";
import { Check } from "lucide-react";
import { useMemo } from "react";
import { useData } from "../../data.tsx";
import { formatNet } from "../../lib/format.ts";
import { coreSnapshot } from "../../lib/merchant.ts";

// Own component so the spent figure is only derived once the queue is empty, not on every edit.
export const Done = ({ reviewed }: { reviewed: number }) => {
  const { snapshot, today, historyFrom } = useData();
  const spent = useMemo(
    () => headlineFigures(coreSnapshot(snapshot), today, historyFrom).spentCents,
    [snapshot, today, historyFrom],
  );
  return (
    <div className="rv-card rv-done" tabIndex={-1}>
      <Check size={20} strokeWidth={1.75} aria-hidden="true" />
      <div className="rv-fig">
        <span className="label">Reviewed</span>
        <span className="num value">{reviewed}</span>
      </div>
      <div className="rv-fig">
        <span className="label">Spent</span>
        <span className="num value">{formatNet(spent)}</span>
      </div>
    </div>
  );
};
