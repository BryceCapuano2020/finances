import { describe, expect, it } from "vitest";
import { AgentError } from "./errors.ts";
import { refFix, requireRef, resolveRef } from "./refs.ts";

const categories = [
  { id: "c1", name: "Groceries" },
  { id: "c2", name: "Restaurants" },
  { id: "c3", name: "Coffee Shops" },
  { id: "c4", name: "Gas" },
  { id: "c5", name: "Gas & Electric" },
];

describe("resolveRef", () => {
  it("matches an id", () => {
    expect(resolveRef("c2", categories)).toEqual({ ok: true, id: "c2" });
  });

  it("matches a name loosely", () => {
    expect(resolveRef("groceries", categories)).toEqual({ ok: true, id: "c1" });
    expect(resolveRef("  Coffee   shops ", categories)).toEqual({ ok: true, id: "c3" });
    expect(resolveRef("gas & electric", categories)).toEqual({ ok: true, id: "c5" });
  });

  it("prefers an exact name over a longer one that contains it", () => {
    expect(resolveRef("gas", categories)).toEqual({ ok: true, id: "c4" });
  });

  it("accepts a unique prefix", () => {
    expect(resolveRef("rest", categories)).toEqual({ ok: true, id: "c2" });
  });

  it("returns the closest names on a near miss", () => {
    expect(resolveRef("Grocries", categories)).toEqual({
      ok: false,
      code: "not_found",
      closest: ["Groceries", "Gas", "Restaurants"],
    });
  });

  it("calls two equal names ambiguous", () => {
    const twins = [
      { id: "a", name: "Travel" },
      { id: "b", name: "travel" },
    ];
    expect(resolveRef("Travel", twins)).toEqual({
      ok: false,
      code: "ambiguous_name",
      closest: ["Travel", "travel"],
      candidates: twins,
    });
  });
});

it("also matches an alias", () => {
  const accounts = [
    { id: "a1", name: "Sample Bank 1001", also: ["Savings"] },
    { id: "a2", name: "Sample Bank 1002", also: ["Checking"] },
  ];
  expect(resolveRef("savings", accounts)).toEqual({ ok: true, id: "a1" });
  expect(resolveRef("Sample", accounts)).toMatchObject({ ok: false, code: "ambiguous_name" });
});

describe("requireRef", () => {
  it("throws an agent error with the closest names and a fix", () => {
    try {
      requireRef("Grocries", categories, "category");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(AgentError);
      const body = (error as AgentError).body;
      expect(body.code).toBe("not_found");
      expect(body.closest?.[0]).toBe("Groceries");
      expect(body.message).toBe("no category matches the given name or id");
      expect(body.message).not.toContain("Grocries");
    }
  });
});

describe("refFix", () => {
  it("points accounts to list_accounts and new tags to save_tag", () => {
    expect(refFix("account", "not_found")).toContain("list_accounts");
    expect(refFix("account", "not_found")).not.toContain("get_reference");
    expect(refFix("tag", "not_found")).toContain("save_tag");
    expect(refFix("category", "ambiguous_name")).toContain("get_reference");
  });
});
