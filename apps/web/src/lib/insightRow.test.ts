import type { Category, Insight } from "@finances/core";
import { describe, expect, it } from "vitest";
import { insightRow } from "./insightRow.ts";

const insight = (key: string, figures: Insight["figures"], subjectIds: string[] = []): Insight => ({
  key,
  kind: "budget_drift",
  severity: "info",
  title: "A long sentence that never reaches the rail",
  detail: "",
  figures,
  subjectIds,
});
const rent = { id: "rent", name: "Rent" } as Category;

describe("insightRow", () => {
  it("shows a budget gap as a category label and a signed number", () => {
    const row = insightRow(
      insight(
        "budget_drift:fixed:rent:2030-12",
        [
          { label: "Budget", cents: 150000 },
          { label: "Median actual", cents: 200000 },
          { label: "Gap", cents: 50000 },
        ],
        ["rent"],
      ),
      [rent],
    );
    expect(row).toEqual({ label: "Rent budget", number: "−$500" });
  });
  it("labels the known detectors", () => {
    expect(
      insightRow(insight("cash_savings:idle_cash:2030-12", [{ label: "Idle", cents: 980000 }]), []),
    ).toEqual({
      label: "Idle cash",
      number: "$9,800",
    });
    expect(
      insightRow(insight("data_hygiene:duplicate_rules:r1", [{ label: "Copies", value: "3" }]), []),
    ).toEqual({
      label: "Duplicate rules",
      number: "3",
    });
    expect(
      insightRow(insight("data_hygiene:uncategorized", [{ label: "Amount", cents: 14800 }]), []),
    ).toEqual({
      label: "Uncategorized",
      number: "$148",
    });
  });
  it("falls back to the first figure", () => {
    expect(insightRow(insight("mystery:1", [{ label: "Things", value: "7" }]), [])).toEqual({
      label: "Things",
      number: "7",
    });
  });
});
