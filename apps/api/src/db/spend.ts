import type { SpendLedger } from "@finances/core";

const nextMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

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
      .bind(`${month}-01`, `${nextMonth(month)}-01`)
      .first<number>("total");
    return total ?? 0;
  },
});
