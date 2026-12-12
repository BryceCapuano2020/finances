import type { TransactionQuery } from "@finances/core";

export const ROUTE_LABELS: Record<string, string> = {
  "/": "Dashboard",
  "/accounts": "Accounts",
  "/transactions": "Transactions",
  "/review": "Review",
  "/cash-flow": "Cash flow",
  "/budget": "Budget",
  "/goals": "Goals",
  "/categories": "Categories",
  "/rules": "Rules",
  "/connections": "Connections",
};

const REDIRECTS: Record<string, string> = { "/insights": "/", "/recurring": "/budget" };

export const redirectFor = (path: string): string | null => REDIRECTS[path] ?? null;

export const pageTitle = (path: string): string =>
  ROUTE_LABELS[path] ? `${ROUTE_LABELS[path]} | Finances` : "Finances";

export const parseHash = (hash: string): { path: string; params: URLSearchParams } => {
  const [path = "", query = ""] = hash.replace(/^#/, "").split("?");
  return { path: path || "/", params: new URLSearchParams(query) };
};

export const buildHash = (path: string, params: URLSearchParams): string => {
  const query = params.toString();
  return `#${path}${query ? `?${query}` : ""}`;
};

const number = (value: string | null): number | undefined => {
  if (value === null || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isInteger(n) ? n : undefined;
};

export const queryToParams = (q: TransactionQuery): URLSearchParams => {
  const p = new URLSearchParams();
  if (q.text?.trim()) p.set("q", q.text);
  for (const id of q.accountIds ?? []) p.append("acct", id);
  for (const id of q.categoryIds ?? []) p.append("cat", id);
  for (const id of q.tagIds ?? []) p.append("tag", id);
  if (q.minCents !== undefined) p.set("min", String(q.minCents));
  if (q.maxCents !== undefined) p.set("max", String(q.maxCents));
  if (q.from) p.set("from", q.from);
  if (q.to) p.set("to", q.to);
  if (q.reviewed === false) p.set("review", "1");
  return p;
};

export const paramsToQuery = (p: URLSearchParams): TransactionQuery => {
  const query: TransactionQuery = {};
  const text = p.get("q");
  if (text) query.text = text;
  if (p.has("acct")) query.accountIds = p.getAll("acct");
  if (p.has("cat")) query.categoryIds = p.getAll("cat");
  if (p.has("tag")) query.tagIds = p.getAll("tag");
  const min = number(p.get("min"));
  const max = number(p.get("max"));
  if (min !== undefined) query.minCents = min;
  if (max !== undefined) query.maxCents = max;
  if (p.get("from")) query.from = p.get("from") ?? "";
  if (p.get("to")) query.to = p.get("to") ?? "";
  if (p.get("review") === "1") query.reviewed = false;
  return query;
};

export const transactionHref = (id: string): string =>
  `#/transactions?tx=${encodeURIComponent(id)}`;
