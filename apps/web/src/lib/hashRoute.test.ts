import { describe, expect, it } from "vitest";
import {
  buildHash,
  hasPages,
  objectOfPath,
  objectParams,
  objectPath,
  pageTitle,
  panelKey,
  panelObject,
  paramsToQuery,
  parentPage,
  parseHash,
  queryToParams,
  ROOMS,
  redirectFor,
  redirectHash,
  roomOf,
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
    expect(buildHash("/budget", new URLSearchParams({ p: "month:2030-11-01" }))).toBe(
      "#/budget?p=month:2030-11-01",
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
  it("ignores invalid dates and drops To when the range is inverted", () => {
    expect(paramsToQuery(new URLSearchParams("from=garbage&to=2030-02-31"))).toEqual({});
    expect(paramsToQuery(new URLSearchParams("from=2030-12-01&to=2030-01-01"))).toEqual({
      from: "2030-12-01",
    });
  });
  it("ignores a junk direction", () => {
    expect(paramsToQuery(new URLSearchParams("dir=sideways"))).toEqual({});
  });
  it("ignores junk numbers", () => {
    expect(paramsToQuery(new URLSearchParams("min=abc"))).toEqual({});
  });
});

describe("rooms", () => {
  it("names the room Budget, with one page and no sub-items", () => {
    expect(ROOMS.budget).toEqual({
      id: "budget",
      label: "Budget",
      pages: [{ path: "/budget", label: "Budget" }],
    });
    expect(hasPages(ROOMS.budget)).toBe(false);
    expect(Object.keys(ROOMS)).not.toContain("plan");
    expect(roomOf("/budget")?.id).toBe("budget");
  });
});

describe("redirects and titles", () => {
  it("folds old paths into their room", () => {
    expect(redirectFor("/")).toBe("/spending");
    expect(redirectFor("/insights")).toBe("/spending");
    expect(redirectFor("/transactions")).toBe("/spending/transactions");
    expect(redirectFor("/accounts")).toBe("/wealth");
    expect(redirectFor("/rules")).toBe("/settings/rules");
    expect(redirectFor("/budget")).toBeNull();
  });
  it("lands every old Plan and Goals path on Budget in one hop", () => {
    for (const path of [
      "/plan",
      "/plan/budget",
      "/plan/goals",
      "/plan/goals/g1",
      "/plan/goals/Trip%20fund",
      "/goals",
      "/recurring",
    ])
      expect(redirectFor(path), path).toBe("/budget");
  });
  it("sends a goal param to Budget and drops it", () => {
    const params = new URLSearchParams("goal=g1&p=month:2030-10-01");
    expect(redirectFor("/spending/transactions", params)).toBe("/budget");
    expect(redirectFor("/budget", params)).toBe("/budget");
    expect(redirectFor("/budget", new URLSearchParams("p=month:2030-10-01"))).toBeNull();
    expect(redirectHash("/budget", params)).toBe("#/budget?p=month:2030-10-01");
  });
  it("lands a bookmarked goal page with a goal param on Budget", () => {
    const here = parseHash("#/plan/goals/g1?goal=x&p=month:2030-10-01");
    const target = redirectFor(here.path, here.params) ?? "";
    expect(redirectHash(target, here.params)).toBe("#/budget?p=month:2030-10-01");
    expect(redirectFor("/budget")).toBeNull();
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
    expect(pageTitle("/budget")).toBe("Budget | Ingot");
    expect(pageTitle("/spending")).toBe("Overview | Spending | Ingot");
    expect(pageTitle("/settings/categories")).toBe("Categories | Settings | Ingot");
    expect(pageTitle("/review")).toBe("Review | Ingot");
    expect(pageTitle("/wealth")).toBe("Wealth | Ingot");
    expect(pageTitle("/settings/rules")).toBe("Rules | Settings | Ingot");
    expect(pageTitle("/nope")).toBe("Ingot");
    expect(pageTitle("/settings/connections/review")).toBe("Connections | Settings | Ingot");
  });
  it("links transactions into Spending", () => {
    expect(transactionHref("a b")).toBe("#/spending/transactions?tx=a%20b");
  });
});

