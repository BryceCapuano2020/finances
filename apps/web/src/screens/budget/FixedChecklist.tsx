import { billShownCents, type IsoMonth } from "@finances/core";
import { Check, Clock } from "lucide-react";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { CategoryLink } from "../../components/CategoryLink.tsx";
import { Card } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { shortDate } from "../../lib/dates.ts";
import { billStatus, type ChecklistRow } from "../../lib/fixedChecklist.ts";
import { formatDollars } from "../../lib/format.ts";
import { PlanCell } from "./PlanCell.tsx";
import { PlanTable } from "./PlanTable.tsx";
import { Switch } from "./Switch.tsx";

export const FixedChecklist = ({
  rows,
  month,
  readOnly,
  editing,
  off,
  paidCents,
  totalCents,
  onPlanned,
  onTurnOff,
}: {
  rows: ChecklistRow[];
  month: IsoMonth;
  readOnly: boolean;
  editing: boolean;
  off: string[];
  paidCents: number;
  totalCents: number;
  onPlanned: (categoryId: string, cents: number) => void;
  onTurnOff: (categoryId: string) => void;
}) => {
  const { today } = useData();
  const status = (r: ChecklistRow) => billStatus(r, today);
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
          <tr key={r.id} className={`plan-row plan-bill ${off.includes(r.id) ? "off" : ""}`}>
            <th scope="row" className="plan-name">
              <span className="plan-icon">
                <CategoryIcon name={r.name} group={r.group} size={15} />
              </span>
              <CategoryLink className="plan-link" id={r.id} month={month}>
                {r.name}
              </CategoryLink>
            </th>
            <td />
            <td className="num r muted">{r.date ? shortDate(r.date) : null}</td>
            <td className="num r" data-label="Amount">
              <PlanCell
                name={r.name}
                cents={r.plannedCents}
                shownCents={billShownCents(r)}
                readOnly={readOnly}
                onSave={(cents) => onPlanned(r.id, cents)}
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
                  checked={!off.includes(r.id)}
                  onChange={() => onTurnOff(r.id)}
                />
              ) : null}
            </td>
          </tr>
        ))}
      </PlanTable>
    </Card>
  );
};
