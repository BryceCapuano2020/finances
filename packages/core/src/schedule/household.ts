import { addDays } from "../dates.ts";
import type { Category, Transaction } from "../domain.ts";
import { row } from "./testkit.ts";

export const HOUSEHOLD_TODAY = "2031-03-16";

const category = (id: string, name: string, kind: Category["kind"] = "expense"): Category => ({
  id,
  name,
  group: "Household",
  kind,
  variability: null,
  rollover: false,
  emoji: "",
  disabled: false,
});

export const householdCategories: Category[] = [
  category("pay", "Paychecks", "income"),
  category("interest", "Interest", "income"),
  category("other-income", "Other Income", "income"),
  category("rent", "Rent"),
  category("car-insurance", "Car Insurance"),
  category("gym", "Gym"),
  category("software", "Software"),
  category("power", "Gas & Electric"),
  category("internet", "Internet & Cable"),
  category("insurance", "Insurance"),
  category("fuel", "Gas"),
  category("coffee", "Coffee Shops"),
  category("bars", "Bars"),
  category("groceries", "Groceries"),
  category("liquor", "Liquor"),
  category("transit", "Public Transit"),
  category("rides", "Taxi & Ride Shares"),
  category("shopping", "Shopping"),
  category("fun", "Entertainment & Recreation"),
  category("transfer", "Transfer", "transfer"),
];

const paid = (merchant: string, over: Partial<Transaction>, list: [string, number][]) =>
  list.map(([date, cents]) => row(date, cents, merchant, over));

const each = (dates: string, cents: number): [string, number][] =>
  dates.split(" ").map((date) => [date, cents]);

const monthly = (from: string, count: number, day: string, cents: number): [string, number][] =>
  Array.from({ length: count }, (_, i) => {
    const n = Number(from.slice(5)) - 1 + i;
    const month = String((n % 12) + 1).padStart(2, "0");
    return [`${Number(from.slice(0, 4)) + Math.floor(n / 12)}-${month}-${day}`, cents];
  });

const payName = (i: number) => {
  if (i < 9) return "Northwind";
  return i % 2 ? "Northwind Technology" : "NORTHWIND TECHNOLOGY";
};

const payCents = (i: number) => {
  if (i < 12) return 231_000;
  return i < 22 ? 219_000 : 230_500;
};

const salary = (): Transaction[] =>
  Array.from({ length: 28 }, (_, i) => {
    const due = addDays("2030-02-22", i * 14);
    const date = i === 20 ? addDays(due, 1) : due;
    const imported = i < 9;
    const over: Partial<Transaction> = {
      categoryId: "pay",
      rawDescription: imported
        ? "NORTHWIND TECHNOLOGY PAYROLL"
        : `NORTHWIND TECHNOLOGY PAYROLL PPD ID ${4000 + i}`,
      ...(imported ? {} : { providerCategory: "INCOME_WAGES" }),
    };
    const pay = row(date, payCents(i), payName(i), over);
    if (i === 17) return [pay, row(date, 2_400, payName(i), over)];
    if (i === 23) return [pay, row(date, 310_000, payName(i), over)];
    return [pay];
  }).flat();

