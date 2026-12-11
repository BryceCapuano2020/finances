import { addMonths, type SpendLedger } from "@finances/core";

export const d1Spend = (db: D1Database): SpendLedger => ({
  async record({ at, feature, model, costCents }) {
    await db
      .prepare("INSERT INTO llm_spend (at, feature, model, cost_cents) VALUES (?, ?, ?, ?)")
      .bind(at, feature, model, costCents)
      .run();
  },
  async monthTotal(month) {
    const total = await db
      .prepare(
        "SELECT COALESCE(SUM(cost_cents), 0) AS total FROM llm_spend WHERE at >= ? AND at < ?",
      )
      .bind(`${month}-01`, `${addMonths(month, 1)}-01`)
      .first<number>("total");
    return total ?? 0;
  },
});
