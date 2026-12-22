import { isIsoMonth, type TransactionQuery } from "@finances/core";
import { getJson, writesSent } from "../api.ts";
import { paramsToQuery } from "./hashRoute.ts";
import type { Transaction } from "./merchant.ts";
import { queryParams } from "./transactionFilters.ts";

export const PAGE_SIZE = 500;
const FROM = "2000-01-01";
const TRANSACTIONS_ROUTE = "/spending/transactions";
const MAX_AGE_MS = 60_000;

export const transactionsPath = (key: string, today: string, after?: Transaction): string => {
  const p = new URLSearchParams(key);
  if (!p.has("from")) p.set("from", FROM);
  if (!p.has("to")) p.set("to", today);
  p.set("limit", String(PAGE_SIZE));
  if (after) p.set("before", `${after.date}|${after.id}`);
  return `/api/transactions?${p}`;
};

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
