import type { DuplicatePair, DuplicateSide, Duplicates } from "@finances/core";
import type { BriefRow, LinkPreview } from "./lib/plaidReview.ts";

const row = (id: string, date: string, merchant: string, amountCents: number): BriefRow => ({
  id,
  date,
  merchant,
  amountCents,
});

export const demoLinkPreview = (itemId: string): LinkPreview => ({
  itemId,
  status: "preview",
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
            plaid_id: "pl2",
            monarch_id: "ml2",
            bank: row("b2", "2026-12-03", "Harbor Gas", -4_600),
            ledger: row("l2", "2026-12-03", "Harbor Gas", -4_600),
          },
          {
            plaid_id: "pl1",
            monarch_id: "ml1",
            bank: row("b1", "2026-12-09", "LANTERN CAFE #0412", -1_800),
            ledger: row("l1", "2026-12-09", "Lantern Cafe", -2_100),
          },
        ],
      },
      unmatched: {
        plaid: 2,
        monarch: 2,
        plaidRows: [
          row("b4", "2026-12-08", "Corner Deli", -1_100),
          row("b5", "2025-12-30", "Gift Shop", -2_500),
          row("b3", "2026-12-09", "Bike Works", -3_700),
        ],
        monarchRows: [
          row("l4", "2026-11-30", "Cash deposit", 8_000),
          row("l3", "2026-12-09", "Transfer to savings", -20_000),
        ],
      },
      figures: [
        { key: "sure", count: 412 },
        { key: "likely", count: 2 },
        { key: "onlyIngot", count: 2 },
        { key: "onlyBank", count: 3 },
        { key: "added", count: 118 },
      ],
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
        candidates: [
          { id: "demo-rewards", name: "Harbor Rewards Card" },
          { id: "demo-travel", name: "Harbor Travel Card" },
        ],
      },
      monarchAccount: null,
      adopted: { sure: 640, likely: [] },
      unmatched: { plaid: 0, monarch: 0, plaidRows: [], monarchRows: [] },
      figures: [
        { key: "sure", count: 640 },
        { key: "added", count: 203 },
      ],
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
      unmatched: { plaid: 0, monarch: 0, plaidRows: [], monarchRows: [] },
      figures: [{ key: "added", count: 96 }],
      tieOut: null,
    },
  ],
});

const side = (date: string, merchant: string): DuplicateSide => ({ date, merchant });

const pair = (
  id: string,
  amountCents: number,
  keep: DuplicateSide,
  carries: string[] = [],
  remove = keep,
  copy = id,
): DuplicatePair => ({
  keepId: `plaid:${id}`,
  removeId: `monarch:${copy}`,
  amountCents,
  daysApart: keep.date === remove.date ? 0 : 1,
  carries,
  keep,
  remove,
});

const group = (accountId: string, pairs: DuplicatePair[], tied: DuplicatePair[] = []) => ({
  accountId,
  from: "2030-12-08",
  to: "2030-12-10",
  pairs,
  tied,
});

export const demoDuplicates = (): Duplicates => ({
  groups: [
    group(
      "card1",
      [
        pair(
          "t-dinner",
          -8_000,
          side("2030-12-09", "Harbor Ramen Group"),
          ["notes", "tags"],
          side("2030-12-10", "Harbor Ramen"),
        ),
        pair("t542", -614, side("2030-12-09", "Bluebird Coffee")),
        pair("t543", -6_624, side("2030-12-10", "Corner Market"), ["category"]),
      ],
      [pair("t540", -6_315, side("2030-12-08", "Harbor Ramen"), [], undefined, "t540-again")],
    ),
    group("card2", [
      pair(
        "t545",
        -14_800,
        side("2030-12-08", "Pine Street Hardware"),
        ["count_as_spending"],
        side("2030-12-08", "Pine St Hdwe"),
      ),
    ]),
    group("checking", [pair("t541", -8_711, side("2030-12-09", "City Power & Gas"), ["split"])]),
  ],
  totalCents: -38_749,
});
