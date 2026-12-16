import { makeAccount, makeTransaction } from "../builders.ts";
import { type WriteFixture, writeFixture } from "./write-fixture.ts";

export const BANK = "rbank";
const CHECKING = "a1";

interface Twin {
  key: string;
  ingotDate: string;
  bankDate: string;
  cents: number;
  ingotName: string;
  bankName: string;
}

const twin = (
  key: string,
  ingotDate: string,
  bankDate: string,
  cents: number,
  ingotName: string,
  bankName: string,
): Twin => ({ key, ingotDate, bankDate, cents, ingotName, bankName });

const TWINS: Twin[] = [
  twin("a0", "2030-03-20", "2030-03-20", -1_000, "Orchard A", "TXN 900"),
  twin("a1", "2030-03-21", "2030-03-21", -1_013, "Orchard B", "TXN 901"),
  twin("a2", "2030-03-22", "2030-03-22", -1_026, "Orchard C", "TXN 902"),
  twin("a3", "2030-03-23", "2030-03-23", -1_039, "Orchard D", "TXN 903"),
  twin("b0", "2030-04-01", "2030-04-02", -2_000, "Willow A", "TXN 800"),
  twin("b1", "2030-04-02", "2030-04-04", -2_017, "Willow B", "TXN 801"),
  twin("b2", "2030-04-03", "2030-04-06", -2_034, "Willow C", "TXN 802"),
  twin("b3", "2030-04-04", "2030-04-09", -2_051, "Willow D", "TXN 803"),
  twin("d0", "2030-03-25", "2030-03-26", -550, "Fennel Coffee", "BREW 0"),
  twin("d1", "2030-03-26", "2030-03-27", -550, "Fennel Coffee", "BREW 1"),
  twin("f0", "2030-04-02", "2030-04-04", 3_000, "Store Refund", "RETURN 31"),
  twin("g0", "2030-04-20", "2030-04-22", 45_000, "Card Payment", "AUTOPAY 77"),
  twin("h0", "2030-03-21", "2030-03-23", -1_599, "Stream Plus", "STREAMPLUS 5"),
  twin("h1", "2030-04-20", "2030-04-22", -1_599, "Stream Plus", "STREAMPLUS 5"),
];

const BANK_ONLY = { id: "plaid:bank_only", date: "2030-04-10", cents: -1_200 };
const INGOT_ONLY = { id: "monarch:ingot_only", date: "2030-04-11", cents: -800 };

const sums = (rows: { date: string; cents: number }[]) => {
  const out: Record<string, number> = {};
  for (const r of rows) out[r.date.slice(0, 7)] = (out[r.date.slice(0, 7)] ?? 0) + r.cents;
  return out;
};

export const expectedMonthSums = sums([
  ...TWINS.map((t) => ({ date: t.bankDate, cents: t.cents })),
  BANK_ONLY,
  INGOT_ONLY,
]);

export const bankId = (key: string) => `plaid:${key}`;
export const ingotId = (key: string) => `monarch:${key}`;

export const repairWorld = async (): Promise<WriteFixture> => {
  const f = await writeFixture();
  await f.ledger.upsertAccounts([
    makeAccount({
      id: BANK,
      source: "plaid",
      externalId: "p-rbank",
      name: "Juniper Card",
      institution: "Juniper Bank",
      type: "credit",
      subtype: "credit_card",
    }),
  ]);
  await f.ledger.upsertTransactions([
    ...TWINS.flatMap((t) => [
      makeTransaction({
        id: ingotId(t.key),
        accountId: BANK,
        date: t.ingotDate,
        amountCents: t.cents,
        merchant: t.ingotName,
        categoryId: "c1",
      }),
      makeTransaction({
        id: bankId(t.key),
        accountId: BANK,
        date: t.bankDate,
        amountCents: t.cents,
        merchant: t.bankName,
        rawDescription: t.bankName,
        categoryId: null,
      }),
    ]),
    makeTransaction({
      id: BANK_ONLY.id,
      accountId: BANK,
      date: BANK_ONLY.date,
      amountCents: BANK_ONLY.cents,
      merchant: "SOLO VENDOR 5",
      categoryId: null,
    }),
    makeTransaction({
      id: INGOT_ONLY.id,
      accountId: BANK,
      date: INGOT_ONLY.date,
      amountCents: INGOT_ONLY.cents,
      merchant: "Cash Tip",
      categoryId: null,
    }),
    makeTransaction({
      id: "monarch:chk_in",
      accountId: CHECKING,
      date: "2030-04-05",
      amountCents: 1_000,
      merchant: "Friend Paid Back",
      categoryId: null,
    }),
    makeTransaction({
      id: "monarch:chk_out",
      accountId: CHECKING,
      date: "2030-04-20",
      amountCents: -45_000,
      merchant: "Card Payment",
      categoryId: null,
    }),
  ]);
  await f.ledger.setOverride(ingotId("a0"), { categoryId: "c2" });
  await f.ledger.setOverride(ingotId("a1"), { notes: "shared dinner" });
  await f.ledger.setOverride(ingotId("b1"), { reviewed: true });
  const lines = JSON.stringify([
    { category_id: "c1", amount_cents: -1_000 },
    { category_id: "c2", amount_cents: -1_034 },
  ]);
  await f.db.batch([
    ...[...TWINS.flatMap((t) => [ingotId(t.key), bankId(t.key)]), BANK_ONLY.id, INGOT_ONLY.id].map(
      (id) =>
        f.db
          .prepare("INSERT INTO transaction_flags (transaction_id, reason) VALUES (?, 'unmatched')")
          .bind(id),
    ),
    f.db.prepare("INSERT INTO tags (id, name) VALUES ('t9', 'trip')"),
    f.db
      .prepare("INSERT INTO transaction_tags (transaction_id, tag_id) VALUES (?, 't9')")
      .bind(ingotId("b0")),
    f.db
      .prepare("INSERT INTO transaction_splits (transaction_id, lines_json) VALUES (?, ?)")
      .bind(ingotId("b2"), lines),
    f.db
      .prepare(
        "INSERT INTO payback_links (id, charge_id, payback_id, confirmed) VALUES ('pb1', ?, 'monarch:chk_in', 1)",
      )
      .bind(ingotId("a3")),
    f.db
      .prepare(
        "INSERT INTO transfer_pairs (id, out_id, in_id, confirmed) VALUES ('tp1', 'monarch:chk_out', ?, 1)",
      )
      .bind(ingotId("g0")),
    f.db.prepare("DELETE FROM change_rows"),
    f.db.prepare("DELETE FROM change_batches"),
  ]);
  return f;
};
