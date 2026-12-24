import { historyStart, neverPostedIds, paybackNet, type TransactionQuery } from "@finances/core";
import { views } from "@finances/views";
import { presentAccounts } from "@finances/views/present-accounts";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Data } from "../../data.tsx";
import { type Household, households } from "./households.ts";
import { attributes, element, tokens } from "./html.ts";

let params = new URLSearchParams();
let Transactions: typeof import("../../screens/Transactions.tsx").Transactions;
let Panel: typeof import("../../screens/transactions/Panel.tsx").Panel;
let DataContext: typeof import("../../data.tsx").DataContext;
let setShowCents: typeof import("../../lib/format.ts").setShowCents;
let paramsToQuery: typeof import("../../lib/hashRoute.ts").paramsToQuery;
let whenView: typeof import("../../lib/ruleView.ts").whenView;
let queryToParams: typeof import("../../lib/hashRoute.ts").queryToParams;

beforeAll(async () => {
  vi.resetModules();
  vi.doMock("../../router.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../router.ts")>()),
    useLocation: () => ({ path: "/spending/transactions", params }),
    useParam: (key: string) => params.get(key),
  }));
  vi.doMock("../../screens/transactions/useRenderedCount.ts", () => ({
    useRenderedCount: () => ({ rows: Number.POSITIVE_INFINITY, all: true, grow: () => {} }),
  }));
  ({ Transactions } = await import("../../screens/Transactions.tsx"));
  ({ Panel } = await import("../../screens/transactions/Panel.tsx"));
  ({ DataContext } = await import("../../data.tsx"));
  ({ setShowCents } = await import("../../lib/format.ts"));
  ({ queryToParams, paramsToQuery } = await import("../../lib/hashRoute.ts"));
  ({ whenView } = await import("../../lib/ruleView.ts"));
});

afterAll(() => {
  setShowCents(false);
  vi.doUnmock("../../router.ts");
  vi.doUnmock("../../screens/transactions/useRenderedCount.ts");
  vi.resetModules();
});

type Shown = Record<string, any>;

const present = (...list: unknown[]): string[] =>
  list.filter((t) => t !== null && t !== undefined && t !== "").map(String);

const inContext = (house: Household, children: React.ReactNode): string => {
  setShowCents(house.snapshot.preferences?.showCents === true);
  const data = {
    snapshot: presentAccounts(house.snapshot),
    allAccounts: house.snapshot.accounts,
    savedFilters: [],
    hiddenIds: new Set<string>(),
    demo: true,
    today: house.today,
    historyFrom: historyStart(house.today),
  } as unknown as Data;
  return renderToString(<DataContext.Provider value={data}>{children}</DataContext.Provider>);
};

const shared = (house: Household, name: string, chosen: object): Shown =>
  views[name]?.(
    { snapshot: house.snapshot, today: house.today },
    chosen as Record<string, unknown>,
  ) as Shown;

const rowTokens = (r: Shown) =>
  present(
    r.venmo ? null : r.logoUrl ? null : r.icon ? null : r.initials,
    r.title,
    r.memo,
    ...r.tags,
    r.category.text,
    r.amount.text,
    r.net?.label,
    r.net?.value,
  );

const listTokens = (v: Shown) =>
  v.groups.flatMap((g: Shown) => [
    ...present(g.title, g.count, g.total?.text),
    ...g.rows.flatMap(rowTokens),
  ]);

const webList = (html: string): string[] => {
  const blocks = [...html.matchAll(/<section aria-label=/g)];
  return blocks.flatMap((found) => tokens(element(html.slice(found.index), /<section/)));
};

