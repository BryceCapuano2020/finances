import type { Page, Route } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { fakeGet, openLive, respond } from "./liveApi.ts";

export const FIGURES = [
  { label: "Transactions", count: 1284 },
  { label: "Accounts", count: 6 },
  { label: "Banks", count: 2 },
  { label: "Agents", count: 1 },
];

const emptied = (value: object) =>
  Object.fromEntries(Object.entries(value).map(([k, v]) => [k, Array.isArray(v) ? [] : v]));

const EMPTY: Record<string, unknown> = {
  "/api/snapshot": emptied(demoSnapshot()),
  "/api/transactions": [],
  "/api/sync-status": [],
  "/api/plaid/items": { items: [] },
  "/api/saved-filters": [],
  "/api/net-worth": [],
};

export const openDelete = async (
  page: Page,
  answers: ((r: Route) => Promise<void> | void)[],
  { unfinished = false } = {},
) => {
  const sent: unknown[] = [];
  let gone = false;
  const read = (r: Route) => {
    const path = new URL(r.request().url()).pathname;
    return r.fulfill({ json: gone ? (EMPTY[path] ?? fakeGet(path)) : fakeGet(path) });
  };
  await openLive(page, "/settings/data", {
    ...Object.fromEntries(Object.keys(EMPTY).map((path) => [`GET ${path}`, read])),
    "GET /api/data/erase": respond(200, { figures: FIGURES, unfinished }),
    "GET /api/data/export.json": respond(200),
    "POST /api/data/delete": async (r) => {
      sent.push(r.request().postDataJSON());
      const answer = answers[sent.length - 1] ?? done();
      gone = true;
      await answer(r);
    },
  });
  return sent;
};

export const done = (leftLinked: string[] = []) => respond(200, { ok: true, leftLinked });

export const refused = respond(502, {
  error: "A bank refused the unlink",
  banks: [{ itemId: "item-2", name: "Second Bank" }],
  unlinked: ["First Bank"],
});

export const card = (page: Page) => page.getByRole("region", { name: "Delete", exact: true });
export const dialog = (page: Page) => page.getByRole("dialog", { name: "Delete all data" });
export const phrase = (page: Page) => dialog(page).getByRole("textbox");
export const confirm = (page: Page) =>
  dialog(page).getByRole("button", { name: "Delete", exact: true });
export const openDialog = (page: Page) => card(page).getByRole("button").click();
