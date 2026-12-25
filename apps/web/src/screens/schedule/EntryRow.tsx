import type { ProposedEdit, ScheduleRow } from "@finances/core";
import { PER_YEAR } from "@finances/views/schedule-text";
import { Pencil } from "lucide-react";
import { Button } from "../../components/Button.tsx";
import { Chip, type ChipTone } from "../../components/Chip.tsx";
import { FitText } from "../../components/FitText.tsx";
import { useData } from "../../data.tsx";
import { usePhone } from "../../hooks/usePhone.ts";
import { formatDollars } from "../../lib/format.ts";
import {
  amountText,
  cadenceText,
  dateText,
  editText,
  problemText,
} from "../../lib/scheduleText.ts";
import { MerchantLogo } from "../transactions/MerchantLogo.tsx";

export interface RowActions {
  busy: boolean;
  onOpen: (id: string) => void;
  onConfirm: (row: ScheduleRow) => void;
  onEnd: (row: ScheduleRow) => void;
  onAccept: (row: ScheduleRow, edit: ProposedEdit) => void;
  onDismiss: (row: ScheduleRow, edit: ProposedEdit) => void;
}

const STATUS: Record<NonNullable<ScheduleRow["status"]>, [string, ChipTone]> = {
  paid: ["Paid", "pos"],
  "part-paid": ["Part paid", "caution"],
  due: ["Due", "neutral"],
  late: ["Late", "caution"],
  ended: ["Ended", "neutral"],
};

const statusOf = ({ entry, status, problem }: ScheduleRow): [string, ChipTone] | null => {
  if (status === "ended") return STATUS.ended;
  if (status === "late" && !problem) return STATUS.late;
  if (entry.state === "suggested") return ["Suggested", "accent"];
  if (problem || !status) return null;
  return entry.kind === "paycheck" && status === "paid" ? ["Received", "pos"] : STATUS[status];
};

const offerName: Record<ProposedEdit["reason"], string> = {
  amount: "new price",
  ended: "end",
  payee: "new name",
};

export const EntryRow = ({
  row,
  cost,
  actions,
}: {
  row: ScheduleRow;
  cost: number | undefined;
  actions: RowActions;
}) => {
  const { snapshot, today } = useData();
  const phone = usePhone();
  const { entry, title, edits } = row;
  const category = snapshot.categories.find((c) => c.id === entry.categoryId);
  const problem = problemText(row, today);
  const status = statusOf(row);
  const suggested = entry.state === "suggested" && row.status !== "ended";
  const quiet = row.problem?.type === "quiet";
  const edit = (
    <button
      type="button"
      className={phone ? "sched-edit sched-pencil" : "btn sched-edit"}
      aria-label={`Edit ${title}`}
      onClick={() => actions.onOpen(entry.id)}
    >
      {phone ? <Pencil size={14} strokeWidth={2} aria-hidden="true" /> : "Edit"}
    </button>
  );

  return (
    <li className="sched-item" data-entry={entry.id}>
      <div className="sched-row">
        <span className="sched-logo">
          <MerchantLogo name={title} url={row.logoUrl ?? undefined} category={category} />
        </span>
        <div className="sched-who">
          <span className="sched-name">{title}</span>
          <span className={problem ? "sched-sub caution" : "sched-sub"}>
            {problem ?? cadenceText(row, today)}
          </span>
        </div>
        <div className="sched-money">
          <FitText
            className={`num sched-amount${entry.amountCents > 0 ? " pos" : ""}`}
            text={amountText(row)}
          />
          {cost === undefined ? null : (
            <span className="sched-yearly" data-yearly>
              {PER_YEAR} <span className="num">{formatDollars(cost)}</span>
            </span>
          )}
        </div>
        <span className="num sched-date">{dateText(row, today)}</span>
        <span className="sched-status">
          {status ? <Chip tone={status[1]}>{status[0]}</Chip> : null}
          {phone ? edit : null}
        </span>
        <div className="sched-acts">
          {quiet ? (
            <Button
              aria-label={`Ended, ${title}`}
              disabled={actions.busy}
              onClick={() => actions.onEnd(row)}
            >
              Ended
            </Button>
          ) : null}
          {phone ? null : edit}
          {suggested ? (
            <Button
              aria-label={`Confirm ${title}`}
              disabled={actions.busy}
              onClick={() => actions.onConfirm(row)}
            >
              Confirm
            </Button>
          ) : null}
        </div>
      </div>
      {edits.map((offer) => (
        <div className="sched-offer" key={offer.reason}>
          <span>{editText(offer, today)}</span>
          <Button
            aria-label={`Accept ${offerName[offer.reason]} for ${title}`}
            disabled={actions.busy}
            onClick={() => actions.onAccept(row, offer)}
          >
            Accept
          </Button>
          <Button
            aria-label={`Dismiss ${offerName[offer.reason]} for ${title}`}
            disabled={actions.busy}
            onClick={() => actions.onDismiss(row, offer)}
          >
            Dismiss
          </Button>
        </div>
      ))}
    </li>
  );
};
