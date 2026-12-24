import {
  type Account,
  accountMask,
  accountRowName,
  DEMO_TODAY,
  type Duplicates,
  duplicatesView,
  type SyncResult,
  withoutDuplicates,
} from "@finances/core";
import { type Params, type Prepared, prepare, text, type View } from "../context.ts";
import { dateInputLabel } from "../dates.ts";
import { bankEdits, editedItems } from "./bank-edits.ts";
import { demoDuplicates } from "./demo-duplicates.ts";
import { demoPlaidItems } from "./demo-items.ts";
import { isDemo, nowOf, parsed } from "./input.ts";
import { fedLabel, itemView, type PlaidItem } from "./item.ts";
import { sourceState } from "./source.ts";

export const NOTES = [
  "Banks sync on their own about every 12 hours.",
  "New accounts at a linked bank are not added until you add them.",
  "Keep by statement turns an account into a manual one. Its history stays.",
  "Removing a bank keeps every row already saved.",
];

export const itemsOf = (params: Params): PlaidItem[] | null => {
  if (isDemo(params)) return demoPlaidItems();
  const found = parsed<{ items?: PlaidItem[] }>(params, "items")?.items;
  return Array.isArray(found) ? found : null;
};

export const foundDuplicates = (params: Params, snapshot: object): Duplicates | null => {
  const found = isDemo(params) ? demoDuplicates : parsed<Duplicates>(params, "duplicates");
  if (!found || !Array.isArray(found.groups)) return null;
  return withoutDuplicates(found, new Set(bankEdits(snapshot).merged));
};

const accountLine = (a: Account) => ({
  id: a.id,
  name: a.name,
  mask: a.mask ?? accountMask(a) ?? null,
  type: a.type,
  byStatement: a.source === "manual",
  notListed: a.bankLastReportedOn !== undefined,
  closeName: accountRowName(a),
});

const actionsOf = (item: PlaidItem, kind: string) => {
  const usable = kind === "synced" || kind === "expires" || kind === "paused";
  const review = kind === "ready" || (usable && item.waiting === true && !item.matching);
  const finish = kind === "linking" || item.matching === true;
  return [
    review ? "review" : null,
    finish ? "finish" : null,
    kind === "signin" ? "signin" : null,
    kind === "expires" ? "reconnect" : null,
    item.newAccounts && usable && !review && !finish ? "add" : null,
    kind === "paused" ? "resume" : null,
    kind === "revoked" ? "remove" : null,
  ].filter((a): a is string => a !== null);
};

const bankRow = (item: PlaidItem, { snapshot }: Prepared, nowMs: number) => {
  const shown = itemView(item, nowMs);
  const accounts = snapshot.accounts.filter(
    (a) =>
      (a.source === "plaid" || a.source === "manual") &&
      a.institution === item.institutionName &&
      !a.closedOn,
  );
  const pending = item.status === "preview" || item.status === "linking";
  return {
    id: item.itemId,
    name: item.institutionName,
    kind: shown.kind,
    status: { label: shown.label, tone: shown.tone },
    newAccounts: item.newAccounts,
    meta: { label: shown.metaLabel, value: shown.meta },
    fraction: shown.percent === null ? null : shown.percent / 100,
    count: pending ? "Pending" : String(accounts.length),
    actions: actionsOf(item, shown.kind),
    canAdd: item.status === "live" || item.status === "paused",
    accounts: accounts.map(accountLine),
  };
};

const sourceRows = (params: Params, { snapshot }: Prepared) => {
  const syncs = isDemo(params)
    ? { monarch: { ok: true, finishedAt: `${DEMO_TODAY}T06:00:10Z` } as SyncResult }
    : (parsed<Record<string, SyncResult | null>>(params, "syncs") ?? {});
  const sync = syncs.monarch;
  const accounts = snapshot.accounts.filter((a) => a.source === "monarch");
  if (!sync && accounts.length === 0) return [];
  const ids = new Set(accounts.map((a) => a.id));
  let newest: string | null = null;
  for (const t of snapshot.transactions)
    if (ids.has(t.accountId) && (newest === null || t.date > newest)) newest = t.date;
  const date = newest ?? sync?.finishedAt?.slice(0, 10) ?? null;
  const closedOnly = accounts.length > 0 && accounts.every((a) => a.closedOn);
  return [
    {
      id: "monarch",
      name: "Monarch",
      fed: fedLabel(accounts).text,
      status: sourceState("monarch", sync, accounts.length, closedOnly),
      imported: date ? dateInputLabel(date) : null,
      error: sync?.error ?? null,
      accounts: accounts.map(accountLine),
    },
  ];
};

export const connections: View = (context, params = {}) => {
  const prepared = prepare(context, params);
  const items = itemsOf(params);
  const failed = params.failed === true || (text(params, "items") !== null && items === null);
  const nowMs = nowOf(params, context.today);
  const found = foundDuplicates(params, context.snapshot);
  const entry = found && duplicatesView(found, prepared.money.whole);
  return {
    state: items ? "ready" : failed ? "failed" : "loading",
    banks: editedItems(items ?? [], bankEdits(context.snapshot)).map((i) =>
      bankRow(i, prepared, nowMs),
    ),
    duplicates:
      entry && (entry.count > 0 || entry.tiedCount > 0)
        ? {
            count: {
              label: entry.count ? "Charges" : "Not sure",
              value: String(entry.count || entry.tiedCount),
            },
            total: entry.count
              ? { label: "Total", value: prepared.money.formatNet(-entry.totalCents) }
              : null,
          }
        : null,
    sources: sourceRows(params, prepared),
    notes: NOTES,
    canRefresh: (items ?? []).some((i) => i.status === "live"),
  };
};
