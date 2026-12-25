import { addDays, daysBetween } from "../dates.ts";
import type { Transaction, TransferPair } from "../domain.ts";
import { DEMO_TODAY } from "./today.ts";

const DEMO_HISTORY_DAYS = 365;

const SHARES: [date: string, cents: number, note: string][] = [
  ["2026-11-19", 8_640, "Internet and power"],
  ["2026-11-04", -3_275, "Pottery class"],
  ["2026-10-22", 11_450, "Cabin weekend"],
  ["2026-10-06", 8_215, "Internet and power"],
  ["2026-09-18", -7_830, "Concert tickets"],
  ["2026-08-21", 9_385, "Internet and power"],
  ["2026-07-24", -4_120, "Farm box"],
  ["2026-07-08", 7_960, "Internet and power"],
  ["2026-05-20", 8_470, "Internet and power"],
  ["2026-04-16", -12_660, "Train fare"],
  ["2026-03-19", 8_905, "Internet and power"],
  ["2026-02-11", -2_945, "Birthday gift"],
  ["2026-01-21", 9_730, "Internet and power"],
];

const demoShares = (): Transaction[] =>
  SHARES.map(([date, amountCents, notes], i) => ({
    id: `t-morgan-${i}`,
    accountId: "checking",
    date,
    amountCents,
    merchant: "Morgan Reyes",
    rawDescription: "VENMO PAYMENT MORGAN REYES",
    providerCategory: `TRANSFER_${amountCents > 0 ? "IN" : "OUT"}_OTHER_TRANSFER_${amountCents > 0 ? "IN" : "OUT"}`,
    categoryId: "transfer",
    notes,
    pending: false,
    reviewed: true,
  }));

