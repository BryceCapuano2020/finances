import { searchAmountRange, type TransactionQuery, UNMATCHED, WORD_BREAKS } from "@finances/core";

type ListQuery = TransactionQuery & {
  accountId?: string;
  limit: number;
  offset?: number;
  before?: { date: string; id: string };
  openOnly?: boolean;
  bankText?: boolean;
};

const categoryExpr = "CASE WHEN o.category_override = 1 THEN o.category_id ELSE t.category_id END";
const notesExpr = "COALESCE(o.notes, t.notes)";
const reviewedExpr = "COALESCE(o.reviewed, t.reviewed)";
const merchantExpr = "COALESCE(o.merchant, t.merchant)";
const dateExpr = "COALESCE(o.date, t.date)";

export const transactionSelect = `
  SELECT t.id, t.account_id, ${dateExpr} AS date, t.amount_cents, ${merchantExpr} AS merchant,
    t.raw_description,
    ${categoryExpr} AS category_id,
    COALESCE(o.category_override, 0) AS category_from_user,
    t.provider_category, t.category_confidence, t.logo_url, t.counterparty,
    (SELECT json_group_array(tag_id) FROM
      (SELECT tag_id FROM transaction_tags WHERE transaction_id = t.id ORDER BY tag_id)) AS tag_ids_json,
    o.count_as_spending AS count_as_spending,
    CASE WHEN o.merchant IS NOT NULL AND o.merchant != t.merchant THEN t.merchant END AS source_merchant,
    CASE WHEN t.bank_merchant != t.merchant THEN t.bank_merchant END AS bank_merchant,
    (SELECT lines_json FROM transaction_splits WHERE transaction_id = t.id) AS splits_json,
    ${notesExpr} AS notes,
    t.pending,
    ${reviewedExpr} AS reviewed
  FROM transactions t
  LEFT JOIN transaction_overrides o ON o.transaction_id = t.id`;

const isSplit = "EXISTS (SELECT 1 FROM transaction_splits s WHERE s.transaction_id = t.id)";
const lineAmount = "ABS(json_extract(l.value, '$.amountCents'))";
const lineCategory = "json_extract(l.value, '$.categoryId')";

const anyLine = (condition: string) =>
  `EXISTS (SELECT 1 FROM transaction_splits s, json_each(s.lines_json) l WHERE s.transaction_id = t.id AND ${condition})`;

const parentOrLine = (parent: string, line: string) =>
  `((NOT ${isSplit} AND ${parent}) OR ${anyLine(line)})`;

const wholeOrLine = (whole: string, line: string) => `((${whole}) OR ${anyLine(line)})`;

const ANY_OF = "IN (SELECT value FROM json_each(?))";
const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

const D1_PATTERN_BYTES = 50;

const holding = (text: string) => {
  const like = `%${escapeLike(text)}%`;
  return new TextEncoder().encode(like).length <= D1_PATTERN_BYTES
    ? { value: like, in: (expr: string) => `${expr} LIKE ? ESCAPE '\\'` }
    : { value: text, in: (expr: string) => `instr(lower(${expr}), lower(?)) > 0` };
};

