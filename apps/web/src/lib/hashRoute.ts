import { isRangeInOrder, type TransactionQuery } from "@finances/core";
import { isRealIsoDate } from "./datePresets.ts";

export type RoomId = "spending" | "review" | "budget" | "wealth" | "settings";

interface RoutePage {
  path: string;
  label: string;
}

export interface Room {
  id: RoomId;
  label: string;
  pages: RoutePage[];
}

export const ROOMS: Record<RoomId, Room> = {
  spending: {
    id: "spending",
    label: "Spending",
    pages: [
      { path: "/spending", label: "Overview" },
      { path: "/spending/transactions", label: "Transactions" },
    ],
  },
  review: { id: "review", label: "Review", pages: [{ path: "/review", label: "Review" }] },
  budget: { id: "budget", label: "Budget", pages: [{ path: "/budget", label: "Budget" }] },
  wealth: { id: "wealth", label: "Wealth", pages: [{ path: "/wealth", label: "Wealth" }] },
  settings: {
    id: "settings",
    label: "Settings",
    pages: [
      { path: "/settings/categories", label: "Categories" },
      { path: "/settings/rules", label: "Rules" },
      { path: "/settings/connections", label: "Connections" },
      { path: "/settings/activity", label: "Activity" },
      { path: "/settings/display", label: "Display" },
      { path: "/settings/agents", label: "Agents" },
      { path: "/settings/data", label: "Data" },
    ],
  },
};

export const hasPages = (room: Room): boolean => room.pages.length > 1;

const CHILDREN: Record<string, string> = {
  "/budget/schedule": "/budget",
  "/settings/connections/review": "/settings/connections",
  "/settings/connections/duplicates": "/settings/connections",
};

export type ObjectTarget = {
  kind: "merchant" | "person" | "category" | "bill" | "account" | "rule";
  id: string;
};

const OBJECT_ROOTS: Record<ObjectTarget["kind"], { root: string; parent: string }> = {
  merchant: { root: "/spending/merchant/", parent: "/spending/transactions" },
  person: { root: "/spending/person/", parent: "/spending/transactions" },
  category: { root: "/spending/category/", parent: "/spending" },
  bill: { root: "/budget/bills/", parent: "/budget" },
  account: { root: "/wealth/account/", parent: "/wealth" },
  rule: { root: "/settings/rules/view/", parent: "/settings/rules" },
};

const OBJECT_KINDS = Object.keys(OBJECT_ROOTS) as ObjectTarget["kind"][];

export const objectPath = ({ kind, id }: ObjectTarget): string =>
  `${OBJECT_ROOTS[kind].root}${encodeURIComponent(id)}`;

const safeDecode = (segment: string): string => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

export const objectOfPath = (path: string): ObjectTarget | null => {
  for (const kind of OBJECT_KINDS) {
    const { root } = OBJECT_ROOTS[kind];
    if (path.startsWith(root) && path.length > root.length)
      return { kind, id: safeDecode(path.slice(root.length)) };
  }
  return null;
};

export const parentPage = (path: string): string => {
  const object = objectOfPath(path);
  return object ? OBJECT_ROOTS[object.kind].parent : (CHILDREN[path] ?? path);
};

export const roomOf = (path: string): Room | undefined =>
  Object.values(ROOMS).find((room) => room.pages.some((page) => page.path === parentPage(path)));

const CASH_FLOW = "/spending?view=cashflow";
const BUDGET = "/budget";

// Goals were scrapped on 2026-12-15. Their old addresses land on Budget.
const GOAL_PAGE = "/plan/goals/";
const GOAL_PARAM = "goal";

