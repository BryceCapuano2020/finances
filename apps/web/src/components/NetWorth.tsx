import { formatBalance, formatDollars } from "../lib/format.ts";

const Figure = ({ label, cents }: { label: string; cents: number | null }) => (
  <div>
    <div className="worth-label">{label}</div>
    <div className="worth-v">{cents === null ? "-" : formatBalance(cents)}</div>
  </div>
);

export const signedChange = (cents: number): string =>
  `${cents > 0 ? "+" : "-"}${formatDollars(cents)}`;

export const NetWorth = ({
  now,
  after,
  difference,
}: {
  now: number;
  after: number | null;
  difference: number | null;
}) => (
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
