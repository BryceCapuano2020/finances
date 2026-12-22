import type { Transaction } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { normalizePayee, type ScheduleEntry } from "../schedule/index.ts";

type Charge = Pick<
  Transaction,
  "merchant" | "sourceMerchant" | "categoryId" | "accountId" | "amountCents" | "date"
>;

export const entryFor = (
  entries: ScheduleEntry[],
  charge: Pick<Charge, "merchant" | "sourceMerchant" | "categoryId" | "amountCents">,
): ScheduleEntry | undefined => {
  const names = new Set([sourceMerchantOf(charge), charge.merchant].map(normalizePayee));
  const paid = entries.filter(
    (e) =>
      Math.sign(e.amountCents) === Math.sign(charge.amountCents) &&
      e.payees.some((p) => names.has(normalizePayee(p))),
  );
  return paid.find((e) => e.categoryId === charge.categoryId) ?? paid[0];
};

const newBill = (charge: Charge): ScheduleEntry => {
  const source = sourceMerchantOf(charge);
  return {
    id: `manual:${normalizePayee(source)}:${charge.date}`,
    kind: "bill",
    name: charge.merchant,
    payees: [...new Set([source, charge.merchant])],
    categoryId: charge.categoryId,
    accountId: charge.accountId,
    amountCents: charge.amountCents,
    amountVaries: false,
    cadence: { every: "month", interval: 1, day: Number(charge.date.slice(8)) },
    anchor: charge.date,
    endsOn: null,
    state: "confirmed",
    strength: null,
    dismissedEdits: [],
  };
};

const confirmed = (entry: ScheduleEntry): ScheduleEntry => ({
  ...entry,
  state: "confirmed",
  strength: null,
  endsOn: null,
});

const dismissed = (entry: ScheduleEntry): ScheduleEntry => ({ ...entry, state: "dismissed" });

/** The entries that change when a charge or a shown bill starts or stops being a bill. */
export const billMarks = (
  entries: ScheduleEntry[],
  { charge, billId }: { charge?: Charge; billId?: string },
  isBill: boolean,
): ScheduleEntry[] => {
  const mark = isBill ? confirmed : dismissed;
  if (billId) {
    const bills = entries.filter((e) => e.kind !== "paycheck");
    const named = bills.filter((e) => e.id === billId);
    const filed = bills.filter(
      (e) => e.categoryId === billId && (isBill || e.state !== "dismissed"),
    );
    return (named.length > 0 ? named : filed).map(mark);
  }
  if (!charge) return [];
  const known = entryFor(entries, charge);
  if (known) return [mark(known)];
  const spendable = charge.amountCents < 0 && charge.categoryId !== null;
  return isBill && spendable ? [newBill(charge)] : [];
};

export const withEntries = <S extends { schedule?: ScheduleEntry[] }>(
  snapshot: S,
  changed: ScheduleEntry[],
): S => {
  const byId = new Map(changed.map((e) => [e.id, e]));
  const kept = (snapshot.schedule ?? []).map((e) => {
    const next = byId.get(e.id);
    byId.delete(e.id);
    return next ?? e;
  });
  return { ...snapshot, schedule: [...kept, ...byId.values()] };
};
