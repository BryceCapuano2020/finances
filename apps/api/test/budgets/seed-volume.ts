import type { Account, BudgetLine, Category, Transaction } from "@finances/core";
import { d1Ledger } from "../../src/db/ledger.ts";

const VOLUME = {
  transactions: 50_000,
  accounts: 30,
  categories: 200,
  changeBatches: 5_000,
  splits: 500,
  paybacks: 400,
  dateEdits: 300,
};

const VOLUME_FIRST_DAY = "2026-01-01";
export const VOLUME_LAST_DAY = "2030-12-31";

const DAY_MS = 86_400_000;
const DAYS = 1_826;
const MERCHANTS = 400;
const CHUNK = 2_000;
const GROUPS = ["Food", "Home", "Transport", "Health", "Leisure", "Shopping", "Bills", "Giving"];
const EXPENSE_CATEGORIES = VOLUME.categories - 4;

const lcg = (seed: number) => () => {
  seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
  return seed / 4_294_967_296;
};

const isoDay = (offset: number) =>
  new Date(Date.parse(VOLUME_FIRST_DAY) + offset * DAY_MS).toISOString().slice(0, 10);

const accounts = (): Account[] =>
  Array.from({ length: VOLUME.accounts }, (_, i) => {
    const type: Account["type"] =
      i < 8 ? "cash" : i < 18 ? "credit" : i < 24 ? "investment" : i < 27 ? "loan" : "other";
    return {
      id: `vol-acct-${i}`,
      source: "plaid",
      externalId: `vol-ext-${i}`,
      name: `Volume Account ${i}`,
      institution: `Volume Institution ${i % 6}`,
      type,
      subtype: "",
      balanceCents: (type === "credit" || type === "loan" ? -1 : 1) * (40_000 + i * 70_000),
      updatedAt: `${VOLUME_LAST_DAY}T08:00:00Z`,
    };
  });

const category = (id: string, name: string, group: string, kind: Category["kind"]) => ({
  id,
  name,
  group,
  kind,
  variability: null,
  rollover: false,
  emoji: "",
  disabled: false,
});

const categories = (): Category[] => [
  category("vol-income-0", "Paycheck", "Income", "income"),
  category("vol-income-1", "Interest", "Income", "income"),
  category("vol-income-2", "Refunds", "Income", "income"),
  category("vol-transfer", "Transfer", "Transfers", "transfer"),
  ...Array.from({ length: EXPENSE_CATEGORIES }, (_, i) => ({
    ...category(
      `vol-cat-${i}`,
      `Volume Category ${i}`,
      GROUPS[i % GROUPS.length] ?? "Food",
      "expense",
    ),
    variability: (["fixed", "flexible", "non_monthly"] as const)[i % 3] ?? null,
  })),
];

const transactions = (): Transaction[] => {
  const next = lcg(11);
  return Array.from({ length: VOLUME.transactions }, (_, i): Transaction => {
    const day = Math.floor((i * DAYS) / VOLUME.transactions);
    const pay = i % 40 === 0;
    const merchant = Math.floor(next() * MERCHANTS);
    return {
      id: `vol-txn-${String(i).padStart(6, "0")}`,
      accountId: `vol-acct-${pay ? 0 : Math.floor(next() * 18)}`,
      date: isoDay(day),
      amountCents: pay ? 320_000 : -(250 + Math.floor(next() * 30_000)),
      merchant: pay ? "Volume Employer" : `Volume Merchant ${merchant}`,
      rawDescription: pay ? "VOLUME EMPLOYER PAYROLL" : `VOLUME MERCHANT ${merchant} #${i}`,
      categoryId: pay
        ? "vol-income-0"
        : merchant % 15 === 0
          ? null
          : `vol-cat-${merchant % EXPENSE_CATEGORIES}`,
      notes: "",
      pending: day > DAYS - 3,
      reviewed: next() < 0.8,
    };
  });
};

const txnId = (i: number) => `vol-txn-${String(i).padStart(6, "0")}`;

const months = () =>
  Array.from({ length: 60 }, (_, i) => {
    const year = 2026 + Math.floor(i / 12);
    return `${year}-${String((i % 12) + 1).padStart(2, "0")}`;
  });