const REDIRECTS: Record<string, string> = {
  "/": "/spending",
  "/insights": "/spending",
  "/transactions": "/spending/transactions",
  "/plan": BUDGET,
  "/plan/budget": BUDGET,
  "/plan/goals": BUDGET,
  "/recurring": BUDGET,
  "/goals": BUDGET,
  "/cash-flow": CASH_FLOW,
  "/plan/cash-flow": CASH_FLOW,
  "/settings": "/settings/categories",
  "/accounts": "/wealth",
  "/categories": "/settings/categories",
  "/rules": "/settings/rules",
  "/connections": "/settings/connections",
};

const KNOWN = new Set([
  ...Object.values(ROOMS).flatMap((room) => room.pages.map((p) => p.path)),
  ...Object.keys(CHILDREN),
]);

export const redirectFor = (path: string, params?: URLSearchParams): string | null => {
  return params?.has(GOAL_PARAM) ? BUDGET : redirectOf(path);
};

const FIXED_ROUTES = new Map(
  [...KNOWN, ...Object.keys(REDIRECTS), ...Object.keys(CHILDREN)].map((p) => [p.toLowerCase(), p]),
);

// Trailing slashes and route name case are ignored. Object ids keep their case.
const canonicalPath = (path: string): string => {
  const trimmed = path.length > 1 ? path.replace(/\/+$/, "") || "/" : path;
  for (const { root } of Object.values(OBJECT_ROOTS)) {
    if (trimmed.slice(0, root.length).toLowerCase() === root && trimmed.length > root.length)
      return root + trimmed.slice(root.length);
  }
  return FIXED_ROUTES.get(trimmed.toLowerCase()) ?? trimmed;
};

const redirectOf = (raw: string): string | null => {
  const path = canonicalPath(raw);
  const target =
    REDIRECTS[path] ??
    (path.startsWith(GOAL_PAGE) && path.length > GOAL_PAGE.length
      ? BUDGET
      : KNOWN.has(path) || objectOfPath(path)
        ? null
        : "/spending");
  return target ?? (path === raw ? null : path);
};

const CHILD_TITLES: Record<string, string> = { "/budget/schedule": "Bills and paychecks" };

export const pageTitle = (path: string, objectName?: string): string => {
  const room = roomOf(path);
  const page = room?.pages.find((p) => p.path === parentPage(path));
  if (!room || !page) return "Ingot";
  const child = CHILD_TITLES[path];
  if (child) return `${child} | ${room.label} | Ingot`;
  if (objectName) return `${objectName} | ${room.label} | Ingot`;
  return hasPages(room) ? `${page.label} | ${room.label} | Ingot` : `${room.label} | Ingot`;
};

