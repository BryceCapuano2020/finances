import { describe, expect, it } from "vitest";
import {
  buildHash,
  pageTitle,
  paramsToQuery,
  parseHash,
  queryToParams,
  redirectFor,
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
      minCents: -5000,
      maxCents: -100,
      from: "2030-12-01",
      to: "2030-12-31",
      reviewed: false,
    };
    const params = queryToParams(query);
    expect(params.get("review")).toBe("1");
    expect(params.getAll("cat")).toEqual(["c1", "c2"]);
    expect(paramsToQuery(params)).toEqual(query);
  });
  it("is empty for no filters", () => {
    expect([...queryToParams({}).keys()]).toEqual([]);
    expect(paramsToQuery(new URLSearchParams())).toEqual({});
  });
  it("ignores junk numbers", () => {
    expect(paramsToQuery(new URLSearchParams("min=abc"))).toEqual({});
  });
});

describe("redirects and titles", () => {
  it("folds retired pages into their new home", () => {
    expect(redirectFor("/insights")).toBe("/");
    expect(redirectFor("/recurring")).toBe("/budget");
    expect(redirectFor("/budget")).toBeNull();
  });
  it("titles each page", () => {
    expect(pageTitle("/budget")).toBe("Budget | Finances");
    expect(pageTitle("/")).toBe("Dashboard | Finances");
    expect(pageTitle("/nope")).toBe("Finances");
  });
});