const bills = (): Transaction[] => [
  ...paid(
    "Morgan Vale",
    { categoryId: "rent", providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER" },
    each(
      "2030-02-28 2030-04-01 2030-04-30 2030-06-01 2030-07-01 2030-07-31 2030-08-31 2030-10-01 2030-10-31",
      -142_000,
    ),
  ),
  ...paid("Ironleaf Gym", { categoryId: "gym" }, monthly("2030-03", 13, "07", -3_900)),
  ...paid(
    "Ridgeline Power",
    { categoryId: "power", providerCategory: "RENT_AND_UTILITIES_GAS_AND_ELECTRICITY" },
    [
      ["2030-03-21", -4_000],
      ["2030-04-22", -5_200],
      ["2030-05-21", -6_100],
      ["2030-06-24", -8_800],
      ["2030-07-23", -11_000],
      ["2030-08-21", -10_400],
      ["2030-09-22", -7_300],
      ["2030-10-23", -5_500],
      ["2030-11-08", -4_700],
      ["2030-12-22", -7_900],
      ["2031-01-24", -9_600],
      ["2031-02-21", -8_100],
    ],
  ),
  ...paid("Parley Chat", {}, [
    ...monthly("2030-03", 7, "12", -2_000),
    ...monthly("2030-11", 5, "12", -2_000),
  ]),
  ...paid(
    "Crestline Lending",
    { providerCategory: "LOAN_PAYMENTS_PERSONAL_LOAN_PAYMENT" },
    each("2031-02-03 2031-03-03", -18_500),
  ),
  ...paid("Harbor Mutual", { categoryId: "insurance" }, [["2030-09-18", -61_200]]),
  ...paid(
    "Fiberline",
    { categoryId: "internet", providerCategory: "RENT_AND_UTILITIES_INTERNET_AND_CABLE" },
    monthly("2030-03", 11, "26", -6_500),
  ),
];

const gymWithExtras = (): Transaction[] =>
  paid(
    "Pulse Fitness",
    { categoryId: "gym", providerCategory: "PERSONAL_CARE_GYMS_AND_FITNESS_CENTERS" },
    [
      ["2030-11-27", -9_190],
      ["2030-12-09", -400],
      ["2030-12-27", -4_595],
      ["2031-01-15", -550],
      ["2031-01-27", -4_595],
      ["2031-02-10", -600],
      ["2031-02-27", -4_595],
      ["2030-10-27", -4_595],
    ],
  );

const newRent = (): Transaction[] => {
  const over = { categoryId: "rent", providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER" };
  const named = { ...over, rawDescription: "OAKLINE TRANSFER TO DANA REYES" };
  return [
    row("2030-12-01", -120_000, "Oakline Bank", { ...over, rawDescription: "OAKLINE TRANSFER" }),
    row("2030-12-31", -120_000, "Dana Reyes", named),
    row("2030-12-30", -120_000, "Dana Reyes", { id: "copy1", categoryId: "rent" }),
    row("2031-02-01", -120_000, "Oakline Bank", named),
    row("2031-02-28", -120_000, "Dana Reyes", named),
    row("2031-02-27", -120_000, "Dana Reyes", { id: "copy2", categoryId: "rent" }),
    row("2031-01-08", -48_000, "Dana Reyes", over),
    row("2031-02-12", -21_000, "Dana Reyes", over),
  ];
};

const carAndSubscriptions = (): Transaction[] => [
  ...paid("Arbor Auto Cover", { categoryId: "car-insurance" }, [["2030-04-10", -48_000]]),
  ...paid("Arbor Auto Cover", { categoryId: "car-insurance" }, [["2030-04-27", -13_000]]),
  ...paid(
    "Arbor Auto Cover",
    { categoryId: "car-insurance", providerCategory: "GENERAL_SERVICES_INSURANCE" },
    [["2030-10-10", -56_000]],
  ),
  ...paid("Chatterbox", { categoryId: "software", rawDescription: "CHATTERBOX *CHAT SUBSCR" }, [
    ["2030-12-23", -100],
    ["2030-12-29", -1_800],
    ["2030-12-30", -1_800],
    ["2031-01-30", -1_800],
    ["2031-03-10", -1_800],
  ]),
  ...paid("Draftkit", { categoryId: "software", rawDescription: "DRAFTKIT* STUDIO SUB" }, [
    ...monthly("2030-05", 8, "09", -1_800),
    ["2030-12-27", -9_000],
    ["2031-01-19", -12_000],
    ["2031-02-04", -10_000],
    ["2031-03-01", -15_000],
  ]),
  ...paid("Kettle Corner", { categoryId: "coffee" }, [
    ["2030-12-11", -650],
    ["2031-01-11", -650],
    ["2031-02-11", -650],
    ["2031-03-11", -650],
  ]),
];

const fuelAndFood = (): Transaction[] => [
  ...paid("Quickfill Fuel", { categoryId: "fuel" }, [
    ["2030-11-02", -4_100],
    ["2030-12-03", -3_800],
    ["2031-01-02", -4_300],
    ["2031-02-03", -4_000],
    ["2031-03-04", -4_200],
  ]),
  ...paid(
    "Corner Pump",
    { providerCategory: "TRANSPORTATION_GAS" },
    monthly("2030-12", 3, "10", -3_500),
  ),
  ...paid("Bean Harbor", { categoryId: "coffee" }, monthly("2030-12", 3, "05", -650)),
  ...paid("Luna Trattoria", { providerCategory: "FOOD_AND_DRINK_RESTAURANT" }, [
    ["2030-12-14", -5_400],
    ["2031-01-13", -5_600],
    ["2031-02-14", -5_200],
  ]),
  ...paid("The Brass Tap", { categoryId: "bars" }, each("2030-06-20 2030-12-20", -2_800)),
  ...paid("Green Basket", { categoryId: "groceries" }, [
    ["2031-02-09", -8_200],
    ["2031-02-16", -8_400],
    ["2031-02-23", -8_100],
    ["2031-03-02", -8_300],
    ["2031-03-09", -8_200],
  ]),
  ...paid(
    "Cellar Door",
    { categoryId: "liquor" },
    each("2030-09-15 2030-12-15 2031-03-15", -3_100),
  ),
  ...paid("Metro Fare", { categoryId: "transit" }, monthly("2030-12", 3, "01", -10_000)),
  ...paid("Zipway Rides", { categoryId: "rides" }, [
    ["2030-12-19", -1_800],
    ["2031-01-18", -1_750],
    ["2031-02-18", -1_850],
  ]),
];

const shops = (): Transaction[] => [
  ...paid("Oddments", { categoryId: "shopping" }, each("2030-04-02 2030-06-02 2030-11-30", -2_199)),
  ...paid("Bazaarly", {}, [
    ["2030-10-03", -1_299],
    ["2030-10-21", -4_850],
    ["2030-11-03", -990],
    ["2030-11-28", -12_400],
    ["2030-12-03", -2_250],
    ["2031-01-09", -715],
    ["2031-02-03", -3_600],
    ["2031-03-03", -1_980],
  ]),
  ...paid("Arcade Alley", { categoryId: "fun" }, [
    ["2030-10-11", -2_500],
    ["2030-11-29", -4_100],
    ["2031-02-07", -1_800],
  ]),
];

const moneyAround = (): Transaction[] => [
  ...paid(
    "Sam Poe",
    { providerCategory: "TRANSFER_IN_ACCOUNT_TRANSFER", categoryId: "transfer" },
    monthly("2030-09", 7, "04", 4_000),
  ),
  ...paid(
    "Sam Poe",
    { providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER", categoryId: "transfer" },
    monthly("2030-09", 6, "15", -2_500),
  ),
  ...paid(
    "Riley Fox",
    { providerCategory: "TRANSFER_IN_ACCOUNT_TRANSFER" },
    monthly("2030-10", 6, "02", 6_000),
  ),
  ...paid(
    "Summit Bank",
    { categoryId: "interest", providerCategory: "INCOME_INTEREST_EARNED" },
    monthly("2030-03", 12, "28", 310),
  ),
  ...paid("Card Rewards", { categoryId: "other-income" }, monthly("2030-09", 6, "20", 1_500)),
  ...paid("Oddments", { categoryId: "shopping" }, each("2030-05-01 2030-08-01 2030-11-01", 2_199)),
];

export const household = (): Transaction[] => [
  ...salary(),
  ...bills(),
  ...gymWithExtras(),
  ...newRent(),
  ...carAndSubscriptions(),
  ...fuelAndFood(),
  ...shops(),
  ...moneyAround(),
];