export const parseHash = (hash: string): { path: string; params: URLSearchParams } => {
  const [path = "", query = ""] = hash.replace(/^#/, "").split("?");
  return { path: path || "/", params: new URLSearchParams(query) };
};

export const redirectHash = (target: string, params: URLSearchParams): string => {
  const [path = "/", query = ""] = target.split("?");
  const merged = new URLSearchParams(query);
  for (const [key, value] of params) merged.set(key, value);
  merged.delete(GOAL_PARAM);
  return buildHash(path, merged);
};

export const buildHash = (path: string, params: URLSearchParams): string => {
  const query = params.toString().replaceAll("%3A", ":");
  return `#${path}${query ? `?${query}` : ""}`;
};

const number = (value: string | null): number | undefined => {
  if (value === null || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isInteger(n) ? n : undefined;
};

const LIST_PARAMS = [
  ["merchant", "merchants"],
  ["xacct", "exceptAccountIds"],
  ["xcat", "exceptCategoryIds"],
  ["xtag", "exceptTagIds"],
  ["xmerchant", "exceptMerchants"],
] as const;

export const queryToParams = (q: TransactionQuery): URLSearchParams => {
  const p = new URLSearchParams();
  if (q.text?.trim()) p.set("q", q.text);
  for (const id of q.accountIds ?? []) p.append("acct", id);
  for (const id of q.categoryIds ?? []) p.append("cat", id);
  for (const id of q.tagIds ?? []) p.append("tag", id);
  for (const [name, key] of LIST_PARAMS) for (const id of q[key] ?? []) p.append(name, id);
  if (q.minCents !== undefined) p.set("min", String(q.minCents));
  if (q.maxCents !== undefined) p.set("max", String(q.maxCents));
  if (q.from) p.set("from", q.from);
  if (q.to) p.set("to", q.to);
  if (q.reviewed === false) p.set("review", "1");
  if (q.direction) p.set("dir", q.direction);
  return p;
};

export const paramsToQuery = (p: URLSearchParams): TransactionQuery => {
  const query: TransactionQuery = {};
  const text = p.get("q");
  if (text) query.text = text;
  if (p.has("acct")) query.accountIds = p.getAll("acct");
  if (p.has("cat")) query.categoryIds = p.getAll("cat");
  if (p.has("tag")) query.tagIds = p.getAll("tag");
  for (const [name, key] of LIST_PARAMS) if (p.has(name)) query[key] = p.getAll(name);
  const min = number(p.get("min"));
  const max = number(p.get("max"));
  if (min !== undefined) query.minCents = min;
  if (max !== undefined) query.maxCents = max;
  const from = p.get("from");
  const to = p.get("to");
  if (from && isRealIsoDate(from)) query.from = from;
  if (to && isRealIsoDate(to) && isRangeInOrder(query.from, to)) query.to = to;
  if (p.get("review") === "1") query.reviewed = false;
  const dir = p.get("dir");
  if (dir === "in" || dir === "out") query.direction = dir;
  return query;
};

export type TransactionGrouping = "day" | "category";

const GROUP_PARAM = "group";

export const groupingOf = (p: URLSearchParams): TransactionGrouping =>
  p.get(GROUP_PARAM) === "category" ? "category" : "day";

export const withGrouping = (
  p: URLSearchParams,
  grouping: TransactionGrouping,
): URLSearchParams => {
  const next = new URLSearchParams(p);
  if (grouping === "category") next.set(GROUP_PARAM, "category");
  else next.delete(GROUP_PARAM);
  return next;
};

export const periodTransactionsHref = (
  period: { start: string; end: string },
  extra: Record<string, string> = {},
): string => {
  const params = queryToParams({ from: period.start, to: period.end });
  for (const [key, value] of Object.entries(extra)) params.set(key, value);
  return buildHash("/spending/transactions", params);
};

export const ruleHref = (id: string): string => `#${objectPath({ kind: "rule", id })}`;

export const ruleEditHref = (id: string): string =>
  `#/settings/rules?rule=${encodeURIComponent(id)}`;

export const transactionHref = (id: string): string =>
  `#/spending/transactions?tx=${encodeURIComponent(id)}`;

export const transactionsHref = (id: string, day: string): string =>
  `${transactionHref(id)}&from=${day}&to=${day}`;

const PANEL_KEYS: Record<ObjectTarget["kind"], string> = {
  merchant: "merchant",
  person: "person",
  category: "categoryPage",
  bill: "bill",
  account: "account",
  rule: "rulePage",
};

export const panelKey = ({ kind }: { kind: ObjectTarget["kind"] }): string => PANEL_KEYS[kind];

const PANEL_PARAMS = ["tx", "rule", ...Object.values(PANEL_KEYS), "via"];

export const objectParams = (
  current: URLSearchParams,
  target: ObjectTarget,
  via?: "tx",
): URLSearchParams => {
  const next = new URLSearchParams(current);
  for (const key of PANEL_PARAMS) next.delete(key);
  next.set(panelKey(target), target.id);
  if (via) next.set("via", via);
  return next;
};

export const panelObject = (params: URLSearchParams): ObjectTarget | null => {
  for (const kind of OBJECT_KINDS) {
    const id = params.get(PANEL_KEYS[kind]);
    if (id) return { kind, id };
  }
  return null;
};

export const categoryHref = (id: string): string => `#${objectPath({ kind: "category", id })}`;
