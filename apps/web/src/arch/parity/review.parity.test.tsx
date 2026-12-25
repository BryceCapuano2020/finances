import { historyStart, type Snapshot } from "@finances/core";
import { views } from "@finances/views";
import { presentAccounts } from "@finances/views/present-accounts";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Data } from "../../data.tsx";
import { demoInsights } from "../../fixtures.ts";
import { type Household, households } from "./households.ts";
import { element, tokens } from "./html.ts";

let Review: typeof import("../../screens/review/Review.tsx").Review;
let Card: typeof import("../../screens/review/Card.tsx").Card;
let Next: typeof import("../../screens/review/Next.tsx").Next;
let DataContext: typeof import("../../data.tsx").DataContext;
let setShowCents: typeof import("../../lib/format.ts").setShowCents;

beforeAll(async () => {
  vi.resetModules();
  vi.doMock("../../screens/review/Insights.tsx", () => ({ Insights: () => null }));
  vi.doMock("../../components/Reveal.tsx", () => ({
    Reveal: ({ children }: { children: unknown }) => children,
  }));
  ({ Review } = await import("../../screens/review/Review.tsx"));
  ({ Card } = await import("../../screens/review/Card.tsx"));
  ({ Next } = await import("../../screens/review/Next.tsx"));
  ({ DataContext } = await import("../../data.tsx"));
  ({ setShowCents } = await import("../../lib/format.ts"));
});

afterAll(() => {
  setShowCents(false);
  vi.doUnmock("../../screens/review/Insights.tsx");
  vi.doUnmock("../../components/Reveal.tsx");
  vi.resetModules();
});

type Shown = Record<string, any>;

const present = (...list: unknown[]): string[] =>
  list.filter((t) => t !== null && t !== undefined && t !== "").map(String);

const inContext = (house: Household, children: React.ReactNode): string => {
  setShowCents(house.snapshot.preferences?.showCents === true);
  const snapshot = presentAccounts(house.snapshot);
  const data = {
    snapshot,
    allAccounts: house.snapshot.accounts,
    latestTransactions: () => snapshot.transactions,
    hiddenIds: new Set<string>(),
    demo: true,
    today: house.today,
    historyFrom: historyStart(house.today),
  } as unknown as Data;
  return renderToString(<DataContext.Provider value={data}>{children}</DataContext.Provider>);
};

const shared = (house: Household, chosen: Record<string, unknown> = {}): Shown =>
  views.review?.({ snapshot: house.snapshot, today: house.today }, chosen) as Shown;

const keyless = (html: string): string[] =>
  tokens(html.replace(/<span class="rv-key"[^>]*>[^<]*<\/span>/g, ""));

const cardTokens = (c: Shown) =>
  present(
    c.title,
    c.memo,
    c.date,
    c.account,
    ...c.chips.filter((chip: string) => chip === "Reviewed" || chip === "Refund"),
    c.match?.title,
    c.match?.amount,
    ...c.chips.filter((chip: string) => chip.startsWith("Paid back")),
    c.amount.text,
    "Confirm",
    "Rule",
    "Exclude",
    ...c.picks.map((p: Shown) => p.name),
    c.current,
    c.kind === "refund" ? null : "Other",
  );

const nextTokens = (v: Shown) =>
  v.next.length === 0
    ? []
    : [
        "Next",
        ...v.next.flatMap((n: Shown) => [
          ...present(
            n.venmo || n.icon ? null : n.initials,
            n.count > 1 ? `×${n.count}` : null,
            n.amount.text,
            n.title,
            n.chip,
            n.category,
          ),
        ]),
      ];

const initialsFirst = (c: Shown) => present(c.venmo || c.icon ? null : c.initials);

