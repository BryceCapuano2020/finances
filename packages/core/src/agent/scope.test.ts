import { expect, it } from "vitest";
import { demoSnapshot } from "../demo/index.ts";
import { scopeSnapshot } from "./scope.ts";

it("keeps only rows of allowed accounts", () => {
  const scoped = scopeSnapshot(demoSnapshot(), (id) => id === "checking");
  expect(scoped.accounts.map((a) => a.id)).toEqual(["checking"]);
  expect(scoped.transactions.length).toBeGreaterThan(0);
  expect(new Set(scoped.transactions.map((t) => t.accountId))).toEqual(new Set(["checking"]));
  expect(scoped.holdings.every((h) => h.accountId === "checking")).toBe(true);
});

it("drops a pair when one side is out of scope", () => {
  const all = demoSnapshot();
  expect(all.transferPairs?.length).toBeGreaterThan(0);
  const scoped = scopeSnapshot(all, (id) => id === "checking");
  const ids = new Set(scoped.transactions.map((t) => t.id));
  for (const p of scoped.transferPairs ?? [])
    expect(ids.has(p.outId) && ids.has(p.inId)).toBe(true);
});

it("leaves everything when every account is allowed", () => {
  const all = demoSnapshot();
  expect(scopeSnapshot(all, () => true)).toEqual(all);
});
