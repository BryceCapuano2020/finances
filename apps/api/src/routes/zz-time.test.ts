import { appendFileSync } from "node:fs";
import { addDays } from "@finances/core";
import { it } from "vitest";
import { makeAccount, makeCategory, makeTransaction as txn } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

it("time", { timeout: 120_000 }, async () => {
  const store = d1Ledger(testD1());
  await store.upsertAccounts([makeAccount()]);
  await store.upsertCategories([makeCategory()]);
  const rows = Array.from({ length: 5000 }, (_, i) =>
    txn({ id: `r${i}`, date: addDays("2026-12-01", -(i % 1000)), merchant: `Stall ${i % 40}` }),
  );
  await store.upsertTransactions(rows);
  const app = ledgerRoutes(() => store);
  for (const q of [
    "limit=500",
    "limit=500&text=stall",
    "limit=500&text=nothing",
    "limit=500&text=st",
    "limit=500&text=stall",
  ]) {
    const start = performance.now();
    await (await app.request(`/transactions?${q}`)).json();
    appendFileSync(
      "/private/tmp/claude-501/s/264995526785/scratchpad/time.txt",
      `${q} ${Math.round(performance.now() - start)} ms\n`,
    );
  }
});
