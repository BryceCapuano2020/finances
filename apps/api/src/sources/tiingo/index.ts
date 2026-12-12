import { addDays, type IsoDate, type PricePoint } from "@finances/core";
import type { Env } from "../../env.ts";

const SYMBOL = "SPY";
const DEFAULT_BACKFILL_DAYS = 30;

interface TiingoRow {
  date: string;
  close: number;
}

export const prices = async (
  db: D1Database,
  symbol: string,
  from: IsoDate,
  to: IsoDate,
): Promise<PricePoint[]> => {
  const { results } = await db
    .prepare(
      "SELECT symbol, date, close_cents FROM prices WHERE symbol = ? AND date >= ? AND date <= ? ORDER BY date",
    )
    .bind(symbol, from, to)
    .all<{ symbol: string; date: string; close_cents: number }>();
  return results.map((r) => ({ symbol: r.symbol, date: r.date, closeCents: r.close_cents }));
};

const startDate = async (db: D1Database, today: IsoDate): Promise<IsoDate> => {
  const latest = await db
    .prepare("SELECT MAX(date) AS date FROM prices WHERE symbol = ?")
    .bind(SYMBOL)
    .first<{ date: string | null }>();
  if (latest?.date) return latest.date;
  const earliest = await db
    .prepare("SELECT MIN(date) AS date FROM account_balances")
    .first<{ date: string | null }>();
  return earliest?.date ?? addDays(today, -DEFAULT_BACKFILL_DAYS);
};

export const syncPrices = async (
  env: Env,
  db: D1Database,
  today: IsoDate,
  fetchFn: typeof fetch = fetch,
): Promise<{ skipped: boolean; count: number }> => {
  if (!env.TIINGO_API_KEY) {
    console.log("Tiingo: TIINGO_API_KEY is not set, skipping price sync");
    return { skipped: true, count: 0 };
  }
  const query = new URLSearchParams({
    startDate: await startDate(db, today),
    endDate: today,
    format: "json",
  });
  const res = await fetchFn(
    `https://api.tiingo.com/tiingo/daily/${SYMBOL.toLowerCase()}/prices?${query}`,
    {
      headers: { authorization: `Token ${env.TIINGO_API_KEY}`, "content-type": "application/json" },
    },
  );
  if (!res.ok) throw new Error(`Tiingo request failed with ${res.status}`);
  const rows = (await res.json()) as TiingoRow[];
  if (rows.length > 0)
    await db.batch(
      rows.map((r) =>
        db
          .prepare(
            `INSERT INTO prices (symbol, date, close_cents) VALUES (?, ?, ?)
             ON CONFLICT(symbol, date) DO UPDATE SET close_cents = excluded.close_cents`,
          )
          .bind(SYMBOL, r.date.slice(0, 10), Math.round(r.close * 100)),
      ),
    );
  return { skipped: false, count: rows.length };
};
