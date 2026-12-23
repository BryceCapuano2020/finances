import { type ChangeBatch, monthLines } from "@finances/core";
import { expect, it } from "vitest";
import { dump } from "../../../test/changes/fixture.ts";
import { racing } from "../../../test/changes/race.ts";
import { CATEGORIES, MONTHS, seeded, setup } from "../../../test/plan.ts";
import { d1Ledger } from "../ledger.ts";
import { budgetLines } from "../write/budget.ts";

const AMOUNTS = [0, 100, 200, null];

const play = async (seed: number) => {
  const pick = seeded(seed);
  const t = await setup();
  const any = <T>(items: readonly T[]) => items[pick(items.length)] as T;
  const edit = async () => {
    const month = any(MONTHS.slice(1));
    const category = any(CATEGORIES);
    const cents = any(AMOUNTS);
    if (cents === null) await t.store.deleteBudgetLine(month, category);
    else await t.store.setBudgetLine(month, category, cents);
  };
  const shown = async (month: string, category: string) =>
    monthLines(await budgetLines(t.db, [month], "2028-01"), month).find(
      (l) => l.categoryId === category,
    )?.plannedCents ?? null;
  const rowsOf = async (batch: ChangeBatch) =>
    Promise.all(
      batch.rows
        .filter((r) => r.field === "*" || r.field === "planned_cents")
        .map(async (r) => {
          const [month = "", category = ""] = r.entityId.split("|");
          const before = r.before as number | { planned_cents: number } | null;
          return {
            kept: (await t.stored(month)) > 0,
            now: await shown(month, category),
            before: typeof before === "object" ? (before?.planned_cents ?? null) : before,
          };
        }),
    );
  for (let step = 0; step < 25; step++) {
    const batches = (await t.store.changes(null, 200)).batches.filter((b) => !b.undoneBy);
    if (pick(2) === 0 || !batches.length) {
      await edit();
      continue;
    }
    const target = any(batches.slice(0, 6));
    const interrupted = pick(3) === 0;
    let before = await dump(t.db);
    const ledger = d1Ledger(
      racing(
        t.db,
        async () => {
          await edit();
          before = await dump(t.db);
        },
        interrupted ? 1 : 0,
      ),
      () => "2026-12-15T12:00:00Z",
    );
    const outcome = await ledger.undoChange(target.id, false);
    if (outcome.kind !== "done") expect(await dump(t.db), `seed ${seed}`).toEqual(before);
    else if (!outcome.skipped.length)
      for (const row of await rowsOf(target))
        if (row.kept) expect(row.now ?? 0, `seed ${seed} step ${step}`).toBe(row.before ?? 0);
  }
};

it("an undo or redo restores the state before the change or changes nothing", async () => {
  for (let seed = 1; seed <= 40; seed++) await play(seed);
}, 60_000);
