import type { PaybackLink } from "@finances/core";
import { describe, expect, it } from "vitest";
import type { ReviewTransaction } from "./contract.ts";
import { paidBackCents } from "./paidBack.ts";

const tx = (id: string, amountCents: number) => ({ id, amountCents }) as ReviewTransaction;
const charge = tx("c", -12000);
const credit = tx("p", 4500);
const byId = new Map([charge, credit].map((t) => [t.id, t]));
const link = (confirmed: boolean): PaybackLink => ({
  id: "l",
  chargeId: "c",
  paybackId: "p",
  confirmed,
});

describe("paidBackCents", () => {
  it("is the linked credit amount on the charge and on the credit", () => {
    expect(paidBackCents(charge, [link(true)], byId)).toBe(4500);
    expect(paidBackCents(credit, [link(true)], byId)).toBe(4500);
  });

  it("is null without a confirmed link", () => {
    expect(paidBackCents(charge, [link(false)], byId)).toBeNull();
    expect(paidBackCents(credit, [], byId)).toBeNull();
  });
});
