import { describe, expect, it } from "vitest";
import {
  buildHash,
  pageTitle,
  paramsToQuery,
  parseHash,
  queryToParams,
  redirectFor,
  redirectHash,
  transactionHref,
} from "./hashRoute.ts";

describe("parseHash and buildHash", () => {
  it("splits the path from the params", () => {
    const { path, params } = parseHash("#/transactions?review=1&q=cafe");
    expect(path).toBe("/transactions");
    expect(params.get("review")).toBe("1");
    expect(params.get("q")).toBe("cafe");
  });
  it("defaults to the dashboard", () => {
    expect(parseHash("").path).toBe("/");
    expect(parseHash("#").path).toBe("/");
  });
  it("round trips", () => {
    expect(buildHash("/budget", new URLSearchParams({ m: "2030-11" }))).toBe("#/budget?m=2030-11");
    expect(buildHash("/plan", new URLSearchParams({ p: "month:2030-11-01" }))).toBe(
      "#/plan?p=month:2030-11-01",
    );
    expect(buildHash("/budget", new URLSearchParams())).toBe("#/budget");
  });
});

describe("transaction query in the hash", () => {
  it("maps a query to short params and back", () => {
    const query = {
      text: "cafe",
      accountIds: ["a1"],
      categoryIds: ["c1", "c2"],
      tagIds: ["t1"],
      minCents: 5000,
      maxCents: 100,
      from: "2030-12-01",
      to: "2030-12-31",
      reviewed: false,
      direction: "out" as const,
    };
    const params = queryToParams(query);
    expect(params.get("dir")).toBe("out");
    expect(params.get("review")).toBe("1");
    expect(params.getAll("cat")).toEqual(["c1", "c2"]);
    expect(paramsToQuery(params)).toEqual(query);
  });
  it("is empty for no filters", () => {
    expect([...queryToParams({}).keys()]).toEqual([]);
    expect(paramsToQuery(new URLSearchParams())).toEqual({});
  });
  it("ignores a junk direction", () => {
    expect(paramsToQuery(new URLSearchParams("dir=sideways"))).toEqual({});
  });
  it("ignores junk numbers", () => {
    expect(paramsToQuery(new URLSearchParams("min=abc"))).toEqual({});
  });
});

describe("redirects and titles", () => {
  it("folds old paths into their room", () => {
    expect(redirectFor("/")).toBe("/spending");
    expect(redirectFor("/insights")).toBe("/spending");
    expect(redirectFor("/transactions")).toBe("/spending/transactions");
    expect(redirectFor("/recurring")).toBe("/plan");
    expect(redirectFor("/accounts")).toBe("/wealth");
    expect(redirectFor("/rules")).toBe("/settings/rules");
    expect(redirectFor("/plan")).toBeNull();
  });
  it("sends cash flow and settings to their new homes and unknown paths to Spending", () => {
    expect(redirectFor("/plan/cash-flow")).toBe("/spending?view=cashflow");
    expect(redirectFor("/cash-flow")).toBe("/spending?view=cashflow");
    expect(redirectFor("/settings")).toBe("/settings/categories");
    expect(redirectFor("/nope")).toBe("/spending");
  });
  it("keeps the period when redirecting with a view", () => {
    expect(redirectHash("/spending?view=cashflow", new URLSearchParams("p=month:2030-10-01"))).toBe(
      "#/spending?view=cashflow&p=month:2030-10-01",
    );
  });
  it("titles each page after its room", () => {
    expect(pageTitle("/plan")).toBe("Budget | Plan | Ingot");
    expect(pageTitle("/spending")).toBe("Overview | Spending | Ingot");
    expect(pageTitle("/settings/categories")).toBe("Categories | Settings | Ingot");
    expect(pageTitle("/review")).toBe("Review | Ingot");
    expect(pageTitle("/wealth")).toBe("Wealth | Ingot");
    expect(pageTitle("/plan/goals")).toBe("Goals | Plan | Ingot");
    expect(pageTitle("/settings/rules")).toBe("Rules | Settings | Ingot");
    expect(pageTitle("/nope")).toBe("Ingot");
    expect(pageTitle("/settings/connections/review")).toBe("Connections | Settings | Ingot");
  });
  it("links transactions into Spending", () => {
    expect(transactionHref("a b")).toBe("#/spending/transactions?tx=a%20b");
  });
});
