import {
  FIRST_HAND_DAY,
  type HandEntry,
  handAccountChoices,
  handBalanceLabel,
  handEntryMissing,
  type IsoDate,
  isHandDate,
  type NewHandAccount,
  newHandId,
  type Snapshot,
} from "@finances/core";
import { dollarsToCents } from "./bill-money-input.ts";
import { type Params, text, type View } from "./context.ts";

const NEW = "new:";

const choiceValue = (c: ReturnType<typeof handAccountChoices>[number]) =>
  c.accountId ?? `${NEW}${c.newAccount}`;

const chosen = (snapshot: Snapshot, today: IsoDate, params: Params) => {
  const choices = handAccountChoices(snapshot.accounts);
  const first = choices[0];
  const account = text(params, "account") || (first ? choiceValue(first) : "");
  const made = account.startsWith(NEW) ? (account.slice(NEW.length) as NewHandAccount) : null;
  const income = params.income === true;
  return {
    choices,
    account,
    made,
    income,
    date: text(params, "date") || today,
    categoryId: text(params, "categoryId") || null,
    nowLabel: made ? handBalanceLabel(made, income) : null,
  };
};

export const entryOf = (snapshot: Snapshot, today: IsoDate, params: Params): HandEntry => {
  const { account, made, income, date, categoryId, nowLabel } = chosen(snapshot, today, params);
  const merchant = text(params, "merchant") ?? "";
  const cents = dollarsToCents(text(params, "amount") ?? "");
  const missing = handEntryMissing({ cents: cents ?? 0, merchant, chosen: !!account });
  if (missing || !cents) throw new Error(missing ?? "Enter an amount");
  const now = (text(params, "now") ?? "").trim();
  const nowCents = made && now ? dollarsToCents(now) : 0;
  if (nowCents === null) throw new Error(`Enter ${nowLabel} as an amount`);
  if (!isHandDate(date, today))
    throw new Error(date > today ? "date cannot be after today" : "date cannot be before 2000");
  return {
    id: newHandId(Number(params.at), text(params, "seed") ?? ""),
    accountId: made ? null : account,
    newAccount: made,
    nowCents,
    date,
    cents,
    income,
    merchant,
    categoryId,
  };
};

export const addEntry: View = ({ snapshot, today }, params = {}) => {
  const { choices, account, date, categoryId, nowLabel } = chosen(snapshot, today, params);
  return {
    title: "Add transaction",
    save: "Add",
    kinds: ["Charge", "Income"],
    accounts: choices.map((c) => ({
      value: choiceValue(c),
      label: c.name,
      hint: c.newAccount ? "New" : null,
    })),
    account,
    date,
    firstDay: FIRST_HAND_DAY,
    today,
    category: snapshot.categories.find((c) => c.id === categoryId)?.name ?? "Automatic",
    nowLabel,
  };
};
