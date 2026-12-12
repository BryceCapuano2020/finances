import { formatCents, type Transaction } from "@finances/core";
import { shortDate } from "../../lib/dates.ts";
import { Key } from "./Card.tsx";

export const Candidates = ({
  list,
  suggestedId,
  onPick,
  onNone,
}: {
  list: Transaction[];
  suggestedId: string | undefined;
  onPick: (index: number) => void;
  onNone: () => void;
}) => (
  <div className="rv-card rv-candidates" role="dialog" aria-label="Link payback">
    <ul>
      {list.map((t, i) => (
        <li key={t.id}>
          <button
            type="button"
            className={t.id === suggestedId ? "rv-queue-row on" : "rv-queue-row"}
            onClick={() => onPick(i)}
          >
            <Key>{String(i + 1)}</Key>
            <span className="rv-name">{t.merchant}</span>
            <span className="muted small">{shortDate(t.date)}</span>
            <span className="num rv-amount">{formatCents(Math.abs(t.amountCents))}</span>
          </button>
        </li>
      ))}
    </ul>
    <button type="button" className="rv-action" onClick={onNone}>
      <Key>N</Key>
      No match
    </button>
  </div>
);
