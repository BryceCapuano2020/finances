import { type Duplicates, duplicatesView, historyStart } from "@finances/core";
import { views } from "@finances/views";
import { demoDuplicates } from "@finances/views/connections/demo-duplicates";
import { demoPlaidItems } from "@finances/views/connections/demo-items";
import { presentAccounts } from "@finances/views/present-accounts";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import published from "../../../public/demo-duplicates.json";
import type { Data } from "../../data.tsx";
import type { PlaidItem } from "../../lib/plaid.ts";
import { type Household, households } from "./households.ts";
import { attributes, element, tokens } from "./html.ts";

let found: Duplicates = { groups: [], totalCents: 0 };
let BankRow: typeof import("../../screens/connections/BankRow.tsx").BankRow;
let AccountsPanel: typeof import("../../screens/connections/AccountsPanel.tsx").AccountsPanel;
let ReviewAccount: typeof import("../../screens/connections/ReviewAccount.tsx").ReviewAccount;
let DuplicatesScreen: typeof import("../../screens/connections/Duplicates.tsx").Duplicates;
let Connections: typeof import("../../screens/Connections.tsx").Connections;
let RefreshButton: typeof import("../../components/RefreshButton.tsx").RefreshButton;
let DataContext: typeof import("../../data.tsx").DataContext;
let setShowCents: typeof import("../../lib/format.ts").setShowCents;
let review: typeof import("../../lib/plaidReview.ts");

beforeAll(async () => {
  vi.resetModules();
  vi.doMock("../../screens/connections/PlaidItems.tsx", () => ({ PlaidItems: () => null }));
  vi.doMock("../../hooks/usePlaidConnect.ts", () => ({
    usePlaidConnect: () => ({ error: "", detail: "", busy: false, connect: () => {} }),
  }));
  vi.doMock("../../hooks/useDuplicates.ts", () => ({
    useDuplicates: () => ({
      view: duplicatesView(found, !showCents),
      status: "ready",
      busy: false,
      merge: () => {},
      retry: () => {},
    }),
  }));
  ({ BankRow } = await import("../../screens/connections/BankRow.tsx"));
  ({ AccountsPanel } = await import("../../screens/connections/AccountsPanel.tsx"));
  ({ ReviewAccount } = await import("../../screens/connections/ReviewAccount.tsx"));
  ({ Duplicates: DuplicatesScreen } = await import("../../screens/connections/Duplicates.tsx"));
  ({ Connections } = await import("../../screens/Connections.tsx"));
  ({ RefreshButton } = await import("../../components/RefreshButton.tsx"));
  ({ DataContext } = await import("../../data.tsx"));
  ({ setShowCents } = await import("../../lib/format.ts"));
  review = await import("../../lib/plaidReview.ts");
});

afterAll(() => {
  setShowCents(false);
  vi.doUnmock("../../screens/connections/PlaidItems.tsx");
  vi.doUnmock("../../hooks/usePlaidConnect.ts");
  vi.doUnmock("../../hooks/useDuplicates.ts");
  vi.resetModules();
});

type Shown = Record<string, any>;
let showCents = false;

const nowOf = (house: Household) => `${house.today}T08:00:00Z`;

const inContext = (house: Household, children: ReactNode, plaidItems: PlaidItem[] = []): string => {
  showCents = house.snapshot.preferences?.showCents === true;
  setShowCents(showCents);
  const data = {
    snapshot: presentAccounts(house.snapshot),
    allAccounts: house.snapshot.accounts,
    syncs: { monarch: { ok: true, finishedAt: `${house.today}T06:00:10Z` } },
    nowMs: Date.parse(nowOf(house)),
    demo: false,
    plaidItems,
    today: house.today,
    historyFrom: historyStart(house.today),
  } as unknown as Data;
  return renderToString(<DataContext.Provider value={data}>{children}</DataContext.Provider>);
};

const view = (house: Household, name: string, params: Record<string, unknown>): Shown => {
  showCents = house.snapshot.preferences?.showCents === true;
  return views[name]?.({ snapshot: house.snapshot, today: house.today }, params) as Shown;
};

const ERRORS = [null, "ITEM_LOGIN_REQUIRED", "INSTITUTION_DOWN", "USER_PERMISSION_REVOKED"];
const STATUSES = ["live", "live", "paused", "preview", "linking"] as const;