const checkScreen = (house: Household) => {
  const html = inContext(house, <Review />);
  const v = shared(house);
  const card = element(html, /<section[^>]*class="rv-card/);

  expect(card === "").toBe(v.card === null);
  if (v.card) expect(keyless(card)).toEqual([...initialsFirst(v.card), ...cardTokens(v.card)]);
  if (v.done)
    expect(tokens(element(html, /<div class="rv-card rv-done"/))).toEqual([
      v.done.reviewedLabel,
      String(v.done.reviewed),
      v.done.spentLabel,
      v.done.spent,
    ]);
  expect(tokens(element(html, /<span class="rv-count/))).toEqual(
    v.count ? [String(v.count.value), v.count.label] : [],
  );
  expect(keyless(element(html, /<section class="rv-next"/))).toEqual(nextTokens(v));
};

const checkEveryCard = (house: Household) => {
  const first = shared(house);
  const snapshot: Snapshot = presentAccounts(house.snapshot);
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const names = new Map(snapshot.categories.map((c) => [c.id, c]));
  for (let cursor = 0; cursor < Math.min(first.visit.length, 6); cursor += 1) {
    const v = shared(house, { visit: first.visit, cursor });
    const { id, ...item } = first.visit[cursor];
    const tx = byId.get(id) as never as Shown;
    const full = { ...item, transaction: tx };
    const html = inContext(
      house,
      <Card
        today={house.today}
        item={full as never}
        reviewed={v.card.chips.includes("Reviewed")}
        charge={byId.get(item.match?.chargeId) as never}
        paidBack={null}
        tx={tx as never}
        account={snapshot.accounts.find((a) => a.id === tx.accountId)?.name ?? ""}
        category={names.get(tx.categoryId)}
        suggested={item.suggestions.flatMap((s: string) => names.get(s) ?? [])}
        onCommand={() => {}}
        previewOf={() => null}
      />,
    );
    const expected = cardTokens(v.card).filter((t) => !t.startsWith("Paid back"));
    expect(keyless(html)).toEqual([...initialsFirst(v.card), ...expected]);

    const items = first.visit.map(({ id: rowId, ...rest }: Shown) => ({
      ...rest,
      transaction: byId.get(rowId),
    }));
    const next = inContext(
      house,
      <Next
        items={items}
        live={items.map((i: Shown) => i.transaction)}
        done={v.progress.map((p: string) => p === "done")}
        cursor={cursor}
        categories={names}
        onGo={() => {}}
      />,
    );
    expect(keyless(next)).toEqual(nextTokens(v));
  }
};

const settled = (house: Household): Household => ({
  ...house,
  snapshot: {
    ...house.snapshot,
    transactions: house.snapshot.transactions.map((t) => ({
      ...t,
      reviewed: true,
      countAsSpending: t.countAsSpending ?? true,
    })),
  },
});

describe("review reads the same on web and in the shared view", { timeout: 120_000 }, () => {
  const all = households();

  it("matches the demo queue", () => {
    const [demo] = all as [Household];
    checkScreen(demo);
    checkEveryCard(demo);
    checkScreen(settled(demo));
  });

  it("stays on the same card when an earlier one is deleted", () => {
    const [demo] = all as [Household];
    const first = shared(demo);
    const [gone, kept] = first.visit;
    const after = {
      ...demo,
      snapshot: {
        ...demo.snapshot,
        transactions: demo.snapshot.transactions.filter((t) => t.id !== gone.id),
      },
    };
    expect(shared(after, { visit: first.visit, cursor: 1 }).card.id).toBe(kept.id);
  });

  it("matches 200 generated households", () => {
    for (const house of all.slice(1)) {
      checkScreen(house);
      checkEveryCard(house);
      checkScreen(settled(house));
    }
  }, 300_000);

  it("formats insights as the web list does", () => {
    const [demo] = all as [Household];
    const v = shared(demo, { insights: demoInsights() });
    expect(v.insights[0]).toEqual({
      key: "budget_drift:fixed:rent:2026-12",
      label: "Rent",
      link: "/budget",
      figures: [
        { label: "Budget", value: "$1,500" },
        { label: "Avg month", value: "$2,000" },
      ],
    });
  });
});
