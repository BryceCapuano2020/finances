import {
  addDays,
  type ChangeBatch,
  DEMO_TODAY,
  demoAccountHistory,
  demoInvestments,
  demoNetWorthByAccount,
  historyStart,
  type NameOf,
  type NetWorthBandPoint,
} from "@finances/core";
import { views } from "@finances/views";
import { demoBanks } from "@finances/views/account-sources";
import { nameLookup } from "@finances/views/activity/log";
import { presentAccounts } from "@finances/views/present-accounts";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Data } from "../../data.tsx";
import { demoPlaidItems } from "../../fixtures.ts";
import { type Household, households } from "./households.ts";
import { attributes, element, tokens } from "./html.ts";

type Shown = Record<string, any>;

interface Feed {
  netWorth: NetWorthBandPoint[];
  history: ReturnType<typeof demoAccountHistory>;
  banks: ReturnType<typeof demoBanks>;
  investments: ReturnType<typeof demoInvestments>;
}

let range = "1Y";
let feed: Feed;
let Accounts: typeof import("../../screens/Accounts.tsx").Accounts;
let AccountObject: typeof import("../../screens/objects/AccountObject.tsx").AccountObject;
let WealthTimeline: typeof import("../../components/WealthTimeline.tsx").WealthTimeline;
let DataContext: typeof import("../../data.tsx").DataContext;
let setShowCents: typeof import("../../lib/format.ts").setShowCents;
let wealthTimeline: typeof import("@finances/core").wealthTimeline;
let changes: ChangeBatch[] = [];
let nameOf: NameOf = () => undefined;

beforeAll(async () => {
  vi.resetModules();
  vi.doMock("../../router.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../router.ts")>()),
    useLocation: () => ({ path: "/wealth", params: new URLSearchParams({ range }) }),
    useParam: () => null,
  }));
  vi.doMock("../../components/Reveal.tsx", () => ({
    Reveal: ({ children }: { children: unknown }) => children,
  }));
  vi.doMock("../../hooks/useAccountHistory.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../hooks/useAccountHistory.ts")>()),
    useAccountHistory: () => ({ rows: feed.history, status: "ready", retry: () => {} }),
  }));
  vi.doMock("../../hooks/useInvestments.ts", () => ({
    useInvestments: () => ({ data: feed.investments, error: "" }),
  }));
  vi.doMock("../../hooks/useActivity.ts", () => ({
    useActivity: () => ({ batches: changes, status: "ready", busyId: null, nameOf }),
  }));
  ({ Accounts } = await import("../../screens/Accounts.tsx"));
  ({ AccountObject } = await import("../../screens/objects/AccountObject.tsx"));
  ({ WealthTimeline } = await import("../../components/WealthTimeline.tsx"));
  ({ DataContext } = await import("../../data.tsx"));
  ({ setShowCents } = await import("../../lib/format.ts"));
  ({ wealthTimeline } = await import("@finances/core"));
  vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
});

const RANGES = ["1M", "3M", "6M", "YTD", "1Y", "ALL"];
const SCENARIOS = [null, "no-flows", "no-prices", "single-point"];

const messy = (house: Household, n: number): Household => ({
  ...house,
  snapshot: {
    ...house.snapshot,
    accounts: house.snapshot.accounts.map((a, i) => ({
      ...a,
      ...((n + i) % 5 === 0
        ? { userName: `Renamed account number ${n} with a long name ${i}` }
        : {}),
      ...((n + i) % 7 === 0 ? { hidden: true } : {}),
      ...((n + i) % 11 === 3 ? { closedOn: house.today } : {}),
      ...((n + i) % 9 === 4
        ? { source: "plaid" as const, bankLastReportedOn: addDays(house.today, -9) }
        : {}),
      ...((n + i) % 4 === 1
        ? { updatedAt: `${addDays(house.today, -((n + i) % 30))}T08:00:00Z` }
        : {}),
    })),
  },
});

