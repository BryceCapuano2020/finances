import {
  addMonths,
  DEMO_TODAY,
  demoSnapshot,
  historyStart,
  monthOf,
  type Snapshot,
  type Transaction,
  windowed,
} from "@finances/core";
import { beforeEach, describe, expect, test } from "vitest";
import * as session from "./session.ts";

const demo = demoSnapshot();
const yearBack = (t: Transaction): Transaction => ({
  ...t,
  id: `${t.id}-then`,
  date: `${addMonths(monthOf(t.date), -12)}-${String(Math.min(28, Number(t.date.slice(8)))).padStart(2, "0")}`,
  pending: false,
});
const full: Snapshot = {
  ...demo,
  transactions: [...demo.transactions, ...demo.transactions.map(yearBack)],
};
const loaded = windowed(full, historyStart(DEMO_TODAY));
const OLD = addMonths(monthOf(DEMO_TODAY), -18);
const demoFirst = full.transactions.map((t) => monthOf(t.date)).sort()[0] as string;
const row = full.transactions.find(
  (t) => monthOf(t.date) === OLD && t.amountCents < -100 && !t.splits && t.categoryId,
) as Transaction;

const json = (text: string) => JSON.parse(text);
const open = (snapshot: Snapshot) => json(session.open(JSON.stringify(snapshot), DEMO_TODAY));
const view = (name: string, params: object) => json(session.view(name, JSON.stringify(params)));
const edit = (name: string, input: object) => json(session.edit(name, JSON.stringify(input)));
const period = { p: `month:${OLD}-01` };
const overview = () => view("overview", period);
const ask = (retry = false) => json(session.historyRequest(retry)).request;
const read = (snapshot: Snapshot = full) => {
  ask();
  session.putHistory(JSON.stringify(snapshot));
};
const rowNow = () => view("transaction", { id: row.id });

beforeEach(() => {
  session.close();
  open(loaded);
});

describe("a month older than the loaded rows", () => {
  test("has no figure until all of history is read", () => {
    expect(overview()).toEqual({ historyRead: "loading" });
    expect(view("cashFlow", period)).toEqual({ historyRead: "loading" });
    expect(ask()).toEqual({ method: "GET", path: `api/snapshot?to=${DEMO_TODAY}` });
  });

  test("then draws what all of history draws", () => {
    read();
    const { historyRead, ...drawn } = overview();
    expect(historyRead).toBe("ready");
    session.close();
    open(full);
    expect(drawn).toEqual(view("overview", { ...period, historyFrom: `${demoFirst}-01` }));
  });

  test("keeps the read across steps", () => {
    read();
    expect(view("cashFlow", { p: `month:${addMonths(OLD, 1)}-01` }).historyRead).toBe("ready");
    expect(ask()).toBeNull();
  });

  test("leaves the current month alone", () => {
    expect(view("overview", { p: `month:${DEMO_TODAY}` }).historyRead).toBeUndefined();
    expect(view("overview", {}).historyRead).toBeUndefined();
  });

  test("says a failed read failed, and reads again only on retry", () => {
    ask();
    session.putHistory("");
    expect(overview()).toEqual({ historyRead: "failed" });
    expect(ask()).toBeNull();
    expect(ask(true)).not.toBeNull();
    expect(overview()).toEqual({ historyRead: "loading" });
  });

  test("shows an edit at once, and undo takes it back", () => {
    read();
    const before = rowNow().notes;
    const { token } = edit("patch", { ids: [row.id], set: { notes: "older note" } });
    expect(rowNow().notes).toBe("older note");
    session.confirm(token);
    expect(rowNow().notes).toBe("older note");
    edit("undo", { token });
    expect(rowNow().notes).toBe(before);
  });

  test("shows a delete at once", () => {
    read();
    const total = overview().breakdown.total;
    edit("delete", { id: row.id });
    expect(overview().breakdown.total).not.toBe(total);
    expect(rowNow().missing).toBe("Transaction not found");
  });

  test("reads again after a saved change to rows, and shows the patched rows meanwhile", () => {
    read();
    const { token } = edit("patch", { ids: [row.id], set: { notes: "saved" } });
    expect(overview().historyRead).toBe("ready");
    session.confirm(token);
    expect(overview().historyRead).toBe("stale");
    expect(rowNow().notes).toBe("saved");
    expect(ask()).not.toBeNull();
  });

  test("does not read again for a view setting", () => {
    read();
    const { token } = edit("preferences", { set: { spendingChart: "difference" } });
    session.confirm(token);
    expect(overview().historyRead).toBe("ready");
    expect(ask()).toBeNull();
  });

  test("keeps the read through a refresh and asks for a newer one", () => {
    read();
    open(loaded);
    expect(overview().historyRead).toBe("stale");
    expect(ask()).not.toBeNull();
  });

  test("keeps an edit saved while the read was coming", () => {
    read();
    open(loaded);
    ask();
    const { token } = edit("patch", { ids: [row.id], set: { notes: "while reading" } });
    session.confirm(token);
    session.putHistory(JSON.stringify(full));
    expect(rowNow().notes).toBe("while reading");
    expect(overview().historyRead).toBe("stale");
  });

  test("opens an older row with its month", () => {
    read();
    expect(rowNow()).toMatchObject({ id: row.id, historyRead: "ready", month: OLD });
    const recent = loaded.transactions[0] as Transaction;
    expect(view("transaction", { id: recent.id }).month).toBeUndefined();
  });

  test("splits an older row", () => {
    read();
    expect(view("splitDraft", { id: row.id }).lines.length).toBeGreaterThan(0);
  });

  test("draws the category and merchant pages of that month", () => {
    const category = { id: row.categoryId, month: OLD };
    const merchant = { id: row.sourceMerchant ?? row.merchant, month: OLD };
    expect(view("categoryPage", category)).toEqual({ historyRead: "loading" });
    expect(view("merchantPage", merchant)).toEqual({ historyRead: "loading" });
    read();
    expect(view("categoryPage", category)).toMatchObject({ month: OLD, historyRead: "ready" });
    expect(view("categoryPage", category).chart.bars.at(-1).key).toBe(OLD);
    expect(view("merchantPage", merchant).visits.map((v: { id: string }) => v.id)).toContain(
      row.id,
    );
  });

  test("limits the period to loaded rows unless history is asked for", () => {
    expect(view("periodLimits", {}).first).toBe(historyStart(DEMO_TODAY));
    expect(view("periodLimits", { history: true }).first).toBe(`${demoFirst}-01`);
  });
});
