import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Data } from "../../data.tsx";
import { DEMO_TODAY, demoInsights, demoSnapshot } from "../../fixtures.ts";

// The counters wrap core, so the screen must load core after the wrapper is in place.
// With `--isolate=false` another file may have loaded core already, and a hoisted
// vi.mock would then miss it. Reset modules and import the screen fresh per test.
const figures = { calls: 0, queue: 0 };
let Review: typeof import("./Review.tsx").Review;
let DataContext: typeof import("../../data.tsx").DataContext;

beforeEach(async () => {
  vi.resetModules();
  vi.doMock("@finances/core", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@finances/core")>();
    return {
      ...actual,
      reviewQueue: (...args: Parameters<typeof actual.reviewQueue>) => {
        figures.queue++;
        return actual.reviewQueue(...args);
      },
      flexibleShownCents: (...args: Parameters<typeof actual.flexibleShownCents>) => {
        figures.calls++;
        return actual.flexibleShownCents(...args);
      },
    };
  });
  // Insights reads an external store that has no server snapshot; it is not under test.
  vi.doMock("./Insights.tsx", () => ({ Insights: () => null }));
  ({ Review } = await import("./Review.tsx"));
  ({ DataContext } = await import("../../data.tsx"));
});

const noop = async () => {};
const dataWith = (snapshot: ReturnType<typeof demoSnapshot>): Data =>
  ({
    snapshot,
    allAccounts: snapshot.accounts,
    latestTransactions: () => snapshot.transactions,
    hiddenIds: new Set<string>(),
    setHidden: () => {},
    insights: demoInsights(),
    demo: true,
    today: DEMO_TODAY,
    historyFrom: "2000-01-01",
    editSnapshot: noop,
    edit: noop,
    refresh: noop,
  }) as unknown as Data;

const render = (snapshot: ReturnType<typeof demoSnapshot>) => {
  figures.calls = 0;
  figures.queue = 0;
  const html = renderToString(
    <DataContext.Provider value={dataWith(snapshot)}>
      <Review />
    </DataContext.Provider>,
  );
  return { html, calls: figures.calls, queue: figures.queue };
};

describe("Review derives each figure once and the spent figure only for the done card", () => {
  it("does not derive the spent figure while a card is showing", () => {
    const { html, calls } = render(demoSnapshot());
    expect(html).toContain("rv-card");
    expect(html).not.toContain("rv-done");
    expect(calls).toBe(0);
  });

  it("builds the review queue once per snapshot", () => {
    expect(render(demoSnapshot()).queue).toBe(1);
  });

  it("runs it once when the queue is empty", () => {
    const snapshot = demoSnapshot();
    const empty = {
      ...snapshot,
      transactions: snapshot.transactions.map((t) => ({
        ...t,
        reviewed: true,
        countAsSpending: t.countAsSpending ?? true,
      })),
    };
    const { html, calls } = render(empty as typeof snapshot);
    expect(html).toContain("rv-done");
    expect(calls).toBe(1);
  });
});
