import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { type Data, DataContext } from "../../data.tsx";
import { DEMO_TODAY, demoInsights, demoSnapshot } from "../../fixtures.ts";
import { Review } from "./Review.tsx";

const figures = vi.hoisted(() => ({ calls: 0, queue: 0 }));
vi.mock("@finances/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@finances/core")>();
  return {
    ...actual,
    reviewQueue: (...args: Parameters<typeof actual.reviewQueue>) => {
      figures.queue++;
      return actual.reviewQueue(...args);
    },
    headlineFigures: (...args: Parameters<typeof actual.headlineFigures>) => {
      figures.calls++;
      return actual.headlineFigures(...args);
    },
  };
});

// Insights reads an external store that has no server snapshot; it is not under test.
vi.mock("./Insights.tsx", () => ({ Insights: () => null }));

const noop = async () => {};
const dataWith = (snapshot: ReturnType<typeof demoSnapshot>): Data =>
  ({
    snapshot,
    allAccounts: snapshot.accounts,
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
  it("does not run headlineFigures while a card is showing", () => {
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