const itemsFor = (house: Household, seed: number): PlaidItem[] =>
  [...new Set(house.snapshot.accounts.map((a) => a.institution))].map((institutionName, i) => {
    const n = seed + i;
    return {
      itemId: `item-${i}`,
      institutionName,
      error: ERRORS[n % ERRORS.length] ?? null,
      createdAt: nowOf(house),
      status: STATUSES[n % STATUSES.length] ?? "live",
      consentExpiresAt: n % 6 === 0 ? "2030-01-02T00:00:00Z" : null,
      lastSyncedAt: n % 7 === 0 ? null : `${house.month}-0${1 + (n % 9)}T05:00:00Z`,
      syncRequested: false,
      historyReady: n % 2 === 0,
      newAccounts: n % 3 === 0,
      ...(n % 4 === 0 ? { waiting: true } : {}),
      ...(n % 11 === 0 ? { matching: true } : {}),
      ...(n % 5 === 0 ? { historyPercent: n % 100 } : {}),
    };
  });

const ACTIONS: Record<string, string> = {
  review: "Review",
  finish: "Finish linking",
  signin: "Sign in",
  reconnect: "Reconnect",
  add: "Add account",
  resume: "Resume",
  remove: "Remove",
};

const present = (...list: unknown[]): string[] =>
  list.filter((t) => t !== null && t !== undefined && t !== "" && t !== false).map(String);

const noop = () => {};

const checkBanks = (house: Household, items: PlaidItem[]) => {
  const shown = view(house, "connections", {
    items: JSON.stringify({ items }),
    now: nowOf(house),
  });
  const snapshot = presentAccounts(house.snapshot);
  for (const [i, item] of items.entries()) {
    const bank = shown.banks[i];
    const accounts = snapshot.accounts.filter(
      (a) =>
        (a.source === "plaid" || a.source === "manual") &&
        a.institution === item.institutionName &&
        !a.closedOn,
    );
    const html = inContext(
      house,
      <BankRow
        item={item}
        accountCount={accounts.length}
        nowMs={Date.parse(nowOf(house))}
        expanded={false}
        unavailable={false}
        title={undefined}
        panel={null}
        onToggle={noop}
        onReview={noop}
        onSignIn={noop}
        onAddAccounts={noop}
        onResume={noop}
        onRemove={noop}
      />,
    );
    expect(attributes(html, "aria-label")).toContain(bank.status.label);
    const from = tokens(html);
    expect(from.slice(from.indexOf(bank.name), from.lastIndexOf("Accounts"))).toEqual(
      present(
        bank.name,
        bank.newAccounts && "New accounts",
        bank.meta.label,
        bank.meta.value,
        "Accounts",
        bank.count,
        ...bank.actions.map((a: string) => ACTIONS[a]),
      ),
    );
    const panel = inContext(
      house,
      <AccountsPanel accounts={accounts} onKeep={noop} onRemove={noop} add={undefined} />,
    );
    expect(tokens(panel)).toEqual(
      [
        ...bank.accounts.flatMap((a: Shown) =>
          present(
            a.name,
            a.mask,
            a.notListed && "Not listed by bank",
            a.notListed && "Close account",
            a.byStatement ? "By statement" : "Keep by statement",
          ),
        ),
        "Remove bank",
      ].filter((t) => t !== "<i></i>"),
    );
  }
};

const checkRefresh = (house: Household, items: PlaidItem[]) => {
  const shown = view(house, "connections", { items: JSON.stringify({ items }) });
  const button = inContext(house, <RefreshButton />, items);
  expect(button !== "").toBe(shown.canRefresh);
};

const checkSources = (house: Household) => {
  const shown = view(house, "connections", {
    items: '{"items":[]}',
    syncs: JSON.stringify({ monarch: { ok: true, finishedAt: `${house.today}T06:00:10Z` } }),
  });
  const html = inContext(house, <Connections />);
  const row = element(html, /<div class="conn-row"/);
  const [source] = shown.sources;
  expect(tokens(row)).toEqual(present(source.name, source.fed, source.imported));
  expect(attributes(row, "aria-label")).toEqual([source.status.label]);
};

const duplicatesFor = (house: Household): Duplicates => {
  const rows = house.snapshot.transactions.slice(0, 12);
  const pair = (t: (typeof rows)[number], i: number) => ({
    keepId: `keep-${t.id}`,
    removeId: `remove-${t.id}`,
    amountCents: t.amountCents,
    daysApart: 0,
    carries: [[], ["notes", "tags"], ["merchant_kept", "count_as_spending"]][i % 3] ?? [],
    keep: { date: t.date, merchant: t.merchant },
    remove: { date: t.date, merchant: i % 4 === 0 ? `${t.merchant} West` : t.merchant },
    ...(i % 5 === 0 ? { byHand: true } : {}),
  });
  const accountId = house.snapshot.accounts[0]?.id ?? "a1";
  return {
    totalCents: 0,
    groups: rows.length
      ? [
          {
            accountId,
            from: house.today,
            to: house.today,
            pairs: rows.slice(0, 8).map(pair),
            tied: rows.slice(8).map(pair),
          },
        ]
      : [],
  };
};

