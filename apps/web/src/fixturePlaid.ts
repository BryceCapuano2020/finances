import type { BriefRow, LinkPreview } from "./lib/plaidReview.ts";

const row = (date: string, merchant: string, dollars: number): BriefRow => ({
  date,
  merchant,
  amountCents: dollars * 100,
});

export const demoLinkPreview = (itemId: string): LinkPreview => ({
  itemId,
  status: "preview",
  names: {
    "demo-cash": "Harbor Cash Card",
    "demo-rewards": "Harbor Rewards Card",
    "demo-travel": "Harbor Travel Card",
  },
  accounts: [
    {
      plaidAccount: "plaid-cash",
      name: "Harbor Cash Card",
      type: "credit",
      mask: "1145",
      match: { kind: "sure", plaid: "plaid-cash", monarch: "demo-cash" },
      monarchAccount: "demo-cash",
      adopted: {
        sure: 412,
        likely: [
          {
            plaid_id: "pl1",
            monarch_id: "ml1",
            plaid: row("2030-12-09", "Lantern Cafe", 18),
            ledger: row("2030-12-09", "Lantern Cafe", 21),
          },
          {
            plaid_id: "pl2",
            monarch_id: "ml2",
            plaid: row("2030-12-03", "Harbor Gas", 46),
            ledger: row("2030-12-03", "Harbor Gas", 46),
          },
        ],
      },
      unmatched: {
        plaid: 2,
        monarch: 2,
        plaidRows: [row("2030-12-09", "Bike Works", 37), row("2030-12-08", "Corner Deli", 11)],
        monarchRows: [
          row("2030-12-09", "Transfer to savings", 200),
          row("2030-11-30", "Cash deposit", 80),
        ],
      },
      newHistory: 118,
      tieOut: { account: "plaid-cash", ties: true, difference_cents: 0 },
    },
    {
      plaidAccount: "plaid-rewards",
      name: "Harbor Rewards Visa",
      type: "credit",
      mask: "9082",
      match: {
        kind: "ambiguous",
        plaid: "plaid-rewards",
        candidates: ["demo-rewards", "demo-travel"],
      },
      monarchAccount: null,
      adopted: { sure: 640, likely: [] },
      unmatched: { plaid: 0, monarch: 0 },
      newHistory: 203,
      tieOut: { account: "plaid-rewards", ties: false, difference_cents: 2300 },
    },
    {
      plaidAccount: "plaid-savings",
      name: "Harbor Savings",
      type: "depository",
      mask: "2236",
      match: { kind: "new", plaid: "plaid-savings" },
      monarchAccount: null,
      adopted: { sure: 0, likely: [] },
      unmatched: { plaid: 0, monarch: 0 },
      newHistory: 96,
      tieOut: null,
    },
  ],
});
