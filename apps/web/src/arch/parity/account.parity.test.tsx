import {
  type ChangeBatch,
  type DatedBalance,
  DEMO_TODAY,
  demoSnapshot,
  type Snapshot,
} from "@finances/core";
import { views } from "@finances/views";
import { nameLookup } from "@finances/views/activity/log";
import { presentAccounts } from "@finances/views/present-accounts";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Data } from "../../data.tsx";
import { element, section, tokens } from "./html.ts";
import { stubbedWindow } from "./object-web.ts";

const base = demoSnapshot();
const today = DEMO_TODAY;
const nowMs = Date.parse(`${today}T08:00:00Z`);
const fresh = `${today}T07:00:00Z`;
const template = base.accounts[0] as Snapshot["accounts"][number];
const spending = base.transactions[0] as Snapshot["transactions"][number];

const account = (id: string, over: Partial<Snapshot["accounts"][number]>) => ({
  ...template,
  id,
  externalId: id,
  name: `Sample ${id}`,
  institution: `${id} house`,
  source: "plaid" as const,
  updatedAt: fresh,
  ...over,
});

const accounts = [
  account("bank", { type: "cash", balanceCents: 111100 }),
  account("card", { type: "credit", balanceCents: -22200 }),
  account("brokerage", { type: "investment", balanceCents: 333300 }),
  account("stale", { type: "cash", balanceCents: 44400, updatedAt: "2001-03-01T00:00:00Z" }),
];

const banks = accounts.map((a) => ({
  institutionName: a.institution,
  createdAt: "2001-03-01T00:00:00Z",
  lastSyncedAt: a.id === "stale" ? "2001-03-02T00:00:00Z" : fresh,
  error: null,
}));

const transactions = accounts.flatMap((a, i) =>
  [1, 2].map((n) => ({
    ...spending,
    id: `${a.id}-${n}`,
    accountId: a.id,
    date: today,
    merchant: `Sample Stall ${i}${n}`,
    rawDescription: "",
    amountCents: -13 * (i + 1) * n,
    pending: false,
  })),
);

const snapshot: Snapshot = {
  ...base,
  accounts,
  transactions,
  transferPairs: [],
  paybackLinks: [],
  holdings: [
    {
      accountId: "brokerage",
      symbol: "SMPL",
      quantity: 2,
      valueCents: 333300,
      costBasisCents: null,
    },
  ],
};

const history: DatedBalance[] = accounts.flatMap((a) =>
  [5, 4, 3, 2, 1].map((back) => ({
    accountId: a.id,
    date: new Date(Date.parse(today) - back * 86_400_000).toISOString().slice(0, 10),
    balanceCents: a.balanceCents - back * 11,
  })),
);

const batchesOf = (id: string): ChangeBatch[] =>
  ["First", "Second"].map((after, i) => ({
    id: `${id}-b${i}`,
    at: "2001-03-09T03:00:00Z",
    actor: { kind: "user" },
    rows: [{ entity: "account", entityId: id, field: "userName", before: null, after }],
    ...(i === 1 ? { undoneBy: "later" } : {}),
  }));

let shownId = "";
let AccountObject: typeof import("../../screens/objects/AccountObject.tsx").AccountObject;
let DataContext: typeof import("../../data.tsx").DataContext;

const PlainSparkline = ({ values }: { values: (number | null)[] }) => (
  <b>{JSON.stringify(values)}</b>
);

const PlainLayout = ({ name, figure, children }: Parts) => (
  <div>
    <header>
      <span>{name}</span>
      <span>{figure.format(figure.cents)}</span>
    </header>
    {children}
  </div>
);

const PlainSection = ({ title, children }: Parts) => (
  <section aria-label={title}>{children}</section>
);