const transactionFilter = (q: Partial<ListQuery>, day: string = dateExpr) => {
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, ...values: unknown[]) => {
    where.push(sql);
    params.push(...values);
  };
  const accountIds = [...(q.accountIds ?? []), ...(q.accountId ? [q.accountId] : [])];

  if (q.from) add(`${day} >= ?`, q.from);
  if (q.to) add(`${day} <= ?`, q.to);
  if (accountIds.length) add(`t.account_id ${ANY_OF}`, JSON.stringify(accountIds));
  if (q.openOnly && !accountIds.length)
    add("t.account_id NOT IN (SELECT id FROM accounts WHERE closed_on IS NOT NULL)");
  if (q.exceptAccountIds?.length)
    add(`t.account_id NOT ${ANY_OF}`, JSON.stringify(q.exceptAccountIds));
  if (q.merchants?.length) add(`${merchantExpr} ${ANY_OF}`, JSON.stringify(q.merchants));
  if (q.exceptMerchants?.length)
    add(`${merchantExpr} NOT ${ANY_OF}`, JSON.stringify(q.exceptMerchants));
  const categoryLists = [
    ...(q.categoryIds?.length ? [{ test: ANY_OF, ids: q.categoryIds }] : []),
    ...(q.exceptCategoryIds?.length ? [{ test: `NOT ${ANY_OF}`, ids: q.exceptCategoryIds }] : []),
  ];
  if (categoryLists.length) {
    const held = (column: string) =>
      categoryLists.map((l) => `COALESCE(${column}, '') ${l.test}`).join(" AND ");
    const picked = categoryLists.map((l) => JSON.stringify(l.ids));
    add(parentOrLine(held(categoryExpr), held(lineCategory)), ...picked, ...picked);
  }
  if (q.tagIds?.length) {
    add(
      `EXISTS (SELECT 1 FROM transaction_tags x WHERE x.transaction_id = t.id AND x.tag_id ${ANY_OF})`,
      JSON.stringify(q.tagIds),
    );
  }
  if (q.exceptTagIds?.length) {
    add(
      `NOT EXISTS (SELECT 1 FROM transaction_tags x WHERE x.transaction_id = t.id AND x.tag_id ${ANY_OF})`,
      JSON.stringify(q.exceptTagIds),
    );
  }
  const bounds = [
    ...(q.minCents === undefined ? [] : [{ op: ">=", cents: q.minCents }]),
    ...(q.maxCents === undefined ? [] : [{ op: "<=", cents: q.maxCents }]),
  ];
  if (bounds.length)
    add(
      wholeOrLine(
        bounds.map((b) => `ABS(t.amount_cents) ${b.op} ?`).join(" AND "),
        bounds.map((b) => `${lineAmount} ${b.op} ?`).join(" AND "),
      ),
      ...bounds.map((b) => b.cents),
      ...bounds.map((b) => b.cents),
    );
  if (q.direction === "in") add("t.amount_cents > 0");
  if (q.direction === "out") add("t.amount_cents < 0");
  if (q.reviewed !== undefined) add(`${reviewedExpr} = ?`, q.reviewed ? 1 : 0);
  if (q.unmatched !== undefined)
    add(
      `${q.unmatched ? "" : "NOT "}EXISTS (SELECT 1 FROM transaction_flags f WHERE f.transaction_id = t.id AND f.reason = ?)`,
      UNMATCHED,
    );
  if (q.text) {
    const text = holding(q.text);
    const amount = searchAmountRange(q.text);
    const named = (categoryId: string) =>
      `EXISTS (SELECT 1 FROM categories c WHERE c.id = ${categoryId} AND ${text.in("c.name")})`;
    const clauses = [
      text.in(merchantExpr),
      text.in("t.merchant"),
      text.in(notesExpr),
      text.in("t.counterparty"),
      parentOrLine(named(categoryExpr), named(lineCategory)),
    ];
    const values: unknown[] = Array(clauses.length + 1).fill(text.value);
    const written = q.text.trim();
    if (amount === null && q.bankText !== false && written) {
      clauses.push(
        `(${holding(written).in("t.raw_description")} AND EXISTS (SELECT 1 FROM json_each(?) b WHERE instr(lower(' ' || t.raw_description), b.value || lower(?)) > 0))`,
      );
      values.push(holding(written).value, JSON.stringify(WORD_BREAKS), written);
    }
    if (amount !== null) {
      clauses.push(
        wholeOrLine("ABS(t.amount_cents) BETWEEN ? AND ?", `${lineAmount} BETWEEN ? AND ?`),
      );
      values.push(amount.min, amount.max, amount.min, amount.max);
    }
    add(`(${clauses.join(" OR ")})`, ...values);
  }
  return { where: where.length ? `WHERE ${where.join(" AND ")}` : "", params };
};

export type PageQuery = Omit<ListQuery, "limit"> & { limit?: number };

const branch = (
  { before, ...q }: Omit<PageQuery, "limit" | "offset">,
  day: string,
  own: string,
) => {
  const to = before && (!q.to || before.date < q.to) ? before.date : q.to;
  const filter = transactionFilter({ ...q, ...(to ? { to } : {}) }, day);
  const where = [own, filter.where.replace(/^WHERE /, ""), before ? `(${day}, t.id) < (?, ?)` : ""]
    .filter(Boolean)
    .join(" AND ");
  return { where, params: [...filter.params, ...(before ? [before.date, before.id] : [])] };
};

export const transactionPage = ({ limit, offset = 0, ...query }: PageQuery) => {
  const plain = branch(query, "t.date", "o.date IS NULL");
  const moved = branch(query, "o.date", "o.date IS NOT NULL");
  if (limit === undefined) {
    // A whole window: read each part straight from its index, no page step.
    const sql = `SELECT * FROM (
      ${transactionSelect} WHERE ${plain.where}
      UNION ALL
      ${transactionSelect} WHERE ${moved.where}) ORDER BY date DESC, id DESC`;
    return { sql, params: [...plain.params, ...moved.params] };
  }
  const sql = `WITH page AS (
      SELECT id, day FROM (
        SELECT * FROM (
          SELECT t.id AS id, t.date AS day FROM transactions t
          LEFT JOIN transaction_overrides o ON o.transaction_id = t.id
          WHERE ${plain.where} ORDER BY t.date DESC, t.id DESC LIMIT ?)
        UNION ALL
        SELECT t.id, o.date FROM transactions t
        JOIN transaction_overrides o ON o.transaction_id = t.id
        WHERE ${moved.where})
      ORDER BY day DESC, id DESC LIMIT ? OFFSET ?)
    ${transactionSelect} JOIN page ON page.id = t.id ORDER BY page.day DESC, page.id DESC`;
  const params = [...plain.params, limit + offset, ...moved.params, limit, offset];
  return { sql, params };
};

// Account ids with at least one row dated in [from, to], by the date the user
// set. Two index reads: rows with no moved date, then rows with one. Same
// window rule as `transactionPage`, so the filter list matches the UI.
export const accountsWithRowsSql = (from: string, to: string) => ({
  sql: `SELECT account_id FROM (
      SELECT DISTINCT t.account_id AS account_id FROM transactions t
      LEFT JOIN transaction_overrides o ON o.transaction_id = t.id
      WHERE o.date IS NULL AND t.date >= ? AND t.date <= ?
      UNION
      SELECT t.account_id FROM transactions t
      JOIN transaction_overrides o ON o.transaction_id = t.id
      WHERE o.date IS NOT NULL AND o.date >= ? AND o.date <= ?)
    ORDER BY account_id`,
  params: [from, to, from, to],
});
