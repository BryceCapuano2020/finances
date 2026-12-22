import type { Cents, IsoDate, NetWorthPoint, ShownLeg, ShownTransfer } from "../domain.ts";

const oneSided = (
  { out, into }: ShownTransfer,
  start: IsoDate,
  leftOut: ReadonlySet<string>,
): Cents => {
  const outside = (leg: ShownLeg) => leg.since > start || leftOut.has(leg.accountId);
  const counted = (leg: ShownLeg) => leg.shown > start && !leftOut.has(leg.accountId);
  if (!outside(out) && !outside(into))
    return out.date <= start && into.date > start && !counted(out) && counted(into)
      ? into.cents
      : 0;
  if (counted(out) === counted(into)) return 0;
  return counted(out) ? out.cents : into.cents;
};

export const oneSidedCents = (points: NetWorthPoint[], leftOut: ReadonlySet<string>): Cents => {
  const start = points[0]?.date ?? "";
  return (points.at(-1)?.transfers ?? []).reduce(
    (cents, transfer) => cents + oneSided(transfer, start, leftOut),
    0,
  );
};