const feedFor = ({ snapshot, today }: Household, n: number): Feed => {
  const open = snapshot.accounts;
  const points = Array.from({ length: 1 + ((n * 37) % 500) }, (_, i) => {
    const back = ((n * 37) % 500) - i;
    const cashCents = 500_000 + ((i * 7_919 + n) % 90_000) - (n % 3 === 0 ? 700_000 : 0);
    const investmentsCents = n % 4 === 0 ? 0 : 1_200_000 + ((i * 104_729) % 250_000);
    const liabilitiesCents = -((i * 3_571) % 400_000);
    return {
      date: addDays(today, -back),
      cashCents,
      investmentsCents,
      otherCents: n % 6 === 0 ? 300_000 : 0,
      assetsCents: cashCents + investmentsCents + (n % 6 === 0 ? 300_000 : 0),
      liabilitiesCents,
    };
  });
  return {
    netWorth: points,
    history: open.flatMap((a, k) =>
      Array.from({ length: (n + k) % 9 }, (_, i) => ({
        accountId: a.id,
        date: addDays(today, -i * 3),
        balanceCents: a.balanceCents + i * 1_234,
      })),
    ),
    banks: open.slice(0, 3).map((a, k) => ({
      institutionName: a.institution,
      createdAt: `${addDays(today, -200)}T00:00:00Z`,
      lastSyncedAt: `${addDays(today, -((n + k) % 8))}T02:00:00Z`,
      error: (n + k) % 6 === 0 ? "ITEM_LOGIN_REQUIRED" : null,
    })),
    investments: demoInvestments(
      addDays(today, -365),
      today,
      SCENARIOS[n % SCENARIOS.length] ?? null,
      snapshot.accounts.filter((a) => a.type === "investment" && a.hidden).map((a) => a.id),
    ),
  };
};

const demoFeed = (): Feed => ({
  netWorth: demoNetWorthByAccount(true),
  history: demoAccountHistory(addDays(DEMO_TODAY, -90), DEMO_TODAY),
  banks: demoBanks(),
  investments: demoInvestments(addDays(DEMO_TODAY, -365), DEMO_TODAY),
});

const cases = (): { house: Household; feed: Feed; range: string }[] => {
  const all = households();
  return all.map((house, n) => {
    if (n === 0) return { house, feed: demoFeed(), range: "1Y" };
    const changed = messy(house, n);
    return {
      house: changed,
      feed: feedFor(changed, n),
      range: RANGES[n % RANGES.length] as string,
    };
  });
};

const change = (id: string, field: string, before: unknown, after: unknown) => ({
  entity: "account" as const,
  entityId: id,
  label: "Account",
  field,
  before: before as never,
  after: after as never,
});

const changesFor = (id: string): ChangeBatch[] => [
  {
    id: "b3",
    at: "2026-12-09T10:00:00Z",
    actor: { kind: "user" },
    rows: [change(id, "user_name", null, "Bills")],
  },
  {
    id: "b2",
    at: "2026-12-08T10:00:00Z",
    actor: { kind: "agent", name: "Assistant" } as never,
    rows: [change(id, "hidden", 0, 1)],
    undoneBy: "u",
  },
  {
    id: "b1",
    at: "2026-12-01T10:00:00Z",
    actor: { kind: "sync", source: "plaid" } as never,
    rows: [change(id, "balance_cents", 100, 250_000)],
  },
];

const historyTokens = (history: Shown[]) =>
  history.flatMap((h) =>
    present(
      h.date,
      h.field,
      h.from,
      h.to,
      h.actor,
      h.undone ? "Undone" : h.canUndo ? "Undo" : null,
    ),
  );

const nowMs = (today: string) => Date.parse(`${today}T08:00:00Z`);

const inContext = (house: Household, children: React.ReactNode): string => {
  setShowCents(house.snapshot.preferences?.showCents === true);
  const data = {
    snapshot: presentAccounts(house.snapshot),
    allAccounts: house.snapshot.accounts,
    netWorth: feed.netWorth,
    plaidItems: feed.banks,
    backfill: true,
    demo: false,
    today: house.today,
    nowMs: nowMs(house.today),
    historyFrom: historyStart(house.today),
    editSnapshot: async () => {},
    patchTransaction: async () => {},
  } as unknown as Data;
  return renderToString(<DataContext.Provider value={data}>{children}</DataContext.Provider>);
};

