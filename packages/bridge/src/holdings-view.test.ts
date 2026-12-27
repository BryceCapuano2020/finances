import { expect, test } from "vitest";
import { call } from "./call.ts";
import * as session from "./session.ts";

const demo = JSON.parse(call("demo", "{}"));

const view = (name: string, params: object) => {
  session.open(demo.text, demo.today);
  return JSON.parse(session.view(name, JSON.stringify({ demo: true, ...params })));
};

test("the iPhone gets holdings and returns for an investment account", () => {
  const { account } = view("account", { id: "brokerage", returnsRange: "ALL" });
  expect(account.holdings[0].figures.map((f: { label: string }) => f.label)).toEqual([
    "Shares",
    "Cost",
    "Gain",
    "Portion",
  ]);
  expect(account.holdings[0].chip.arrow).toBe("up");
  expect(account.returns.ranges.at(-1)).toEqual({ value: "ALL", selected: true });
});

test("the iPhone gets a row for each investment account", () => {
  const { investments } = view("wealth", { investmentRange: "1Y" });
  expect(investments.byAccount.map((r: { id: string }) => r.id)).toEqual(["brokerage", "ira"]);
});
