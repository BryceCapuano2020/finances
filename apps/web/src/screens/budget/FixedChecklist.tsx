import type { BillRowView, IsoMonth } from "@finances/core";
import { BillLink } from "../../components/BillLink.tsx";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { CategoryLink } from "../../components/CategoryLink.tsx";
import { Card } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { shortDate } from "../../lib/dates.ts";
import { formatDollars, formatNet } from "../../lib/format.ts";
import type { PlanRow } from "../../lib/planView.ts";
import { BillStatus } from "./BillStatus.tsx";
import { MarkedBillRow } from "./MarkedBillRow.tsx";
import { PlanCell } from "./PlanCell.tsx";
import { PlanTable } from "./PlanTable.tsx";
import { Switch } from "./Switch.tsx";

export const FixedChecklist = ({
  figures,
  rows,
  bills,
  month,
  readOnly,
  editing,
  off,
  onPlanned,
  onAmount,
  onTurnOff,
}: {
  figures: { paidCents: number; totalCents: number };
  rows: PlanRow[];
  bills: BillRowView[];
  month: IsoMonth;
  readOnly: boolean;
  editing: boolean;
  off: string[];
  onPlanned: (categoryId: string, cents: number) => unknown;
  onAmount: (entryId: string, cents: number) => unknown;
  onTurnOff: (categoryId: string) => void;
}) => {
  const { snapshot } = useData();
  const marked = bills.filter((b) => b.marked);
  if (rows.length + marked.length === 0) return null;
  const billOf = (id: string) => bills.find((b) => !b.marked && b.categoryId === id);
  const dueOf = (r: PlanRow) => billOf(r.id)?.dueDate ?? "9";
  const byDue = (a: { due: string; name: string }, b: { due: string; name: string }) =>
    a.due.localeCompare(b.due) || a.name.localeCompare(b.name);
  const groupOf = (id: string) => snapshot.categories.find((c) => c.id === id)?.group ?? "";
  return (
    <Card
      title="Bills"
      aside={
        <span className="num muted small">
          {formatDollars(figures.paidCents)} of {formatDollars(figures.totalCents)} paid
        </span>
      }
      flush
    >
      <PlanTable label="Bills" heads={["Name", "Due", "Amount", "Status"]} editing={editing}>
        {[
          ...rows.map((r) => ({ due: dueOf(r), name: r.name, row: r, bill: undefined })),
          ...marked.map((b) => ({ due: b.dueDate, name: b.name, row: undefined, bill: b })),
        ]
          .sort(byDue)
          .map(({ row: r, bill: own }) => {
            if (!r)
              return own ? (
                <MarkedBillRow
                  key={own.id}
                  bill={own}
                  group={groupOf(own.categoryId)}
                  month={month}
                />
              ) : null;
            const bill = billOf(r.id);
            const priced = r.editPlanCents > 0 ? bill?.entry : null;
            return (
              <tr key={r.id} className={`plan-row plan-bill ${off.includes(r.id) ? "off" : ""}`}>
                <th scope="row" className="plan-name">
                  <span className="plan-icon">
                    <CategoryIcon name={r.name} group={r.group} size={15} />
                  </span>
                  {bill ? (
                    <BillLink className="plan-link" id={r.id} month={month}>
                      {r.name}
                    </BillLink>
                  ) : (
                    <CategoryLink className="plan-link" id={r.id} month={month}>
                      {r.name}
                    </CategoryLink>
                  )}
                </th>
                <td />
                <td className="num r muted">{bill ? shortDate(bill.dueDate) : null}</td>
                <td className="num r" data-label="Amount">
                  {!bill && r.planCents === 0 && r.spentCents !== 0 ? (
                    <>
                      <span className="plan-static">{formatNet(r.spentCents)}</span>{" "}
                      {readOnly ? null : (
                        <PlanCell
                          name={r.name}
                          cents={r.editPlanCents}
                          onSave={(cents) => onPlanned(r.id, cents)}
                        />
                      )}
                    </>
                  ) : (
                    <PlanCell
                      name={r.name}
                      cents={priced?.amountCents ?? r.editPlanCents}
                      shownCents={bill ? bill.shownCents : r.planCents}
                      readOnly={readOnly}
                      onSave={(cents) =>
                        priced && cents > 0 ? onAmount(priced.id, cents) : onPlanned(r.id, cents)
                      }
                      onUndo={(saved) =>
                        priced && saved > 0
                          ? onAmount(priced.id, priced.amountCents)
                          : onPlanned(r.id, r.editPlanCents)
                      }
                    />
                  )}
                </td>
                <td className="r">
                  <BillStatus bill={bill} />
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
            );
          })}
      </PlanTable>
    </Card>
  );
};
