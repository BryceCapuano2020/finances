import { demoSnapshot } from "@finances/core";
import { describe, expect, test } from "vitest";
import { call } from "./call.ts";

const [account] = demoSnapshot().accounts;
const text = (type: string, balanceCents: number) =>
  JSON.parse(
    call("accountBalance", JSON.stringify({ account: { ...account, type, balanceCents } })),
  ).text;

describe("accountBalance", () => {
  test("shows what a debt owes with no minus, as web does", () => {
    expect(text("credit", -123_456)).toBe("$1,235");
    expect(text("loan", -123_456)).toBe("$1,235");
  });

  test("keeps the minus of an overdrawn account", () => {
    expect(text("cash", -123_456)).toBe("-$1,235");
    expect(text("cash", 123_456)).toBe("$1,235");
  });
});
