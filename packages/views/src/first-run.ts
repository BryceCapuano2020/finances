import { firstRunOf } from "@finances/core";
import { bankEdits, editedItems } from "./connections/bank-edits.ts";
import { demoPlaidItems } from "./connections/demo-items.ts";
import { nowOf } from "./connections/input.ts";
import { itemView, needsAttention, type PlaidItem } from "./connections/item.ts";
import { itemsOf } from "./connections/list.ts";
import { type Params, text, type View } from "./context.ts";

const ABOUT = {
  spending: "Spending and cash flow",
  review: "New transactions to check",
  budget: "Monthly plan and bills",
  wealth: "Balances and net worth",
};

const MOVING = new Set(["gathering", "linking", "ready", "synced"]);

const previewed = (preview: string) =>
  preview === "waiting" ? demoPlaidItems().filter((i) => i.status === "preview") : [];

const stateOf = (context: Parameters<View>[0], items: PlaidItem[] | null) => {
  if (!firstRunOf(context.snapshot, 0)) return null;
  return items ? firstRunOf(context.snapshot, items.length) : "unread";
};

export const firstRun: View = (context, params: Params = {}) => {
  const preview = text(params, "preview");
  const read = preview ? previewed(preview) : itemsOf(params);
  const items = read && editedItems(read, bankEdits(context.snapshot));
  const nowMs = nowOf(params, context.today);
  const item = items?.find((i) => needsAttention(i, nowMs)) ?? items?.[0];
  const shown = item && itemView(item, nowMs);
  return {
    state: preview ? (items?.length ? "waiting" : "empty") : stateOf(context, items),
    about: ABOUT,
    add: "Add bank",
    connections: "Connections",
    bank:
      item && shown
        ? { name: item.institutionName, status: { label: shown.label, tone: shown.tone } }
        : null,
    moving: (items ?? []).some((i) => MOVING.has(itemView(i, nowMs).kind)),
  };
};
