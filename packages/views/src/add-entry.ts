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
  newHandName,
  type Snapshot,
} from "@finances/core";
import { dollarsToCents } from "./bill-money-input.ts";
import { type Params, text, type View } from "./context.ts";

const NEW = "new:";

const choiceValue = (c: ReturnType<typeof handAccountChoices>[number]) =>
  c.accountId ?? `${NEW}${c.newAccount}`;

const newType = (account: string) =>
  account.startsWith(NEW) ? (account.slice(NEW.length) as NewHandAccount) : null;

const chosen = (snapshot: Snapshot, today: IsoDate, params: Params) => {
  const choices = handAccountChoices(snapshot.accounts);
  const first = choices[0];
  const asked = text(params, "account") || (first ? choiceValue(first) : "");
  const type = newType(asked);
  const real = type
    ? choices.find((c) => c.accountId && c.name.toLowerCase() === newHandName(type).toLowerCase())
    : undefined;
  const id = newHandId(Number(params.at), text(params, "seed") ?? "");
  const sent = snapshot.transactions.some((t) => t.id === id) ? asked : (real?.accountId ?? asked);
  const account = real?.accountId ?? asked;
  const made = newType(account);
  const income = params.income === true;
  return {
    choices,
    id,
    account,
    sent,
    income,
    date: text(params, "date") || today,
    categoryId: text(params, "categoryId") || null,
    nowLabel: made ? handBalanceLabel(made, income) : null,
  };
};

export const entryOf = (snapshot: Snapshot, today: IsoDate, params: Params): HandEntry => {
  const { id, sent, income, date, categoryId } = chosen(snapshot, today, params);
  const made = newType(sent);
  const merchant = text(params, "merchant") ?? "";
  const cents = dollarsToCents(text(params, "amount") ?? "");
  const missing = handEntryMissing({ cents: cents ?? 0, merchant, chosen: !!sent });
  if (missing || !cents) throw new Error(missing ?? "Enter an amount");
  const now = (text(params, "now") ?? "").trim();
  const nowCents = made && now ? dollarsToCents(now) : 0;
  if (made && nowCents === null)
    throw new Error(`Enter ${handBalanceLabel(made, income)} as an amount`);
  if (!isHandDate(date, today))
    throw new Error(date > today ? "date cannot be after today" : "date cannot be before 2000");
  return {
    id,
    accountId: made ? null : sent,
    newAccount: made,
    nowCents: nowCents ?? 0,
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
