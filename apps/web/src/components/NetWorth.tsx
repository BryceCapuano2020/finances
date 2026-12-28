import { differenceCents } from "@finances/core";
import type { ReactNode } from "react";
import { formatBalance, formatDollars, viewOptions } from "../lib/format.ts";

export const Figure = ({
  label,
  cents,
  children,
}: {
  label: string;
  cents: number | null;
  children?: ReactNode;
}) => (
  <div>
    <div className="worth-label">{label}</div>
    <div className="worth-v">
      {cents === null ? "-" : formatBalance(cents)} {children}
    </div>
  </div>
);

export const signedChange = (cents: number): string =>
  `${cents > 0 ? "+" : "-"}${formatDollars(cents)}`;

export const shownChange = (now: number, after: number | null): number | null =>
  after === null ? null : differenceCents(after, now, viewOptions().whole);

export const NetWorth = ({ now, after }: { now: number; after: number | null }) => {
  const difference = shownChange(now, after);
  return (
    <section className="worth" aria-label="Net worth">
      <b>Net worth</b>
      <Figure label="Now" cents={now} />
      <Figure label="After" cents={after} />
      {difference ? (
        <div>
          <div className="worth-label">Change</div>
          <div className={difference > 0 ? "worth-v pos" : "worth-v caution"}>
            {signedChange(difference)}
          </div>
        </div>
      ) : null}
    </section>
  );
};
