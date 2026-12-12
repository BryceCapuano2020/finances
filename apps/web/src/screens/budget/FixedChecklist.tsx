import { formatDollars } from "@finances/core";
import { Card } from "../../components/ui.tsx";
import { shortDate } from "../../lib/dates.ts";
import type { ChecklistRow } from "../../lib/fixedChecklist.ts";

export const FixedChecklist = ({ rows }: { rows: ChecklistRow[] }) => {
  if (rows.length === 0) return null;
  return (
    <Card title="Fixed bills">
      <ul className="checklist">
        {rows.map((r) => (
          <li key={r.id}>
            <span className="grow">{r.merchant}</span>
            <span className={`chip ${r.status === "paid" ? "pos" : ""}`}>
              {r.status === "paid" ? "Paid" : "Due"} {shortDate(r.date)}
            </span>
            <span className="num">{formatDollars(r.amountCents)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
};