const sent = (accountIds: string[]) => ({
  netWorth: JSON.stringify(feed.netWorth),
  history: JSON.stringify(feed.history),
  banks: JSON.stringify({ items: feed.banks }),
  investments: JSON.stringify(feed.investments),
  "returns-1Y": JSON.stringify(feed.investments),
  ...Object.fromEntries(
    accountIds.map((id) => [`changes-${id}`, JSON.stringify({ batches: changes })]),
  ),
});

const shared = (house: Household, name: string, params: object): Shown =>
  views[name]?.(
    { snapshot: house.snapshot, today: house.today },
    {
      nowMs: nowMs(house.today),
      data: sent(house.snapshot.accounts.map((a) => a.id)),
      ...params,
    },
  ) as Shown;

const present = (...list: unknown[]): string[] =>
  list.filter((t) => t !== null && t !== undefined && t !== "").map(String);

const rowsOf = (html: string): string[] => html.match(/<tr[\s>][\s\S]*?<\/tr>/g) ?? [];

const listTokens = (html: string): string[] =>
  rowsOf(html)
    .filter((r) => !r.includes('scope="col"'))
    .flatMap(tokens);

const sharedList = (view: Shown): string[] =>
  view.groups.flatMap((g: Shown) => [
    ...g.rows.flatMap((r: Shown) =>
      present(
        r.venmo || r.logo ? null : r.initials,
        r.name,
        r.notListed ? "Not listed by bank" : null,
        r.notListed ? "Close account" : null,
        r.institution,
        r.age.figure,
        r.balance,
      ),
    ),
    ...(g.total === null ? [] : ["Total", g.total]),
  ]);

// The web drops the value tile when its chart prints the same value at the end of the line.
const valueAtChartEnd = (html: string): boolean =>
  !investmentTokens(html).includes("Portfolio value");

const sharedByAccount = (view: Shown): string[] =>
  (view.investments?.byAccount ?? []).flatMap((r: Shown) =>
    present(
      r.name,
      r.since,
      r.value,
      r.marketArrow === "up" ? "Up" : r.marketArrow === "down" ? "Down" : null,
      r.marketChange,
      r.return,
    ),
  );

const headTokens = (html: string) => tokens(element(html, /<div class="tile">/));

const investmentTokens = (html: string) =>
  tokens(element(element(html, /<section class="investments"/), /<div class="tiles"/));

