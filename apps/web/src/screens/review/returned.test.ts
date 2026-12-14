import { describe, expect, it } from "vitest";
import type { ReviewItem } from "./contract.ts";
import { returned, withReturned } from "./returned.ts";

const item = (id: string, kind = "review") =>
  ({ transaction: { id }, kind, suggestions: [] }) as unknown as ReviewItem;

describe("returned", () => {
  it("lists queue items the session does not hold yet", () => {
    expect(returned([item("a")], [item("a"), item("b")]).map((i) => i.transaction.id)).toEqual([
      "b",
    ]);
  });

  it("is empty when the session already holds every queue item", () => {
    expect(returned([item("a"), item("b")], [item("b")])).toEqual([]);
  });

  it("lists an item that came back as a different kind and swaps it in place", () => {
    const held = [item("a", "refund"), item("b")];
    const back = returned(held, [item("a"), item("b")]);
    expect(back.map((i) => i.kind)).toEqual(["review"]);
    expect(withReturned(held, back).map((i) => `${i.transaction.id}:${i.kind}`)).toEqual([
      "a:review",
      "b:review",
    ]);
  });
});
