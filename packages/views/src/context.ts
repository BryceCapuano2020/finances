import { historyStart, type IsoDate, type Snapshot, type Transaction } from "@finances/core";
import { type MoneyFormat, moneyFormat } from "./format.ts";
import { presentAccounts } from "./present-accounts.ts";

export interface ViewContext {
  snapshot: Snapshot;
  today: IsoDate;
  older?: Transaction[];
}

export type Params = Record<string, unknown>;

export type View = (context: ViewContext, params?: Params) => object;

export interface Prepared {
  snapshot: Snapshot;
  accounts: Snapshot["accounts"];
  today: IsoDate;
  historyFrom: IsoDate;
  money: MoneyFormat;
}

const presented = new WeakMap<Snapshot, Snapshot>();

export const prepare = ({ snapshot, today }: ViewContext, params: Params = {}): Prepared => {
  const known = presented.get(snapshot) ?? presentAccounts(snapshot);
  presented.set(snapshot, known);
  return {
    snapshot: known,
    accounts: snapshot.accounts,
    today,
    historyFrom: text(params, "historyFrom") ?? historyStart(today),
    money: moneyFormat(snapshot.preferences?.showCents === true),
  };
};

export const text = (params: Params, key: string): string | null => {
  const value = params[key];
  return typeof value === "string" ? value : null;
};

export const oneOf = <T extends string>(params: Params, key: string, known: T[], fallback: T): T =>
  known.find((k) => k === text(params, key)) ?? fallback;
