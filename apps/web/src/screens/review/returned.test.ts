import { describe, expect, it } from "vitest";
import type { ReviewItem } from "./contract.ts";
import { returned } from "./returned.ts";

const item = (id: string) =>
  ({ transaction: { id }, kind: "review", suggestions: [] }) as unknown as ReviewItem;

describe("returned", () => {
  it("lists queue items the session does not hold yet", () => {
    expect(returned([item("a")], [item("a"), item("b")]).map((i) => i.transaction.id)).toEqual([
      "b",
    ]);
  });

  it("is empty when the session already holds every queue item", () => {
    expect(returned([item("a"), item("b")], [item("b")])).toEqual([]);
  });
});
