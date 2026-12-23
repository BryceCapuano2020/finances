import type { Duplicates } from "@finances/core";

export const demoDuplicates: Duplicates = {
  groups: [
    {
      accountId: "card1",
      from: "2026-12-08",
      to: "2026-12-10",
      pairs: [
        {
          keepId: "plaid:t-dinner",
          removeId: "monarch:t-dinner",
          amountCents: -8000,
          daysApart: 1,
          carries: ["notes", "tags"],
          keep: { date: "2026-12-09", merchant: "Harbor Ramen Group" },
          remove: { date: "2026-12-10", merchant: "Harbor Ramen" },
        },
        {
          keepId: "plaid:t542",
          removeId: "monarch:t542",
          amountCents: -614,
          daysApart: 0,
          carries: [],
          keep: { date: "2026-12-09", merchant: "Bluebird Coffee" },
          remove: { date: "2026-12-09", merchant: "Bluebird Coffee" },
        },
        {
          keepId: "plaid:t543",
          removeId: "monarch:t543",
          amountCents: -6624,
          daysApart: 0,
          carries: ["category"],
          keep: { date: "2026-12-10", merchant: "Corner Market" },
          remove: { date: "2026-12-10", merchant: "Corner Market" },
        },
      ],
      tied: [
        {
          keepId: "plaid:t540",
          removeId: "monarch:t540-again",
          amountCents: -6315,
          daysApart: 0,
          carries: [],
          keep: { date: "2026-12-08", merchant: "Harbor Ramen" },
          remove: { date: "2026-12-08", merchant: "Harbor Ramen" },
        },
      ],
    },
    {
      accountId: "card2",
      from: "2026-12-08",
      to: "2026-12-08",
      pairs: [
        {
          keepId: "plaid:t545",
          removeId: "monarch:t545",
          amountCents: -14800,
          daysApart: 0,
          carries: ["count_as_spending"],
          keep: { date: "2026-12-08", merchant: "Pine Street Hardware" },
          remove: { date: "2026-12-08", merchant: "Pine St Hdwe" },
        },
      ],
      tied: [],
    },
    {
      accountId: "checking",
      from: "2026-12-09",
      to: "2026-12-09",
      pairs: [
        {
          keepId: "plaid:t541",
          removeId: "monarch:t541",
          amountCents: -8711,
          daysApart: 0,
          carries: ["split"],
          keep: { date: "2026-12-09", merchant: "City Power & Gas" },
          remove: { date: "2026-12-09", merchant: "City Power & Gas" },
        },
      ],
      tied: [],
    },
  ],
  totalCents: -38749,
};
