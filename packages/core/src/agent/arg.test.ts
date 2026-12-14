import { describe, expect, it } from "vitest";
import { argsSchema, transactionObject, validateArgs } from "../objects/index.ts";
import { arr, cents, type Infer, month, nullable, obj, oneOf, opt, pick, str } from "./arg.ts";

const sample = obj({
  id: str(),
  amount_cents: cents(),
  kind: oneOf(["in", "out"]),
  tags: arr(str()),
  note: opt(nullable(str())),
});

describe("arg builders", () => {
  it("build what validateArgs and argsSchema read", () => {
    const ok = { id: "a", amount_cents: 5, kind: "in", tags: [] };
    expect(validateArgs(sample.fields, ok).ok).toBe(true);
    expect(validateArgs(sample.fields, { ...ok, note: null }).ok).toBe(true);
    expect(validateArgs(sample.fields, { ...ok, kind: "up" })).toEqual({
      ok: false,
      error: "kind must be one of in, out",
    });
    expect(argsSchema(sample.fields).required).toEqual(["id", "amount_cents", "kind", "tags"]);
    expect(validateArgs({ m: month() }, { m: "2030-13" }).ok).toBe(false);
  });

  it("type values from the arg", () => {
    const value: Infer<typeof sample> = { id: "a", amount_cents: 1, kind: "out", tags: ["x"] };
    expect(value.kind).toBe("out");
  });

  it("derive args from an object definition", () => {
    const fields = pick(transactionObject, {
      id: "id",
      amount_cents: "amountCents",
      category_id: "categoryId",
      reviewed: "reviewed",
    });
    expect(fields.category_id).toMatchObject({ kind: "ref", nullable: true, relation: "category" });
    expect(fields.amount_cents).toMatchObject({ kind: "cents" });
    expect(
      validateArgs(fields, { id: "t", amount_cents: 1, category_id: null, reviewed: true }).ok,
    ).toBe(true);
  });
});