const budgetLines = (month: string): BudgetLine[] =>
  Array.from({ length: 60 }, (_, i) => ({
    month,
    categoryId: `vol-cat-${i}`,
    plannedCents: 15_000 + i * 500,
    rolloverCents: 0,
  }));

const runAll = async (db: D1Database, statements: D1PreparedStatement[]) => {
  for (let i = 0; i < statements.length; i += CHUNK) await db.batch(statements.slice(i, i + CHUNK));
};

const step = (count: number) => Math.floor(VOLUME.transactions / count);

const splits = (db: D1Database) =>
  Array.from({ length: VOLUME.splits }, (_, i) =>
    db.prepare("INSERT INTO transaction_splits (transaction_id, lines_json) VALUES (?, ?)").bind(
      txnId(i * step(VOLUME.splits) + 1),
      JSON.stringify([
        { categoryId: `vol-cat-${i % EXPENSE_CATEGORIES}`, amountCents: -100 },
        { categoryId: `vol-cat-${(i + 7) % EXPENSE_CATEGORIES}`, amountCents: -150 },
      ]),
    ),
  );

const paybacks = (db: D1Database) =>
  Array.from({ length: VOLUME.paybacks }, (_, i) =>
    db
      .prepare(
        "INSERT INTO payback_links (id, charge_id, payback_id, confirmed) VALUES (?, ?, ?, 1)",
      )
      .bind(
        `vol-payback-${i}`,
        txnId(i * step(VOLUME.paybacks) + 2),
        txnId(i * step(VOLUME.paybacks) + 5),
      ),
  );

const dateEdits = (db: D1Database) =>
  Array.from({ length: VOLUME.dateEdits }, (_, i) => {
    const index = i * step(VOLUME.dateEdits) + 3;
    const day = Math.floor((index * DAYS) / VOLUME.transactions);
    return db
      .prepare(
        "INSERT INTO transaction_overrides (transaction_id, date, notes, updated_at) VALUES (?, ?, ?, ?)",
      )
      .bind(txnId(index), isoDay(Math.max(0, day - 2)), "moved", `${VOLUME_LAST_DAY}T08:00:00Z`);
  });

const changeLog = (db: D1Database) =>
  Array.from({ length: VOLUME.changeBatches }, (_, i) => {
    const id = `vol-batch-${i}`;
    const at = `${isoDay(Math.floor((i * DAYS) / VOLUME.changeBatches))}T12:00:00Z`;
    const target = txnId((i * 7) % VOLUME.transactions);
    const actor = i % 5 === 0 ? { kind: "sync", source: "plaid" } : { kind: "user" };
    return [
      db
        .prepare("INSERT INTO change_batches (id, at, actor_json, counts_json) VALUES (?, ?, ?, ?)")
        .bind(id, at, JSON.stringify(actor), i % 5 === 0 ? JSON.stringify({ added: 3 }) : null),
      db
        .prepare(
          `INSERT INTO change_rows (batch_id, tbl, key_json, before_json, after_json, label, label_date)
           VALUES (?, 'transaction_overrides', ?, ?, ?, ?, ?)`,
        )
        .bind(
          id,
          JSON.stringify([target]),
          JSON.stringify({ reviewed: 0 }),
          JSON.stringify({ reviewed: 1 }),
          "Volume Merchant",
          at.slice(0, 10),
        ),
    ];
  }).flat();

export const seedVolume = async (db: D1Database) => {
  const ledger = d1Ledger(db, () => `${VOLUME_LAST_DAY}T08:00:00Z`);
  const all = accounts();
  await ledger.upsertAccounts(all);
  await ledger.upsertCategories(categories());
  const rows = transactions();
  for (let i = 0; i < rows.length; i += CHUNK)
    await ledger.upsertTransactions(rows.slice(i, i + CHUNK));
  for (const month of months()) await ledger.replaceBudget(month, budgetLines(month));
  await ledger.recordBalances(
    Array.from({ length: Math.floor(DAYS / 7) }, (_, w) =>
      all.map((a) => ({
        accountId: a.id,
        balanceCents: a.balanceCents + w * 300,
        date: isoDay(w * 7),
      })),
    ).flat(),
  );
  await runAll(db, [...splits(db), ...paybacks(db), ...dateEdits(db), ...changeLog(db)]);
  return ledger;
};
