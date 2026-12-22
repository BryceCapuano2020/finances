import { type BillCard, type BillCardRow, type IsoMonth, monthOf } from "@finances/core";
import { ChevronRight } from "lucide-react";
import { BillLink } from "../../components/BillLink.tsx";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { CategoryLink } from "../../components/CategoryLink.tsx";
import { Card } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { shortDate } from "../../lib/dates.ts";
import { formatDollars, formatNet } from "../../lib/format.ts";
import { BillStatus } from "./BillStatus.tsx";
import { EditCell } from "./EditCell.tsx";
import { MarkedBillRow } from "./MarkedBillRow.tsx";
import { PlanTable } from "./PlanTable.tsx";
import { Switch } from "./Switch.tsx";

export const FixedChecklist = ({
  card,
  month,
  readOnly,
  editing,
  off,
  onPlanned,
  onAmount,
  onTurnOff,
}: {
  card: BillCard;
  month: IsoMonth;
  readOnly: boolean;
  editing: boolean;
  off: string[];
  onPlanned: (categoryId: string, cents: number) => unknown;
  onAmount: (entryId: string, cents: number) => unknown;
  onTurnOff: (categoryId: string) => void;
}) => {
  const { snapshot } = useData();
  if (card.rows.length === 0) return null;
  const known = (id: string) => snapshot.categories.find((c) => c.id === id);
  const groupOf = (id: string) => known(id)?.group ?? "";
  const amountCell = ({ edit, label, amountCents, spentCents, kind }: BillCardRow) => {
    const unplanned =
      edit?.kind === "plan" && kind !== "bill" && edit.lineCents === 0 && spentCents !== 0;
    if (!edit || (unplanned && readOnly))
      return (
        <span className="plan-static num">
          {unplanned ? formatNet(spentCents) : formatDollars(amountCents)}
        </span>
      );
    const cell = (
      <EditCell
        edit={edit}
        name={label}
        shownCents={unplanned ? 0 : amountCents}
        readOnly={readOnly}
        onPlanned={onPlanned}
        onAmount={onAmount}
      />
    );
    if (!unplanned) return cell;
    return (
      <>
        <span className="plan-static">{formatNet(spentCents)}</span> {cell}
      </>
    );
  };
  return (
    <Card
      title="Bills"
      aside={
        <>
          <span className="num muted small">
            {formatDollars(card.paidCents)} of {formatDollars(card.totalCents)} paid
          </span>
          <a className="btn ghost" href="#/budget/schedule">
            Bills and paychecks
            <ChevronRight size={14} strokeWidth={2} aria-hidden="true" />
          </a>
        </>
      }
      flush
    >
      <PlanTable label="Bills" heads={["Name", "Due", "Amount", "Status"]} editing={editing}>
        {card.rows.map((r) => {
          const { bill, categoryId: id, name } = r;
          const billMonth = bill ? monthOf(bill.dueDate) : month;
          if (bill?.marked)
            return (
              <MarkedBillRow
                key={r.key}
                bill={bill}
                group={groupOf(id)}
                month={billMonth}
                amount={amountCell(r)}
              />
            );
          return (
            <tr key={r.key} className={`plan-row plan-bill ${off.includes(id) ? "off" : ""}`}>
              <th scope="row" className="plan-name">
                <span className="plan-icon">
                  <CategoryIcon name={name} group={groupOf(id)} size={15} />
                </span>
                {!known(id) && !bill ? (
                  name
                ) : bill ? (
                  <BillLink className="plan-link" id={id} month={billMonth}>
                    {name}
                  </BillLink>
                ) : (
                  <CategoryLink className="plan-link" id={id} month={month}>
                    {name}
                  </CategoryLink>
                )}
              </th>
              <td />
              <td className="num r muted">{bill ? shortDate(bill.dueDate) : null}</td>
              <td className="num r" data-label="Amount">
                {amountCell(r)}
              </td>
              <td className="r">
                <BillStatus bill={bill} />
              </td>
              <td className="r">
                {editing && !bill?.carried ? (
                  <Switch
                    label={`Include ${name}`}
                    checked={!off.includes(id)}
                    onChange={() => onTurnOff(id)}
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