export const demoTransactions = (): Transaction[] => {
  const list: Transaction[] = [];
  let seed = 7;
  const rand = (min: number, max: number) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return min + (seed % (max - min + 1));
  };
  const add = (
    date: string,
    accountId: string,
    merchant: string,
    categoryId: string | null,
    cents: number,
  ) => {
    const age = daysBetween(date, DEMO_TODAY);
    list.push({
      id: `t${list.length}`,
      accountId,
      date,
      amountCents: cents,
      merchant,
      rawDescription: merchant.toUpperCase(),
      categoryId,
      notes: "",
      pending: age === 0,
      reviewed: age > 6,
    });
  };
  for (let i = DEMO_HISTORY_DAYS; i >= 0; i--) {
    const date = addDays(DEMO_TODAY, -i);
    const day = Number(date.slice(8));
    const month = date.slice(0, 7);
    if (day === 1) add(date, "checking", "Maple Property Mgmt", "rent", -200_000);
    if (day === 7) {
      add(date, "checking", "Transfer to Savings", "transfer", -100_000);
      add(date, "savings", "Transfer from Checking", "transfer", 100_000);
    }
    if (day === 9) add(date, "checking", "City Power & Gas", "utilities", -rand(7_000, 11_000));
    if (day === 8) add(date, "checking", "Fastlane Internet", "internet", -5_500);
    if (day === 3) add(date, "card1", "Ironworks Gym", "gym", -12_995);
    if (day === 22) add(date, "card1", "StreamBox", "streaming", -1_599);
    if (day === 20 && Number(month.slice(5)) % 3 === 0)
      add(date, "checking", "Shield Insurance", "insurance", -45_000);
    if (day === 12 && month.endsWith("-07")) add(date, "card2", "Skyway Air", "travel", -62_000);
    if (i >= 8 && (i - 8) % 14 === 0)
      add(date, "checking", "Northwind Payroll", "paycheck", 320_000);
    if (i % 4 === 0) add(date, "card1", "Corner Market", "groceries", -rand(3_500, 8_500));
    if (i % 6 === 2) add(date, "card1", "Harbor Ramen", "restaurants", -rand(2_800, 7_500));
    if (i % 3 === 1) add(date, "card1", "Bluebird Coffee", "coffee", -rand(450, 850));
    if (i % 11 === 5) add(date, "card2", "Trailhead Outfitters", "shopping", -rand(3_000, 14_000));
    if (i % 3 === 0) add(date, "card1", "Metro Transit", "transit", -250);
  }
  add("2026-12-08", "card2", "Pine Street Hardware", null, -14_800);
  const last = (id: string) => {
    const t = list.at(-1);
    if (t) t.id = id;
  };
  list.at(-1)!.categoryConfidence = "low";
  add("2026-12-09", "card1", "Harbor Ramen Group", "restaurants", -8_000);
  last("t-dinner");
  add("2026-12-09", "checking", "Dana Brooks", null, 4_000);
  list.at(-1)!.rawDescription = "VENMO PAYMENT DANA BROOKS";
  list.at(-1)!.notes = "Dinner";
  list.at(-1)!.providerCategory = "TRANSFER_IN_OTHER_TRANSFER_IN";
  last("t-dana");
  add("2026-12-08", "checking", "Dana Brooks", null, 2_000);
  list.at(-1)!.rawDescription = "VENMO PAYMENT DANA BROOKS";
  list.at(-1)!.notes = "Coffee";
  list.at(-1)!.providerCategory = "TRANSFER_IN_OTHER_TRANSFER_IN";
  last("t-dana-2");
  add("2026-11-12", "checking", "Maple Court Deposit Refund", "rent", 150_000);
  last("t-deposit");
  add("2026-12-10", "checking", "Sam Rivera", null, 3_000);
  last("t-sam");
  add("2026-12-05", "card2", "Gear Depot", "shopping", -12_000);
  last("t-gear");
  add("2026-12-06", "checking", "Lee Park", null, 4_500);
  last("t-lee");
  add("2026-12-04", "card1", "Group Gift", "shopping", -6_000);
  last("t-gift");
  add("2026-12-05", "checking", "Jo Alvarez", null, 2_000);
  last("t-jo");
  add("2026-10-20", "card1", "Lakeside Cabin", "travel", -20_000);
  add("2026-12-06", "checking", "Riley Chen", "travel", 5_000);
  add("2026-12-05", "checking", "Casey Lin", "travel", 2_000);
  add("2026-12-03", "checking", "Venmo", "restaurants", -1_800);
  list.at(-1)!.rawDescription = "VENMO PAYMENT RILEY CHEN";
  list.at(-1)!.reviewed = true;
  last("t-venmo");
  add("2026-12-07", "card2", "Trailhead Outfitters Return", "shopping", 9_000);
  last("t-return");
  add("2026-09-14", "card1", "Corner Market", "groceries", -4_500);
  last("t-market-split");
  add("2026-09-15", "checking", "Lee Park", null, 4_500);
  last("t-market-lee");
  add("2026-12-02", "card1", "Lantern Cafe", "coffee", -475);
  list.at(-1)!.reviewed = true;
  last("t-cafe-posted");
  add("2026-12-02", "card1", "Lantern Cafe", "coffee", -475);
  last("t-cafe-pending");
  list.at(-1)!.pending = true;
  list.at(-1)!.reviewed = true;
  add("2026-12-02", "card1", "Metro Transit Refund", "transit", 1_500);
  last("t-transit-refund");
  list.at(-1)!.pending = true;
  list.at(-1)!.reviewed = true;
  for (const t of list) {
    if (t.merchant === "Corner Market") t.logoUrl = LOGO;
    if (t.merchant === "Skyway Air") t.tagIds = ["trip"];
    if (t.merchant === "Ironworks Gym") t.tagIds = ["work"];
  }
  return [...list.reverse(), ...demoShares()];
};

const LOGO =
  "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Crect width='20' height='20' fill='%230f766e'/%3E%3Ctext x='10' y='14.5' font-size='12' font-family='sans-serif' font-weight='700' text-anchor='middle' fill='white'%3EC%3C/text%3E%3C/svg%3E";

export const demoTransfers = (list: Transaction[]): TransferPair[] => {
  const out = list.find(
    (t) => t.date === "2026-12-07" && t.categoryId === "transfer" && t.amountCents < 0,
  );
  const into = list.find(
    (t) => t.date === "2026-12-07" && t.categoryId === "transfer" && t.amountCents > 0,
  );
  return out && into ? [{ id: "pair1", outId: out.id, inId: into.id, confirmed: true }] : [];
};
