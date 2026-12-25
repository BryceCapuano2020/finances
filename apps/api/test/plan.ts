import { monthLines, setPlan } from "@finances/core";
import { d1Ledger } from "../src/db/ledger.ts";
import { budgetLines } from "../src/db/write/budget.ts";
import { ledgerRoutes } from "../src/routes/ledger.ts";
import { makeCategory } from "./builders.ts";
import { testD1 } from "./d1.ts";

export const BASE = { rent: 100_000, food: 30_000, fun: 5_000 };
export type Category = keyof typeof BASE;
export type Plan = Partial<Record<Category, number>>;
export const CATEGORIES = Object.keys(BASE) as Category[];

export const setup = async (today = "2026-12-15", first = "2026-11") => {
  let n = 0;
  const db = testD1();
  const clock = { date: `${first}-05` };
  const store = d1Ledger(
    db,
    () => `${clock.date}T12:00:00Z`,
    () => `id${++n}`,
  );
  await store.upsertCategories(CATEGORIES.map((id) => makeCategory({ id, name: id })));
  for (const id of CATEGORIES) await store.setBudgetLine(first, id, BASE[id]);
  clock.date = today;
  const app = ledgerRoutes(() => store);
  const shown = async (month = "2027-01"): Promise<Plan> =>
    Object.fromEntries(
      monthLines(await budgetLines(db, [month], "2028-01"), month).map((l) => [
        l.categoryId,
        l.plannedCents,
      ]),
    );
  const latest = async () =>
    (
      (await db
        .prepare("SELECT id FROM change_batches ORDER BY seq DESC LIMIT 1")
        .first<{ id: string }>()) as { id: string }
    ).id;
  const set = async (category: Category, cents: number | null, month = "2027-01") => {
    if (cents === null) await store.deleteBudgetLine(month, category);
    else await store.setBudgetLine(month, category, cents);
    return latest();
  };
  const plan = async (lines: [Category, number | null][], month = "2027-01") => {
    await store.run(setPlan, {
      month,
      lines: lines.map(([category, planned_cents]) => ({ category, planned_cents })),
    });
    return latest();
  };
  const undo = async (id: string) => {
    const res = await app.request(`/changes/${id}/undo`, { method: "POST" });
    const body = (await res.json()) as { id?: string; skipped?: unknown[] };
    return { status: res.status, id: body.id ?? "", skipped: body.skipped ?? [] };
  };
  const stored = async (month = "2027-01") =>
    (await db.prepare("SELECT * FROM budget_lines WHERE month = ?").bind(month).all()).results
      .length;
  const batches = async () => (await store.changes(null, 200)).batches.length;
  const together = async (kind: string, ids: string[]) => {
    if (kind === "group") return (await store.undoGroup(ids)).kind;
    await db
      .prepare(
        "UPDATE change_batches SET session_id = 's' WHERE id IN (SELECT value FROM json_each(?))",
      )
      .bind(JSON.stringify(ids))
      .run();
    return (await store.undoSession("s")).kind;
  };
  return { db, app, store, clock, shown, set, plan, undo, stored, latest, batches, together };
};

export const MONTHS = ["2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03"];

export interface Change {
  month: string;
  category: Category;
  before: number | undefined;
  after: number | undefined;
  id: string;
  undoneBy?: string;
  reverses?: boolean;
}

export const model = () => {
  const own = new Map<string, Plan>([["2026-10", { ...BASE }]]);
  const source = (month: string) =>
    [...own.keys()]
      .filter((m) => m < month)
      .sort()
      .at(-1) as string;
  const shown = (month: string): Plan => ({ ...(own.get(month) ?? own.get(source(month))) });
  const writeDown = (month: string, today: string) => {
    const down = MONTHS.filter(
      (m) => !own.has(m) && (m === month || (m <= today && source(m) <= month && month < m)),
    ).map((m) => [m, shown(m)] as const);
    for (const [m, plan] of down) own.set(m, plan);
  };
  const put = (month: string, category: Category, cents: number | undefined) => {
    const plan = { ...own.get(month) };
    if (cents === undefined) delete plan[category];
    else plan[category] = cents;
    if (Object.keys(plan).length) own.set(month, plan);
    else own.delete(month);
  };
  return { own, shown, source, writeDown, put };
};

export const seeded = (seed: number) => {
  let state = seed;
  return (below: number) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % below;
  };
};