const checkList = (house: Household, query: TransactionQuery, group?: string, counted?: string) => {
  params = queryToParams(query);
  if (group) params.set("group", group);
  if (counted) params.set("counted", counted);
  const html = inContext(house, <Transactions />);
  const v = shared(house, "transactions", { query, group, counted });

  expect(webList(html)).toEqual(listTokens(v));
  expect(html.includes("No results")).toBe(v.empty !== null);
  if (v.toReview) expect(tokens(html).join("")).toContain(v.toReview);
  if (v.scope)
    expect(tokens(element(html, /<div class="hero-fig/))).toEqual([v.scope.label, v.scope.value]);
  expect(attributes(html, "data-tx-id")).toEqual(
    v.groups.flatMap((g: Shown) => g.rows.map((r: Shown) => r.id)),
  );
};

const checkDetail = (house: Household, id: string) => {
  const snapshot = presentAccounts(house.snapshot);
  const tx = snapshot.transactions.find((t) => t.id === id) as never as Shown;
  const links = snapshot.paybackLinks ?? [];
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const linked = links.find((l) => l.confirmed && l.paybackId === id)?.chargeId;
  const noop = async () => {};
  const html = inContext(
    house,
    <Panel
      tx={tx as never}
      categories={snapshot.categories}
      tags={snapshot.tags ?? []}
      net={paybackNet(tx as never, links, byId)}
      charges={
        snapshot.transactions.filter(
          (t) =>
            t.id === linked &&
            snapshot.categories.find((c) => c.id === t.categoryId)?.kind !== "income",
        ) as never
      }
      paybackChargeId={linked ?? ""}
      onSetPayback={noop}
      onSetTags={noop}
      onCreateTag={noop as never}
      onSave={noop}
      onRenameAll={noop as never}
      onSetRecurring={noop}
      onAddBill={noop}
      onEditLines={noop}
      onClose={() => {}}
    />,
  );
  const v = shared(house, "transaction", { id });
  const shown = tokens(html);
  const inOrder = present(
    v.title,
    v.amount.text,
    v.badge,
    ...v.source.flatMap((s: Shown) => [s.label, s.value]),
    v.dateLabel,
    v.category?.name,
    ...v.splits.flatMap((s: Shown) => [s.category, s.amount]),
    v.rule?.label,
    v.rule?.name,
    v.payback?.linked?.title,
    v.net?.label,
    v.net?.value,
    ...v.toggles.map((t: Shown) => t.label),
    v.addBill,
  );
  let at = 0;
  for (const expected of inOrder) {
    const found = shown.indexOf(expected, at);
    expect(found, `${expected} in ${shown.join(" | ")}`).toBeGreaterThanOrEqual(0);
    at = found;
  }
  expect(shown.includes("Never posted")).toBe(neverPostedIds(snapshot).has(id));
  expect(shown.includes("Set by rule")).toBe(v.rule !== null);
  const rule = snapshot.rules.find((r) => r.id === v.rule?.id);
  if (rule) {
    expect(v.rule.name).toBe(whenView(rule, snapshot.accounts).main);
    expect(shown.join("")).toContain(v.rule.name);
  }
  expect(shown.includes("Payback")).toBe(v.payback !== null);
  expect(shown.includes("Add bill")).toBe(v.addBill !== null);
  expect(attributes(html, "aria-pressed")).toEqual(v.toggles.map((t: Shown) => String(t.on)));
  if (v.net) expect(shown.join("")).toContain(v.net.details);
  if (v.deleteEffects) expect(shown.join("")).toContain(v.deleteEffects);
};

const check = (house: Household) => {
  checkList(house, {});
  checkList(house, {}, "category");
  checkList(house, { text: "a" });
  checkList(house, { reviewed: false, direction: "out" }, "category");
  checkList(house, {}, undefined, house.month);
};

describe("transactions read the same on web and in the shared view", { timeout: 120_000 }, () => {
  const all = households();

  it("matches the demo list and every demo row", () => {
    const [demo] = all as [Household];
    check(demo);
    for (const t of demo.snapshot.transactions.slice(0, 120)) checkDetail(demo, t.id);
  }, 120_000);

  it("drops the dates web drops from a query", () => {
    const [demo] = all as [Household];
    for (const query of [
      { from: "2026-12-20", to: "2026-12-01" },
      { from: "garbage" },
      { to: "2026-02-31" },
    ]) {
      const web = paramsToQuery(new URLSearchParams(query));
      const v = shared(demo, "transactions", { query });
      expect(v.filters.query).toEqual(web);
      expect(v.groups).toEqual(shared(demo, "transactions", { query: web }).groups);
    }
    const hostile = { text: 5, categoryIds: "food", minCents: "1", direction: "up" };
    expect(shared(demo, "transactions", { query: hostile }).filters.query).toEqual({});
  });

  it("opens the parent row from a split part", () => {
    const [demo] = all as [Household];
    const [first] = demo.snapshot.transactions;
    const whole = shared(demo, "transaction", { id: first?.id });
    expect(shared(demo, "transaction", { id: `${first?.id}#1` })).toEqual(whole);
  });

  it("matches 200 generated households", () => {
    for (const house of all.slice(1)) {
      check(house);
      for (const t of house.snapshot.transactions.slice(0, 4)) checkDetail(house, t.id);
    }
  }, 300_000);
});
