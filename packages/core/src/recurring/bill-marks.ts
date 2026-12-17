import { billStreams } from "../budget/bill-schedule.ts";
import type { IsoDate, RecurringStream, Snapshot, Transaction } from "../domain.ts";
import { chargeStream, chargeStreamKey } from "./index.ts";

const INFERRED = "inferred-";

export const isInferred = (stream: Pick<RecurringStream, "id">): boolean =>
  stream.id.startsWith(INFERRED);

const ofBill = (billId: string) => (s: RecurringStream) =>
  s.id === billId || s.categoryId === billId;

export const billStreamsFor = (
  snapshot: Snapshot,
  today: IsoDate,
  billId: string,
  isBill: boolean,
): RecurringStream[] =>
  isBill
    ? snapshot.recurring.filter((s) => s.rejected && ofBill(billId)(s))
    : billStreams(snapshot, today).filter(ofBill(billId));

const mark = (stream: RecurringStream, isBill: boolean): RecurringStream | null => {
  const { rejected: _r, confirmed: _c, ...rest } = stream;
  if (isBill) return isInferred(stream) ? null : { ...rest, confirmed: true };
  return { ...rest, rejected: true };
};

export const withBillMark = <S extends Pick<Snapshot, "recurring">>(
  snapshot: S,
  streams: RecurringStream[],
  isBill: boolean,
): S => {
  const marked = new Map(streams.map((s) => [s.id, mark(s, isBill)]));
  const kept = snapshot.recurring.flatMap((s) => {
    if (!marked.has(s.id)) return [s];
    const next = marked.get(s.id);
    marked.delete(s.id);
    return next ? [next] : [];
  });
  const added = [...marked.values()].filter((s): s is RecurringStream => s !== null);
  return { ...snapshot, recurring: [...kept, ...added] };
};

export const streamsToMark = (
  snapshot: Snapshot,
  today: IsoDate,
  target: { charge?: Transaction; billId?: string },
  isBill: boolean,
): RecurringStream[] => {
  const { charge, billId } = target;
  if (billId) return billStreamsFor(snapshot, today, billId, isBill);
  if (!charge) return [];
  const known = snapshot.recurring.find((s) => s.id === chargeStreamKey(charge));
  const made = isBill ? chargeStream(charge, today) : null;
  return known ? [known] : made ? [made] : [];
};