const rowTokens = (rows: Shown[]) =>
  rows.flatMap((r) =>
    present(
      r.keep.label,
      r.keep.title,
      r.keep.date,
      r.remove?.label,
      r.remove?.title,
      r.remove?.date,
      r.byHand && "Added by hand",
      r.carries.length > 0 && "<i></i>",
      r.carries.length > 0 && "Carries over",
      ...r.carries,
      r.amount.text,
    ),
  );

const checkDuplicates = (house: Household) => {
  found = duplicatesFor(house);
  const shown = view(house, "duplicates", { found: "", duplicates: JSON.stringify(found) });
  if (shown.state !== "ready") return;
  const html = inContext(house, <DuplicatesScreen />);
  const groups = (list: Shown[]) => list.flatMap((g) => [g.name, ...rowTokens(g.rows)]);
  expect(tokens(element(html, /<div class="dup">/)).filter((t) => t !== "<i></i>")).toEqual(
    [
      "Selected",
      shown.selected,
      "Total",
      shown.total,
      shown.merge,
      ...groups(shown.sure),
      ...(shown.tied.length ? ["Not sure", ...groups(shown.tied)] : []),
    ].filter((t) => t !== "<i></i>"),
  );
  const entry = view(house, "connections", {
    items: '{"items":[]}',
    duplicates: JSON.stringify(found),
  }).duplicates;
  const card = element(inContext(house, <Connections />), /<section class="dup-entry"/);
  expect(tokens(card)).toEqual(
    present(
      "Duplicates",
      entry.count.label,
      entry.count.value,
      entry.total?.label,
      entry.total?.value,
      "Review",
      "duplicates",
    ),
  );
};

const checkReview = (house: Household, itemId: string) => {
  const preview = JSON.stringify({ accounts: linkAccounts(itemId) });
  const shown = view(house, "linkReview", { itemId, preview, items: '{"items":[]}' });
  const accounts = linkAccounts(itemId);
  const picks = review.initialPicks(accounts);
  const accepted = review.defaultAccepted(accounts);
  const nameOf = (id: string) => house.snapshot.accounts.find((a) => a.id === id)?.name;
  expect(shown.accounts).toHaveLength(accounts.length);
  for (const [i, account] of accounts.entries()) {
    const a = shown.accounts[i];
    const html = inContext(
      house,
      <ReviewAccount
        account={account}
        pick={picks[account.plaidAccount]}
        accepted={accepted}
        nameOf={nameOf}
        onPick={noop}
        onToggleLikely={noop}
      />,
    );
    const table = (title: string, rows: Shown[]) =>
      rows.length
        ? [
            title,
            "Date",
            "Merchant",
            "Amount",
            ...rows.flatMap((r) => present(r.date, r.name, r.amount.text)),
          ]
        : [];
    const side = (s: Shown | undefined) => (s ? present(s.name, s.amount.text) : []);
    expect(tokens(html).filter((t) => t !== "<i></i>")).toEqual(
      present(
        a.name,
        a.mask && `Ending ${a.mask}`,
        a.tag.label,
        "Matches",
        ...a.options.map((o: Shown) => o.label),
        ...a.figures.flatMap((f: Shown) => [f.label, f.value]),
        a.balance && "Balance",
        a.balance?.label,
        a.hasRows && "Rows",
        ...(a.likely.length
          ? [
              "Likely",
              "Same",
              "Date",
              "Ingot",
              "Bank",
              ...a.likely.flatMap((p: Shown) => [p.date, ...side(p.ledger), ...side(p.bank)]),
            ]
          : []),
        ...table("Only in Ingot", a.onlyIngot),
        ...table("Only at bank", a.onlyBank),
      ),
    );
  }
};

let linkAccounts: (itemId: string) => import("../../lib/plaidReview.ts").ReviewAccount[];

beforeAll(async () => {
  const { demoLinkPreview } = await import("../../fixturePlaid.ts");
  linkAccounts = (itemId) => demoLinkPreview(itemId).accounts;
});

describe("connections reads the same on web and in the shared views", () => {
  const all = households();

  it("keeps the demo duplicates the same as the published file", () => {
    expect(demoDuplicates).toEqual(published);
  });

  it("matches the demo banks, sources, duplicates and review", () => {
    const [demo] = all as [Household];
    checkBanks(demo, demoPlaidItems());
    checkSources(demo);
    checkRefresh(demo, demoPlaidItems());
    checkRefresh(demo, []);
    checkDuplicates(demo);
    checkReview(demo, "item1");
    checkReview(demo, "item5");
  });

  it("matches 200 generated households", () => {
    for (const [seed, house] of all.slice(1).entries()) {
      checkBanks(house, itemsFor(house, seed));
      checkRefresh(house, itemsFor(house, seed));
      if (house.snapshot.accounts.some((a) => a.source === "monarch")) checkSources(house);
      checkDuplicates(house);
      checkReview(house, seed % 2 ? "item1" : "item5");
    }
  }, 300_000);
});
