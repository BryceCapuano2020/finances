import type { DuplicatePair, DuplicateSide } from "@finances/core";
import { CornerDownRight } from "lucide-react";
import { memo } from "react";
import { useData } from "../../data.tsx";
import { formatNet } from "../../lib/format.ts";
import { sidesDiffer, sideTitle } from "../../lib/merchant.ts";
import { rowDate } from "../../lib/plaidReview.ts";

const CARRIES: Record<string, string> = {
  category: "Category",
  category_kept: "Bank category stays",
  merchant: "Name",
  date: "Date",
  count_as_spending: "Exclude",
  split: "Split",
  notes: "Notes",
  tags: "Tags",
  reviewed: "Reviewed",
  payback: "Payback",
  transfer: "Transfer",
};

const Side = ({ side, label }: { side: DuplicateSide; label?: string }) => {
  const { today } = useData();
  return (
    <span className="dup-side">
      {label ? <span className="dup-source">{label}</span> : null}
      <span className="dup-name">{sideTitle(side)}</span>
      <span className="dup-date">{rowDate(side.date, today)}</span>
    </span>
  );
};

export const DuplicateRow = memo(
  ({
    pair,
    checked,
    onToggle,
  }: {
    pair: DuplicatePair;
    checked: boolean;
    onToggle: (removeId: string, checked: boolean) => void;
  }) => {
    const differ = sidesDiffer(pair);
    return (
      <li>
        <label className={differ ? "dup-row differ" : "dup-row"}>
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => onToggle(pair.removeId, e.target.checked)}
          />
          <span className="dup-sides">
            {differ ? (
              <>
                <Side side={pair.keep} label="Bank" />
                <Side side={pair.remove} label="Import" />
              </>
            ) : (
              <Side side={pair.keep} />
            )}
            {pair.carries.length ? (
              <span className="dup-carries">
                <CornerDownRight size={12} strokeWidth={2} aria-hidden="true" />
                <span className="sr">Carries over</span>
                {pair.carries.map((field) => (
                  <span key={field}>{CARRIES[field] ?? field}</span>
                ))}
              </span>
            ) : null}
          </span>
          <span className={`num dup-amount${pair.amountCents > 0 ? " pos" : ""}`}>
            {formatNet(-pair.amountCents)}
          </span>
        </label>
      </li>
    );
  },
);
