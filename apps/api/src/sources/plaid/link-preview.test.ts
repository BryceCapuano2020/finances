import { expect, it } from "vitest";
import { makeAccount } from "../../../test/builders.ts";
import { testD1 } from "../../../test/d1.ts";
import { planAccount } from "./link-preview.ts";

const monarch = (type: "cash" | "investment") => ({
  id: "monarch:m1",
  name: "Sample Account",
  institution: "Sample Bank",
  type,
  mask: "0001",
  balance_cents: 100_000,
});

const plan = (type: "cash" | "investment") =>
  planAccount(
    testD1(),
    makeAccount({ id: "plaid:a1", source: "plaid", type, balanceCents: 96_000 }),
    { kind: "sure", plaid: "plaid:a1", monarch: "monarch:m1" },
    [],
    monarch(type),
  );

it("ties out a cash account against its Monarch balance", async () => {
  expect((await plan("cash")).tieOut).toEqual({
    account: "plaid:a1",
    ties: false,
    difference_cents: -4_000,
  });
});

it("skips the tie-out for an investment account, whose value moves with the market", async () => {
  expect((await plan("investment")).tieOut).toBeNull();
});