beforeAll(async () => {
  vi.stubGlobal("window", stubbedWindow());
  vi.resetModules();
  vi.doMock("../../router.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../router.ts")>()),
    useLocation: () => ({ path: "/", params: new URLSearchParams() }),
  }));
  vi.doMock("../../hooks/useAccountHistory.ts", () => ({
    SPARK_DAYS: 90,
    useAccountHistory: () => ({ rows: history, status: "ready", retry: () => {} }),
  }));
  vi.doMock("../../hooks/useActivity.ts", () => ({
    useActivity: () => ({
      batches: batchesOf(shownId),
      nameOf: nameLookup(snapshot.categories, snapshot.tags),
      busyId: null,
      status: "ready",
      retry: () => {},
      undo: () => {},
    }),
  }));
  vi.doMock("../../charts/Sparkline.tsx", () => ({ Sparkline: PlainSparkline }));
  vi.doMock("../../components/object/ObjectLayout.tsx", () => ({
    ObjectLayout: PlainLayout,
    ObjectSection: PlainSection,
  }));
  ({ AccountObject } = await import("../../screens/objects/AccountObject.tsx"));
  ({ DataContext } = await import("../../data.tsx"));
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.doUnmock("../../router.ts");
  vi.doUnmock("../../hooks/useAccountHistory.ts");
  vi.doUnmock("../../hooks/useActivity.ts");
  vi.doUnmock("../../charts/Sparkline.tsx");
  vi.doUnmock("../../components/object/ObjectLayout.tsx");
  vi.resetModules();
});

type Shared = Record<string, any>;
type Shown = { name: string; figure: { cents: number; format(c: number): string }; title: string };
type Parts = Shown & { children: React.ReactNode };

const web = (id: string): string => {
  shownId = id;
  const data = {
    snapshot: presentAccounts(snapshot),
    allAccounts: snapshot.accounts,
    today,
    nowMs,
    plaidItems: banks,
    netWorth: [],
    demo: false,
  } as unknown as Data;
  return renderToString(
    <DataContext.Provider value={data}>
      <AccountObject id={id} variant="page" onClose={() => {}} />
    </DataContext.Provider>,
  );
};

const shared = (id: string): Shared => {
  const data = {
    history: JSON.stringify(history),
    banks: JSON.stringify({ items: banks }),
    [`changes-${id}`]: JSON.stringify({ batches: batchesOf(id) }),
  };
  const view = views.account?.({ snapshot, today }, { id, nowMs, data }) as Shared;
  return view.account;
};

describe("an account reads the same on web and in the shared view", () => {
  it.each(accounts.map((a) => a.id))("%s", (id) => {
    const html = web(id);
    const v = shared(id);
    expect(tokens(element(html, /<header/))).toEqual([v.name, v.balance]);
    expect(tokens(element(html, /<div class="obj-props"/)).filter((t) => t !== "<i></i>")).toEqual([
      "Institution",
      v.institution,
      "Type",
      v.type,
      "Updated",
      v.age.figure,
    ]);
    expect(html).toContain(`aria-label="${v.age.label}"`);
    expect(tokens(element(html, /<div class="obj-chart-wrap"/))).toContain(JSON.stringify(v.spark));
    expect(v.spark.length).toBeGreaterThan(1);
    expect(tokens(section(html, "Holdings"))).toEqual(
      v.holdings.flatMap((h: Shared) =>
        [
          h.symbol,
          h.shares,
          h.cost,
          h.gainArrow === "up" ? "Up" : h.gainArrow === "down" ? "Down" : null,
          h.gain,
          h.gainRatio,
          h.value,
          h.portion,
        ].filter((t) => t !== null),
      ),
    );
    const list = tokens(element(html, /<div class="obj-tx"/));
    for (const day of v.days) {
      if (day.total) expect(list).toContain(day.total.text);
      for (const row of day.rows) {
        expect(list).toContain(row.title);
        expect(list).toContain(row.amount.text);
      }
    }
    expect(v.days.flatMap((d: Shared) => d.rows)).toHaveLength(2);
    const changes = tokens(section(html, "History")).filter((t) => t !== "<i></i>");
    for (const row of v.history)
      for (const text of [row.date, row.field, row.from, row.to, row.actor])
        if (text !== null) expect(changes).toContain(text);
    expect(changes.includes("Undone")).toBe(v.history.some((r: Shared) => r.undone));
    expect(changes.includes("Undo")).toBe(v.history.some((r: Shared) => r.canUndo));
  });

  it("marks only the stale one", () => {
    expect(accounts.map((a) => shared(a.id).age.stale)).toEqual([false, false, false, true]);
  });
});
