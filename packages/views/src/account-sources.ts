import {
  addDays,
  type ChangeBatch,
  type ConnectionCheck,
  type DatedBalance,
  demoAccountHistory,
  demoInvestments,
  demoNetWorthByAccount,
  type InvestmentPerformance,
  type NetWorthBandPoint,
  type Snapshot,
  withDefaults,
} from "@finances/core";
import { SPARK_DAYS } from "./account-data.ts";
import { type Params, text, type ViewContext } from "./context.ts";

export interface Bank extends ConnectionCheck {
  createdAt: string;
}

const bank = (
  institutionName: string,
  createdAt: string,
  lastSyncedAt: string,
  error: string | null = null,
): Bank => ({ institutionName, createdAt, lastSyncedAt, error });

export const demoBanks = (): Bank[] => [
  bank("Example Bank", "2026-06-01T00:00:00Z", "2026-12-10T07:48:00Z"),
  bank("Example Card Co", "2026-07-01T00:00:00Z", "2026-12-07T08:00:00Z", "ITEM_LOGIN_REQUIRED"),
  bank("Example Brokerage", "2026-08-01T00:00:00Z", "2026-12-10T05:00:00Z"),
];

const parsed = <T>(params: Params, key: string): T | null => {
  const data = params.data as Params | undefined;
  const raw = data ? text(data, key) : null;
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

export interface Read {
  key: string;
  path: string;
  file: string;
}

export const read = (key: string, path: string, file: string = key): Read => ({ key, path, file });

const NET_WORTH_FROM = "2000-01-01";

export const netWorthRead = (snapshot: Snapshot, today: string): Read =>
  read(
    "netWorth",
    `api/net-worth?from=${NET_WORTH_FROM}&to=${today}&backfill=${backfillOf(snapshot) ? 1 : 0}&accounts=1`,
  );

export const sharedReads = (today: string): Read[] => [
  read("history", `api/account-history?from=${addDays(today, -SPARK_DAYS)}&to=${today}`),
  read("banks", "api/plaid/items"),
  read("logos", "api/plaid/logos"),
];

export interface Sources {
  netWorth: NetWorthBandPoint[] | null;
  history: DatedBalance[];
  banks: Bank[];
  logos: Record<string, string>;
  changes: (accountId: string) => ChangeBatch[] | null;
  nowMs: number;
  investments: (from: string) => InvestmentPerformance | null;
  investmentsError: string | null;
  returns: (from: string, range: string) => InvestmentPerformance | null;
}

export const sources = ({ snapshot, today }: ViewContext, params: Params): Sources => {
  const demo = params.demo === true;
  const nowMs = demo ? Date.parse(`${today}T08:00:00Z`) : Number(params.nowMs ?? Date.parse(today));
  const data = (params.data ?? {}) as Params;
  const demoReturns = (from: string) =>
    demoInvestments(from, today, null, hiddenInvestments(snapshot));
  return {
    netWorth: demo ? demoNetWorthByAccount(backfillOf(snapshot)) : parsed(params, "netWorth"),
    history: demo
      ? demoAccountHistory(addDays(today, -SPARK_DAYS), today)
      : (parsed<DatedBalance[]>(params, "history") ?? []),
    banks: demo ? demoBanks() : (parsed<{ items: Bank[] }>(params, "banks")?.items ?? []),
    logos: (demo ? null : parsed<Record<string, string>>(params, "logos")) ?? {},
    changes: (accountId) =>
      demo
        ? []
        : (parsed<{ batches: ChangeBatch[] }>(params, `changes-${accountId}`)?.batches ?? null),
    nowMs,
    investments: (from) => (demo ? demoReturns(from) : parsed(params, "investments")),
    returns: (from, range) => (demo ? demoReturns(from) : parsed(params, `returns-${range}`)),
    investmentsError: demo ? null : text(data, "investmentsError"),
  };
};

export const backfillOf = (snapshot: Snapshot): boolean =>
  withDefaults(snapshot.preferences ?? {}).netWorthBackfill;

const hiddenInvestments = (snapshot: Snapshot): string[] =>
  snapshot.accounts.filter((a) => a.type === "investment" && a.hidden).map((a) => a.id);
