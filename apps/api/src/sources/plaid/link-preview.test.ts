import type { BankRow } from "@finances/core";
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

const plan = (type: "cash" | "investment", balanceCents = 96_000, rows: BankRow[] = []) =>
  planAccount(
    testD1(),
    makeAccount({ id: "plaid:a1", source: "plaid", type, balanceCents }),
    { kind: "sure", plaid: "plaid:a1", monarch: "monarch:m1" },
    rows,
    monarch(type),
  );

const pendingTransfer: BankRow = {
  id: "plaid:t1",
  account_id: "plaid:a1",
  date: "2030-11-05",
  amount_cents: -50_000,
  merchant: "Transfer",
  raw_description: "TRANSFER",
  pending: true,
  provider_category: null,
  category_confidence: null,
  logo_url: null,
  counterparty: null,
  pending_transaction_id: null,
};

it("ties out a cash account against its Monarch balance", async () => {
  expect((await plan("cash")).tieOut).toEqual({
    account: "plaid:a1",
    ties: false,
    difference_cents: -4_000,
    pending_cents: 0,
  });
});

it("skips the tie-out for an investment account, whose value moves with the market", async () => {
  expect((await plan("investment")).tieOut).toBeNull();
});

it("ties when the bank balance already includes a pending row", async () => {
  expect((await plan("cash", 50_000, [pendingTransfer])).tieOut).toEqual({
    account: "plaid:a1",
    ties: true,
    difference_cents: 0,
    pending_cents: -50_000,
  });
});

it("ties when the bank balance leaves a pending row out", async () => {
  expect((await plan("cash", 100_000, [pendingTransfer])).tieOut?.ties).toBe(true);
});

it("does not tie on a real gap with a pending row", async () => {
  expect((await plan("cash", 90_000, [pendingTransfer])).tieOut).toEqual({
    account: "plaid:a1",
    ties: false,
    difference_cents: -10_000,
    pending_cents: -50_000,
  });
});
