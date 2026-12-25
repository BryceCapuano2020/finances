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
import { historyCache } from "./history.ts";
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

describe("edits on an older row", () => {
  const patch = (set: object) => edit("patch", { ids: [row.id], set });
  const others = demo.categories.filter((c) => c.kind === "expense" && c.id !== row.categoryId);
  const lines = [
    { categoryId: others[0]?.id, amountCents: -100 },
    { categoryId: others[1]?.id, amountCents: row.amountCents + 100 },
  ];

  beforeEach(() => read());

  test("undo of a second edit keeps the first", () => {
    const first = patch({ notes: "first" });
    const second = patch({ notes: "second" });
    session.confirm(first.token);
    session.confirm(second.token);
    edit("undo", { token: second.token });
    expect(rowNow().notes).toBe("first");
  });

  test("sends the way back while the way there is in flight", () => {
    patch({ notes: "first" });
    expect(patch({ notes: row.notes }).requests).toHaveLength(1);
  });

  test("drafts from a split in flight", () => {
    edit("split", { id: row.id, lines });
    const draft = view("splitDraft", { id: row.id });
    expect(draft.lines.map((l: { categoryId: string }) => l.categoryId)).toEqual(
      lines.map((l) => l.categoryId),
    );
  });

  test("marks a tag in flight as chosen", () => {
    const { id } = edit("addTag", { name: "Older" });
    edit("tags", { id: row.id, tagIds: [id] });
    expect(view("tagChoices", { id: row.id }).rows).toContainEqual(
      expect.objectContaining({ id, selected: true }),
    );
  });

  test("refuses a category while a split is in flight, as on a loaded row", () => {
    const recent = loaded.transactions.find(
      (t) => !t.splits && t.amountCents < -100,
    ) as Transaction;
    const refusal = (id: string, amountCents: number) => {
      edit("split", {
        id,
        lines: [lines[0], { ...lines[1], amountCents: amountCents + 100 }],
      });
      return edit("patch", { ids: [id], set: { categoryId: others[2]?.id } });
    };
    const loadedRefusal = refusal(recent.id, recent.amountCents);
    expect(JSON.stringify(loadedRefusal)).toContain("Split rows keep their categories");
    expect(refusal(row.id, row.amountCents)).toEqual(loadedRefusal);
  });

  test("reads once after a money edit that loads the rows again", () => {
    const made = patch({ countAsSpending: false });
    expect(made.reread).toBe(true);
    session.confirm(made.token);
    expect(ask()).toBeNull();
    open(loaded);
    expect(ask()).not.toBeNull();
  });
});

describe("a read after a good one that fails", () => {
  beforeEach(() => {
    read();
    open(loaded);
    ask();
    session.putHistory("");
  });

  test("keeps the rows and figures it had", () => {
    expect(rowNow()).toMatchObject({ id: row.id, historyRead: "stale" });
    expect(overview()).toMatchObject({ historyRead: "stale", breakdown: expect.anything() });
  });

  test("waits for the next refresh before reading again", () => {
    expect(ask()).toBeNull();
    open(loaded);
    expect(ask()).not.toBeNull();
  });
});

describe("the snapshot built from history", () => {
  test("is kept while nothing it is made of changes", () => {
    const cache = historyCache();
    const apply = (s: Snapshot) => ({ ...s });
    const data = cache.edited(full, apply);
    expect(cache.edited(full, apply)).toBe(data);
    expect(cache.edited(full)).toBe(full);
    const built = cache.dressed(data, undefined, undefined, undefined, undefined);
    expect(cache.dressed(data, undefined, undefined, undefined, undefined)).toBe(built);
    expect(cache.dressed(full, undefined, undefined, undefined, undefined)).not.toBe(built);
  });
});

describe("splits, paybacks and other accounts in the older rows", () => {
  const base = demo.accounts[0] as Snapshot["accounts"][number];
  const odd = [
    { ...base, id: "gone", name: "Old card", closedOn: "2026-01-01" },
    { ...base, id: "unseen", name: "Put away", hidden: true },
    { ...base, id: "moved", name: "Before", replacedById: base.id },
  ];
  const spent = full.transactions.filter(
    (t) => monthOf(t.date) === OLD && t.amountCents < -200 && !t.splits && t.categoryId,
  );
  const charge = spent[0] as Transaction;
  const back = { ...charge, id: "given-back", amountCents: 100 };
  const rich: Snapshot = {
    ...full,
    accounts: [...full.accounts, ...odd],
    transactions: [
      ...full.transactions.map((t) => {
        const at = spent.indexOf(t);
        if (at < 1) return t;
        if (at > 3) return { ...t, accountId: odd[at % odd.length]?.id as string };
        const lines = [
          { categoryId: t.categoryId, amountCents: -100 },
          { categoryId: charge.categoryId, amountCents: t.amountCents + 100 },
        ];
        return { ...t, splits: lines };
      }),
      back,
    ],
    paybackLinks: [
      ...(full.paybackLinks ?? []),
      { id: "older-pair", chargeId: charge.id, paybackId: back.id, confirmed: true },
    ],
  };
  const screens: [string, object][] = [
    ["overview", period],
    ["overview", { p: `year:${OLD.slice(0, 4)}-01-01` }],
    ["cashFlow", { ...period, compare: true, all: true }],
    ["categoryPage", { id: charge.categoryId, month: OLD }],
    ["merchantPage", { id: charge.sourceMerchant ?? charge.merchant, month: OLD }],
    ["transaction", { id: charge.id }],
  ];

  test("every history figure equals that of a session with all rows", () => {
    session.close();
    open(windowed(rich, historyStart(DEMO_TODAY)));
    overview();
    read(rich);
    const fromHistory = screens.map(([name, params]) => {
      const { historyRead, month, ...drawn } = view(name, params);
      expect(historyRead).toBe("ready");
      return drawn;
    });
    session.close();
    open(rich);
    screens.forEach(([name, params], i) => {
      const { historyRead, month, ...drawn } = view(name, {
        ...params,
        historyFrom: `${demoFirst}-01`,
      });
      expect(fromHistory[i], name).toEqual(drawn);
    });
  });
});
