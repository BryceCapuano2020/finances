import { isIsoMonth, type TransactionQuery } from "@finances/core";
import { getJson, writesSent } from "../api.ts";
import { PAGE_SIZE, transactionsPath } from "./firstReads.ts";
import { paramsToQuery } from "./hashRoute.ts";
import type { Transaction } from "./merchant.ts";
import { queryParams } from "./transactionFilters.ts";

const TRANSACTIONS_ROUTE = "/spending/transactions";
const MAX_AGE_MS = 60_000;

export { PAGE_SIZE, transactionsPath };

interface Started {
  path: string;
  request: Promise<Transaction[]>;
  at: number;
  writes: number;
}

let started: Started | null = null;

const keyOf = (query: TransactionQuery): string => queryParams(query).toString();

export const startFirstTransactions = (
  where: { path: string; params: URLSearchParams },
  today: string,
  demo: boolean,
): void => {
  if (demo || where.path !== TRANSACTIONS_ROUTE) return;
  if (isIsoMonth(where.params.get("counted") ?? "")) return;
  const path = transactionsPath(keyOf(paramsToQuery(where.params)), today);
  const request = getJson<Transaction[]>(path);
  const mine = { path, request, at: Date.now(), writes: writesSent() };
  started = mine;
  request.catch(() => {
    if (started === mine) started = null;
  });
};

export const dropFirstTransactions = (): void => {
  started = null;
};

export const takeFirstTransactions = (path: string): Promise<Transaction[]> | null => {
  const mine = started;
  dropFirstTransactions();
  if (!mine || mine.path !== path || Date.now() - mine.at > MAX_AGE_MS) return null;
  return mine.writes === writesSent() ? mine.request : null;
};
