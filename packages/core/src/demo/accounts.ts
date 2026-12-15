import type { Account } from "../domain.ts";
import { DEMO_TODAY } from "./today.ts";

const MASKS: Record<string, string> = {
  checking: "1001",
  savings: "1002",
  card1: "2001",
  card2: "2002",
  card3: "2003",
  brokerage: "3001",
  ira: "3002",
  auto: "4001",
};

const account = (id: string, name: string, type: Account["type"], balance: number): Account => ({
  id,
  source: id.startsWith("monarch:") ? "monarch" : "plaid",
  externalId: id,
  name,
  institution:
    type === "investment"
      ? "Example Brokerage"
      : type === "credit"
        ? "Example Card Co"
        : "Example Bank",
  ...(MASKS[id] ? { mask: MASKS[id] } : {}),
  type,
  subtype: "",
  balanceCents: balance * 100,
  updatedAt: `${DEMO_TODAY}T08:00:00Z`,
});

export const demoAccounts = (): Account[] => [
  account("checking", "Checking", "cash", 14_800),
  account("savings", "Savings", "cash", 42_000),
  account("card1", "Card 1", "credit", -1_840),
  account("card2", "Card 2", "credit", -620),
  account("card3", "Card 3", "credit", 45),
  account("brokerage", "Brokerage", "investment", 61_400),
  account("ira", "Roth IRA", "investment", 58_200),
  {
    ...account("auto", "Auto loan", "loan", -6_200),
    institution: "Quarry Savings",
    updatedAt: "2030-12-02T08:00:00Z",
  },
  { ...account("monarch:history-1", "Monarch history", "cash", 5_000), closedOn: "2030-01-01" },
];
