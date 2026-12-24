import { demoPlaidItems } from "../connections/demo-items.ts";
import type { PlaidItem } from "../connections/item.ts";
import { type Params, prepare, text, type View } from "../context.ts";
import { pillView, type Syncs } from "./sync-pill.ts";

const parsed = <T>(params: Params, key: string, none: T): T => {
  const body = text(params, key);
  return body === null ? none : (JSON.parse(body) as T);
};

export const nowOf = (params: Params, today: string): number =>
  typeof params.nowMs === "number" ? params.nowMs : Date.parse(`${today}T08:00:00Z`);

export const syncStatus: View = (context, params = {}) => {
  const { snapshot, today } = prepare(context, params);
  const served = parsed<{ items?: PlaidItem[] }>(params, "items", {}).items ?? [];
  const items = params.demo === true ? demoPlaidItems() : served;
  const pill = pillView(
    parsed<Syncs>(params, "syncs", {}),
    items,
    nowOf(params, today),
    snapshot.accounts,
    today,
  );
  const notes = pill.aria
    .split(", ")
    .slice(1)
    .map((note) => note.charAt(0).toUpperCase() + note.slice(1));
  return { text: pill.text, detail: pill.aria, alert: pill.alert, notes };
};