afterAll(() => {
  setShowCents(false);
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("wealth parity with web", { timeout: 120_000 }, () => {
  it("shows the same figures, accounts and investments", () => {
    for (const [n, each] of cases().entries()) {
      feed = each.feed;
      range = each.range;
      const html = inContext(each.house, <Accounts />);
      const view = shared(each.house, "wealth", { range });
      const at = `household ${n}`;
      const byAccount = html.match(/<table class="by-account"[\s\S]*?<\/table>/)?.[0] ?? "";
      expect(sharedList(view), at).toEqual(listTokens(html.replace(byAccount, "")));
      expect(sharedByAccount(view), at).toEqual(listTokens(byAccount));
      const card = element(html, /<section class="card networth"/);
      expect(
        present("Net worth", view.netWorth.value, view.netWorth.change?.text, view.netWorth.since),
        at,
      ).toEqual(headTokens(card).filter((t) => t !== view.netWorth.leftOut));
      if (view.netWorth.leftOut) expect(tokens(card), at).toContain(view.netWorth.leftOut);
      expect(view.stale?.label.split(" ")[0], at).toEqual(
        tokens(element(card, /<div class="stale"/))
          .join(" ")
          .match(/(\d+) +accounts? +stale/)?.[1],
      );
      if (view.stale) expect(tokens(card), at).toContain(view.stale.names);
      expect(
        view.investments?.tiles
          .filter((t: Shown) => t.label !== "Portfolio value" || !valueAtChartEnd(html))
          .flatMap((t: Shown) =>
            present(t.label, t.arrow === "up" ? "Up" : t.arrow ? "Down" : null, t.value, t.sub),
          ) ?? [],
        at,
      ).toEqual(investmentTokens(html));
      expect(view.hidden?.count, at).toEqual(
        Number(tokens(element(html, /<button[^>]*class="[^"]*page-toggle/))[1]) || undefined,
      );
      expect(
        view.groups.flatMap((g: Shown) => g.rows.map((r: Shown) => r.spark.length > 1)),
        at,
      ).toEqual(
        rowsOf(html.replace(byAccount, ""))
          .filter((r) => !r.includes('scope="col"') && !r.includes(">Total<"))
          .map((r) => r.includes("balance, 90 days")),
      );
    }
  });

  it("shows the demo banks that web shows", () => {
    const web = new Map(demoPlaidItems().map((i) => [i.institutionName, i]));
    for (const { institutionName, createdAt, lastSyncedAt, error } of demoBanks())
      expect(web.get(institutionName)).toMatchObject({ createdAt, lastSyncedAt, error });
  });

  it("lists the same timeline rows in the table", () => {
    for (const [n, each] of cases().entries()) {
      feed = each.feed;
      range = each.range;
      const view = shared(each.house, "wealth", { range });
      if (!view.table) continue;
      const presented = presentAccounts(each.house.snapshot);
      const timeline = wealthTimeline(
        each.feed.netWorth,
        presented.accounts,
        each.house.today,
        range as never,
      );
      const html = inContext(
        each.house,
        <WealthTimeline timeline={timeline} range={range as never} table />,
      );
      expect(
        [
          "Date",
          ...view.table.columns,
          ...view.table.rows.flatMap((r: Shown) => present(r.date, r.year, ...r.values)),
        ],
        `household ${n}`,
      ).toEqual(tokens(element(html, /<table/)).slice(1));
    }
  });

  it("shows the same account page", () => {
    for (const [n, each] of cases().entries()) {
      feed = each.feed;
      for (const account of each.house.snapshot.accounts) {
        changes = changesFor(account.id);
        nameOf = nameLookup(each.house.snapshot.categories, each.house.snapshot.tags);
        const view = shared(each.house, "account", { id: account.id });
        const html = inContext(
          each.house,
          <AccountObject id={account.id} variant="page" onClose={() => {}} />,
        );
        const at = `household ${n}, ${account.id}`;
        const page = view.account;
        expect(page === null, at).toBe(html === "" || !html.includes("obj-props"));
        if (!page) continue;
        const props = tokens(element(html, /<div class="obj-props"/));
        expect(
          present("Institution", page.institution, "Type", page.type, "Updated", page.age.figure),
          at,
        ).toEqual(props);
        expect(attributes(html, "data-holding"), at).toEqual(
          page.holdings.map((h: Shown) => h.symbol).filter((s: string) => s !== "Cash and other"),
        );
        const listed = tokens(element(html, /<div class="obj-tx"/));
        const mine = page.days.flatMap((d: Shown) => [
          d.title,
          ...present(d.total?.text),
          ...d.rows.flatMap((r: Shown) => present(r.title, r.amount.text)),
        ]);
        let from = 0;
        for (const token of mine) {
          const found = listed.indexOf(token, from);
          expect(found, `${at}: ${token} in ${listed.join("|")}`).toBeGreaterThanOrEqual(0);
          from = found + 1;
        }
        expect(tokens(html), at).toContain(page.balance);
        const returns = html.includes("returns-tiles")
          ? tokens(element(html, /<div class="tiles returns-tiles"/))
          : [];
        expect(
          (page.returns?.figures ?? []).flatMap((f: Shown) =>
            present(f.label, f.arrow === "up" ? "Up" : f.arrow ? "Down" : null, f.value),
          ),
          at,
        ).toEqual(returns);
        expect(historyTokens(page.history), at).toEqual(
          tokens(element(html, /<ul class="obj-history"/)),
        );
      }
    }
  });
});
