import {
  type CadenceChoice,
  cadenceFrom,
  choiceOf,
  type IsoDate,
  type MonthDay,
  type ScheduleEntry,
  type ScheduleInput,
  type ScheduleRow,
  secondDayOf,
  signedFor,
} from "@finances/core";
import { centsToInput, dollarsToCents, groupMoney, parsePlanned } from "./bill-money-input.ts";

export interface Draft {
  kind: ScheduleEntry["kind"];
  name: string;
  amount: string;
  varies: boolean;
  choice: CadenceChoice | "";
  next: IsoDate | "";
  second: MonthDay;
  accountId: string | null;
  categoryId: string | null;
  endsOn: string;
}

export type FormDraft = Omit<Draft, "second" | "accountId" | "categoryId"> & {
  second: string;
  accountId: string;
  categoryId: string;
};

export const draftFrom = (form: FormDraft): Draft => ({
  ...form,
  second: form.second === "last" ? "last" : (Number(form.second) as MonthDay),
  accountId: form.accountId || null,
  categoryId: form.categoryId || null,
});

export const draftOf = (row: ScheduleRow | null, today: IsoDate): Draft => {
  if (!row)
    return {
      kind: "bill",
      name: "",
      amount: "",
      varies: false,
      choice: "Monthly",
      next: today,
      second: "last",
      accountId: null,
      categoryId: null,
      endsOn: "",
    };
  const { entry } = row;
  const next = row.nextDue ?? "";
  return {
    kind: entry.kind,
    name: entry.name,
    amount: groupMoney(centsToInput(Math.abs(entry.amountCents))),
    varies: entry.amountVaries,
    choice: choiceOf(entry.cadence) ?? "",
    next,
    second: secondDayOf(entry.cadence, next || entry.anchor),
    accountId: entry.accountId,
    categoryId: entry.categoryId,
    endsOn: entry.endsOn ?? "",
  };
};

const fieldsOf = (draft: Draft, cents: number, row: ScheduleRow | null): ScheduleInput => {
  const date = draft.next || (row?.entry.anchor as IsoDate);
  return {
    kind: draft.kind,
    name: draft.name.trim(),
    amountCents: signedFor(draft.kind, cents),
    amountVaries: draft.varies,
    ...(draft.choice && {
      cadence: cadenceFrom(draft.choice, date, draft.second, row?.entry.cadence),
    }),
    anchor: date,
    accountId: draft.accountId,
    categoryId: draft.categoryId,
    endsOn: draft.endsOn || null,
  };
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const rebased = (base: Draft, draft: Draft, fresh: Draft): Draft => ({
  ...fresh,
  ...Object.fromEntries(
    Object.entries(draft).filter(([key, value]) => !same(value, base[key as keyof Draft])),
  ),
});

const endsEarly = ({ endsOn }: Draft, anchor: IsoDate) =>
  endsOn && endsOn < anchor ? { error: "Ends is before the first date" } : null;

export const inputOf = (
  draft: Draft,
  row: ScheduleRow | null,
  today: IsoDate,
): { input: ScheduleInput } | { error: string } => {
  if (!draft.name.trim()) return { error: "Name is needed" };
  const parsed = parsePlanned(draft.amount);
  if (!parsed.ok && parsed.error === "Too large") return { error: "Amount is too large" };
  const cents = parsed.ok ? parsed.cents : 0;
  if (!cents) return { error: "Amount is needed" };
  if (!draft.choice) return { error: "How often is needed" };
  const fields = fieldsOf(draft, Math.abs(cents), row);
  if (!row && !/[\p{L}\p{N}]/u.test(draft.name)) return { error: "Name needs a letter or number" };
  if (!row) return endsEarly(draft, fields.anchor as IsoDate) ?? { input: fields };
  const was = draftOf(row, today);
  const before = fieldsOf(was, Math.abs(dollarsToCents(was.amount) ?? 0), row);
  const changed = new Set(
    (Object.keys(fields) as (keyof ScheduleInput)[]).filter((k) => !same(fields[k], before[k])),
  );
  if (changed.has("cadence") && !draft.next) return { error: "Next date is needed" };
  if (changed.has("cadence") || changed.has("anchor")) changed.add("cadence").add("anchor");
  const anchor = changed.has("anchor") ? (fields.anchor as IsoDate) : row.entry.anchor;
  const early = changed.has("endsOn") || changed.has("anchor") ? endsEarly(draft, anchor) : null;
  return early ?? { input: Object.fromEntries([...changed].map((k) => [k, fields[k]])) };
};
