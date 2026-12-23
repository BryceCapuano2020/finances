import type { Cents, IsoDate } from "../domain.ts";

export type MonthDay = number | "last";

export type Cadence =
  | { every: "week"; interval: 1 | 2 | 4 }
  | { every: "month"; interval: 1 | 2 | 3 | 6 | 12; day: MonthDay }
  | { every: "half-month"; days: [MonthDay, MonthDay] }
  | { every: "unknown" };

export interface ScheduleEntry {
  id: string;
  kind: "paycheck" | "bill" | "subscription";
  name: string;
  payees: string[];
  categoryId: string | null;
  accountId: string | null;
  /** Signed like its transactions: money out is negative. */
  amountCents: Cents;
  amountVaries: boolean;
  amountFrom: IsoDate | null;
  cadence: Cadence;
  anchor: IsoDate;
  countsFrom?: IsoDate | null;
  endsOn: IsoDate | null;
  state: "suggested" | "confirmed" | "dismissed";
  strength: "strong" | "weak" | null;
  dismissedEdits: DismissedEdit[];
}

export type DismissedEdit =
  | { reason: "amount"; value: Cents }
  | { reason: "ended"; value: IsoDate }
  | { reason: "payee"; value: string };

/** `expectedCents` and `paidCents` are sizes; `kind` says which way the money goes. */
export interface Due {
  entryId: string;
  kind: ScheduleEntry["kind"];
  dueOn: IsoDate;
  expectedCents: Cents;
  paidCents: Cents;
  status: "paid" | "part-paid" | "due" | "late";
  payments: { transactionId: string; cents: Cents }[];
  cleared?: true;
}

export type ProposedEdit =
  | { entryId: string; reason: "amount"; amountCents: Cents; since: IsoDate }
  | { entryId: string; reason: "ended"; endsOn: IsoDate }
  | { entryId: string; reason: "payee"; payee: string };
