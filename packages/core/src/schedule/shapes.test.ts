import { describe, expect, it } from "vitest";
import type { Transaction } from "../domain.ts";
import { householdCategories } from "./household.ts";
import { suggest } from "./suggest.ts";
import { monthly, row } from "./testkit.ts";

const found = (history: Transaction[]) => suggest(history, [], "2031-05-19", householdCategories);

type Charge = [date: string, cents: number, merchant: string, text: string];

const imported = (charges: Charge[], over: Partial<Transaction>) =>
  charges.map(([date, cents, merchant, text], i) =>
    row(date, cents, merchant, { id: `${date}-${i}`, rawDescription: text, ...over }),
  );

const rent = () => {
  const file = { categoryId: "rent" };
  const bank = { ...file, providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER" };
  const payer = "Harbor Bank";
  const person = "Li Moreno";
  return [
    ...imported(
      [
        ["2031-01-31", -143_000, payer, payer],
        ["2031-01-31", -51_000, payer, payer],
        ["2031-02-28", -143_000, payer, payer],
        ["2031-03-31", -143_000, payer, payer],
      ],
      file,
    ),
    ...imported(
      [
        ["2031-03-01", -143_000, person, "LI-MORENO"],
        ["2031-03-06", -51_000, person, person],
        ["2031-03-18", -23_000, payer, "LI-MORENO"],
        ["2031-04-01", -143_000, person, "LI-MORENO"],
        ["2031-04-30", -143_000, payer, "LI-MORENO"],
      ],
      bank,
    ),
    row("2031-03-01", -143_000, person, {
      ...bank,
      id: "excluded",
      rawDescription: "LI-MORENO",
      countAsSpending: false,
    }),
  ];
};

const software = {
  categoryId: "software",
  providerCategory: "GENERAL_SERVICES_OTHER_GENERAL_SERVICES",
};

const charged = (merchant: string, text: string, list: [string, number][]) =>
  imported(
    list.map(([date, cents]) => [date, cents, merchant, text]),
    software,
  );

const alpha = () => [
  ...charged("Alpha", "ALPHA *CHAT SUBSCR", [
    ["2030-08-11", -2_300],
    ["2031-03-27", -2_300],
  ]),
  ...charged("Alpha", "ALPHA* CHAT SUBSCR", [
    ["2031-02-27", -2_300],
    ["2031-05-14", -2_300],
  ]),
];

const beta = () => [
  ...charged("Beta", "BETA.IO SUBSCRIPTION", [
    ["2030-08-05", -1_300],
    ["2030-09-07", -1_300],
    ["2030-10-06", -1_300],
  ]),
  ...charged("Beta", "BETA", [
    ["2030-08-06", -1_700],
    ["2030-08-13", -1_240],
    ["2031-03-25", -1_265],
  ]),
  ...charged("Beta", "BETA* STUDIO SUB", [
    ["2030-11-04", -2_100],
    ["2030-11-12", -9_300],
    ["2030-12-12", -2_100],
    ["2031-01-12", -2_100],
    ["2031-02-12", -2_100],
    ["2031-03-12", -2_100],
    ["2031-03-20", -8_900],
    ["2031-03-26", -12_200],
    ["2031-04-26", -10_300],
    ["2031-05-11", -15_400],
  ]),
];

const power = () =>
  imported(
    (
      [
        ["2031-01-19", -10_200],
        ["2031-02-20", -8_300],
        ["2031-03-18", -13_100],
        ["2031-04-22", -11_400],
        ["2031-05-08", -5_700],
      ] as const
    ).map(([date, cents]) => [date, cents, "Ridgeline Power", "RIDGELINE POWER"]),
    { categoryId: "power", providerCategory: "RENT_AND_UTILITIES_GAS_AND_ELECTRICITY" },
  );

describe("shapes that once read wrong", () => {
  it("reads rent paid through a bank to a person", () => {
    expect(found(rent())).toMatchObject([
      {
        name: "Li Moreno",
        amountCents: -143_000,
        cadence: monthly("last"),
        anchor: "2031-05-31",
        strength: "strong",
      },
    ]);
  });

  it("is not thrown off by one early charge", () => {
    expect(found(alpha())).toMatchObject([
      { amountCents: -2_300, cadence: monthly(14), anchor: "2031-06-14", strength: "weak" },
    ]);
  });

  it("reads a usage priced subscription from what it costs now", () => {
    const [entry, ...others] = found(beta());
    expect(others).toEqual([]);
    expect(entry).toMatchObject({ amountVaries: true, cadence: { every: "month", interval: 1 } });
    expect(Math.abs(entry?.amountCents ?? 0)).toBeGreaterThanOrEqual(10_000);
    expect(Math.abs(entry?.amountCents ?? 0)).toBeLessThanOrEqual(11_500);
    expect(entry?.anchor.slice(0, 7)).toBe("2031-06");
    expect(Number(entry?.anchor.slice(8))).toBeGreaterThanOrEqual(10);
    expect(Number(entry?.anchor.slice(8))).toBeLessThanOrEqual(16);
  });

  it("keeps a utility varying when its latest charge comes early", () => {
    const [entry, ...others] = found(power());
    expect(others).toEqual([]);
    expect(entry).toMatchObject({ amountVaries: true, cadence: { every: "month", interval: 1 } });
    expect(Math.abs(entry?.amountCents ?? 0)).toBeGreaterThanOrEqual(9_700);
    expect(Math.abs(entry?.amountCents ?? 0)).toBeLessThanOrEqual(11_100);
    expect(entry?.anchor.slice(0, 7)).toBe("2031-06");
  });
});
