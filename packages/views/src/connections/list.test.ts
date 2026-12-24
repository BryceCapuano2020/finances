import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import { connectionViews } from "./index.ts";

const context = { snapshot: demoSnapshot(), today: DEMO_TODAY };
const view = (name: string, params: Record<string, unknown>, snapshot = context.snapshot) =>
  connectionViews[name]?.({ ...context, snapshot }, params) as Record<string, any>;

describe("connections view", () => {
  it("lists demo banks with the sign in, review and duplicate states", () => {
    const shown = view("connections", { demo: true });
    const bank = (name: string) => shown.banks.find((b: any) => b.name === name);
    expect(bank("Example Card Co").status).toEqual({ label: "Sign in needed", tone: "caution" });
    expect(bank("Example Card Co").actions).toEqual(["signin"]);
    expect(bank("Example Bank").actions).toEqual(["review"]);
    expect(bank("Orchard IRA").actions).toEqual(["resume"]);
    expect(bank("Pinecrest Mortgage").actions).toEqual(["remove"]);
    expect(bank("Summit Credit Union").actions).toEqual(["finish"]);
    expect(bank("Example Bank").accounts.length).toBeGreaterThan(0);
    expect(shown.duplicates.count).toEqual({ label: "Charges", value: "5" });
  });

  it("hides a removed bank and shows a resumed one as synced", () => {
    const snapshot = {
      ...context.snapshot,
      bankEdits: { removed: ["item1"], resumed: { item8: `${DEMO_TODAY}T08:00:00Z` } },
    };
    const shown = view("connections", { demo: true }, snapshot);
    expect(shown.banks.map((b: any) => b.id)).not.toContain("item1");
    expect(shown.banks.find((b: any) => b.id === "item8").status.label).toBe("Synced");
  });

  it("says loading and failed without banks", () => {
    expect(view("connections", { demo: false }).state).toBe("loading");
    expect(view("connections", { demo: false, failed: true }).state).toBe("failed");
    expect(view("connections", { demo: false, items: '{"items":[]}' }).state).toBe("ready");
    expect(view("connections", { demo: false, items: "nonsense" }).state).toBe("failed");
  });
});

describe("duplicates view", () => {
  it("ticks sure pairs, not tied ones, and follows the choices", () => {
    const first = view("duplicates", { demo: true });
    expect(first.selected).toBe("5");
    expect(JSON.parse(first.refs)).toHaveLength(5);
    const next = view("duplicates", {
      demo: true,
      choices: { "monarch:t541": false, "monarch:t540-again": true },
    });
    expect(JSON.parse(next.refs).map((r: any) => r.removeId)).toContain("monarch:t540-again");
    expect(JSON.parse(next.refs).map((r: any) => r.removeId)).not.toContain("monarch:t541");
  });

  it("is empty once every pair is merged", () => {
    const all = JSON.parse(
      view("duplicates", { demo: true, choices: { "monarch:t540-again": true } }).refs,
    ).map((r: any) => r.removeId);
    const snapshot = { ...context.snapshot, bankEdits: { merged: all } };
    expect(view("duplicates", { demo: true }, snapshot).state).toBe("empty");
  });
});

describe("link review view", () => {
  it("asks for the ambiguous account and builds the confirm body", () => {
    const shown = view("linkReview", { demo: true, itemId: "item5" });
    expect(shown.state).toBe("ready");
    expect(shown.footer).toEqual({ text: "1 to pick", tone: "caution" });
    const picked = view("linkReview", {
      demo: true,
      itemId: "item5",
      picks: { "plaid-rewards": "demo-travel" },
      unchecked: ["pl1"],
    });
    expect(picked.footer).toEqual({ text: "Ready", tone: "pos" });
    expect(JSON.parse(picked.body)).toEqual({
      matches: {
        "plaid-cash": "demo-cash",
        "plaid-rewards": "demo-travel",
        "plaid-savings": null,
      },
      likelyAccepted: ["pl2"],
    });
  });

  it("shows stopped progress for a bank still linking", () => {
    const shown = view("linkReview", { demo: true, itemId: "item11" });
    expect(shown.state).toBe("linking");
    expect(shown.progress).toEqual({ fraction: 0.375, error: "The bank took too long to answer" });
  });
});
