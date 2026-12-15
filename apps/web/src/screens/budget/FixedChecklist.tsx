import type { BillRowView, BillsView, Category, IsoMonth } from "@finances/core";
import { Check, Clock } from "lucide-react";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { CategoryLink } from "../../components/CategoryLink.tsx";
import { Card } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { shortDate } from "../../lib/dates.ts";
import { formatDollars } from "../../lib/format.ts";
import { PlanCell } from "./PlanCell.tsx";
import { PlanTable } from "./PlanTable.tsx";
import { Switch } from "./Switch.tsx";

export const FixedChecklist = ({
  bills,
  categories,
  month,
  readOnly,
  editing,
  off,
  onPlanned,
  onTurnOff,
}: {
  bills: BillsView & { totalCents: number };
  categories: Category[];
  month: IsoMonth;
  readOnly: boolean;
  editing: boolean;
  off: string[];
  onPlanned: (categoryId: string, cents: number) => void;
  onTurnOff: (categoryId: string) => void;
}) => {
  const { today } = useData();
  const groupOf = (id: string) => categories.find((c) => c.id === id)?.group ?? "";
  const status = (r: BillRowView) => (r.paid ? "paid" : r.dueDate < today ? "late" : null);
  const { rows } = bills;
  if (rows.length === 0) return null;
  return (
    <Card
      title="Bills"
      aside={
        <span className="num muted small">
          {formatDollars(bills.paidCents)} of {formatDollars(bills.totalCents)} paid
        </span>
      }
      flush
    >
      <PlanTable label="Bills" heads={["Name", "Due", "Amount", "Status"]} editing={editing}>
        {rows.map((r) => (
          <tr
            key={r.categoryId}
            className={`plan-row plan-bill ${off.includes(r.categoryId) ? "off" : ""}`}
          >
            <th scope="row" className="plan-name">
              <span className="plan-icon">
                <CategoryIcon name={r.name} group={groupOf(r.categoryId)} size={15} />
              </span>
              <CategoryLink className="plan-link" id={r.categoryId} month={month}>
                {r.name}
              </CategoryLink>
            </th>
            <td />
            <td className="num r muted">{shortDate(r.dueDate)}</td>
            <td className="num r" data-label="Amount">
              <PlanCell
                name={r.name}
                cents={r.editPlanCents}
                shownCents={r.shownCents}
                readOnly={readOnly}
                onSave={(cents) => onPlanned(r.categoryId, cents)}
              />
            </td>
            <td className="r">
              {status(r) === "paid" ? (
                <span className="bill-paid pos">
                  <Check size={16} strokeWidth={2} aria-hidden="true" />
                  <span className="sr">Paid</span>
                </span>
              ) : status(r) === "late" ? (
                <span className="bill-late">
                  <Clock size={14} strokeWidth={2} aria-hidden="true" />
                  Late
                </span>
              ) : null}
            </td>
            <td className="r">
              {editing ? (
                <Switch
                  label={`Include ${r.name}`}
                  checked={!off.includes(r.categoryId)}
                  onChange={() => onTurnOff(r.categoryId)}
                />
              ) : null}
            </td>
          </tr>
        ))}
      </PlanTable>
    </Card>
  );
};
