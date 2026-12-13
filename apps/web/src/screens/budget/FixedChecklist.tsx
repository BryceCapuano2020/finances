import { formatDollars } from "@finances/core";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { TransactionLink } from "../../components/TransactionLink.tsx";
import { Card } from "../../components/ui.tsx";
import { shortDate } from "../../lib/dates.ts";
import type { ChecklistRow } from "../../lib/fixedChecklist.ts";
import { dueLabel } from "../../lib/planView.ts";
import { PlanTable } from "./PlanTable.tsx";
import { Switch } from "./Switch.tsx";

export const FixedChecklist = ({
  rows,
  today,
  editing,
  paidCents,
  totalCents,
  onTurnOff,
}: {
  rows: ChecklistRow[];
  today: string;
  editing: boolean;
  paidCents: number;
  totalCents: number;
  onTurnOff: (categoryId: string) => void;
}) => {
  if (rows.length === 0) return null;
  return (
    <Card
      title="Bills"
      aside={
        <span className="num muted small">
          {formatDollars(paidCents)} of {formatDollars(totalCents)} paid
        </span>
      }
      flush
    >
      <PlanTable label="Bills" heads={["Name", "Due", "Amount", "Status"]} editing={editing}>
        {rows.map((r) => (
          <tr key={r.id} className={`plan-row plan-bill ${editing ? "editing" : ""}`}>
            <th scope="row" className="plan-name">
              <span className="plan-icon">
                <CategoryIcon name={r.name} group={r.group} size={15} />
              </span>
              {r.transactionId ? (
                <TransactionLink id={r.transactionId}>{r.name}</TransactionLink>
              ) : (
                r.name
              )}
            </th>
            <td />
            <td className="num r muted">{shortDate(r.date)}</td>
            <td className="num r">{formatDollars(r.amountCents)}</td>
            <td className="r">
              {r.status === "paid" ? (
                <span className="chip pos">Paid</span>
              ) : (
                <span className="muted small">{dueLabel(r.date, today)}</span>
              )}
            </td>
            {editing ? (
              <td className="r">
                {r.categoryId ? (
                  <Switch
                    label={`Include ${r.name}`}
                    checked
                    onChange={() => r.categoryId && onTurnOff(r.categoryId)}
                  />
                ) : null}
              </td>
            ) : null}
          </tr>
        ))}
      </PlanTable>
    </Card>
  );
};