describe("object routes", () => {
  it("builds and reads the full page path", () => {
    expect(objectPath({ kind: "merchant", id: "Cafe & Co/1?" })).toBe(
      "/spending/merchant/Cafe%20%26%20Co%2F1%3F",
    );
    expect(objectOfPath("/spending/merchant/Cafe%20%26%20Co%2F1%3F")).toEqual({
      kind: "merchant",
      id: "Cafe & Co/1?",
    });
    expect(objectOfPath("/plan/goals/g1")).toBeNull();
    expect(objectOfPath("/spending/merchant/")).toBeNull();
  });

  it("keeps object pages instead of redirecting them", () => {
    expect(redirectFor("/spending/merchant/Corner%20Market")).toBeNull();
    expect(redirectFor("/budget/nope")).toBe("/spending");
  });

  it("files an object page under its room page", () => {
    expect(parentPage("/spending/merchant/Corner%20Market")).toBe("/spending/transactions");
    expect(pageTitle("/spending/merchant/Power%20Co", "Power Co")).toBe(
      "Power Co | Spending | Ingot",
    );
  });

  it("reads and writes the panel param, replacing the transaction panel", () => {
    const target = { kind: "merchant", id: "Corner Market" } as const;
    const params = objectParams(new URLSearchParams("tx=t1&q=a"), target);
    expect(params.get("tx")).toBeNull();
    expect(params.get("q")).toBe("a");
    expect(panelObject(params)).toEqual(target);
    expect(params.get("via")).toBeNull();
    expect(objectParams(new URLSearchParams(), target, "tx").get("via")).toBe("tx");
    expect(panelObject(new URLSearchParams("goal=g1"))).toBeNull();
    expect(panelObject(new URLSearchParams())).toBeNull();
  });

  it("routes a bill to its page under Budget and to its panel param", () => {
    const target = { kind: "bill" as const, id: "rent" };
    expect(objectOfPath("/budget/bills/rent")).toEqual(target);
    expect(parentPage("/budget/bills/rent")).toBe("/budget");
    expect(redirectFor("/budget/bills/rent")).toBeNull();
    expect(panelObject(objectParams(new URLSearchParams(), target))).toEqual(target);
  });

  describe("category panel param", () => {
    it("does not use the param the Categories settings editor owns", () => {
      const target = { kind: "category" as const, id: "dining" };
      const params = objectParams(new URLSearchParams(), target);
      expect(params.has("category")).toBe(false);
      expect(panelKey(target)).not.toBe("category");
      expect(panelObject(params)).toEqual(target);
      expect(panelObject(new URLSearchParams("category=dining"))).toBeNull();
    });
  });
});

describe("tolerant paths", () => {
  it("ignores trailing slashes and route name case", () => {
    expect(redirectFor("/budget/")).toBe("/budget");
    expect(redirectFor("/Budget")).toBe("/budget");
    expect(redirectFor("/settings/")).toBe("/settings/categories");
    expect(redirectFor("/Settings/Rules/")).toBe("/settings/rules");
    expect(redirectFor("/spending/transactions/")).toBe("/spending/transactions");
    expect(redirectFor("/wealth/")).toBe("/wealth");
    expect(redirectFor("/nope/")).toBe("/spending");
  });

  it("keeps object id case and fixes the root", () => {
    expect(redirectFor("/spending/merchant/AbC")).toBeNull();
    expect(redirectFor("/Spending/Merchant/AbC")).toBe("/spending/merchant/AbC");
  });

  it("survives malformed escapes in object ids", () => {
    expect(objectOfPath("/spending/category/%")).toEqual({ kind: "category", id: "%" });
    expect(objectOfPath("/spending/merchant/%E0%A4%A")).toEqual({
      kind: "merchant",
      id: "%E0%A4%A",
    });
    expect(redirectFor("/spending/category/%")).toBeNull();
  });
});
