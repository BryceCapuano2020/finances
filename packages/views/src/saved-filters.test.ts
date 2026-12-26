import { demoSnapshot, type SavedFilter, type TransactionQuery } from "@finances/core";
import { describe, expect, test } from "vitest";
import type { ViewContext } from "./context.ts";
import { appQueryKeys, savedFilters } from "./saved-filters.ts";
import { mergeQuery } from "./transaction-filters.ts";
import { transactions } from "./transactions.ts";

const snapshot = demoSnapshot();
const account = snapshot.accounts.find((a) => a.type === "credit" && !a.closedOn)?.id ?? "";
const tag = snapshot.tags?.[0]?.id ?? "";

const sample: Required<TransactionQuery> = {
  text: "stall",
  accountIds: [account],
  categoryIds: ["groceries"],
  tagIds: [tag],
  minCents: 100,
  maxCents: 900_000,
  from: "2020-01-01",
  to: snapshot.asOf,
  reviewed: false,
  direction: "out",
  unmatched: true,
  merchants: ["Stall"],
  exceptAccountIds: [account],
  exceptCategoryIds: ["groceries"],
  exceptTagIds: [tag],
  exceptMerchants: ["Stall"],
};

const listed = (query: object, current: object = {}) => {
  const filter = { id: "f1", name: "Saved", query } as SavedFilter;
  const context = { snapshot: { ...snapshot, savedFilters: [filter] } } as unknown as ViewContext;
  const view = savedFilters(context, { query: current }) as {
    filters: { id: string; on: boolean; query?: object; note?: string }[];
  };
  return view.filters[0];
};

describe("a saved filter this build cannot apply", () => {
  test.each([
    ["a key it does not know", { categoryIds: ["groceries"], exceptSomething: ["x"] }],
    ["only keys it does not know", { exceptSomething: ["x"] }],
    ["a key the list never applies", { unmatched: true }],
  ])("has no query to apply: %s", (_, query) => {
    expect(listed(query, { categoryIds: ["groceries"] })).toEqual({
      id: "f1",
      name: "Saved",
      on: false,
      note: "Update the app",
    });
  });

  test("leaves the others as they were", () => {
    expect(listed({ direction: "out" })).toEqual({
      id: "f1",
      name: "Saved",
      on: false,
      query: { direction: "out" },
    });
  });
});

test.each(appQueryKeys)("%s of a saved filter reaches the list", (key) => {
  const only = { [key]: sample[key] };
  const { query } = mergeQuery({}, listed(only)?.query ?? {});
  const shown = transactions({ snapshot, today: snapshot.asOf }, { query }) as {
    filters: { query: object };
  };
  expect(shown.filters.query).toEqual(only);
});
