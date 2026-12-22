import {
  addDays,
  billAmountEdit,
  type Command,
  type DateRange,
  decideScheduleEntry,
  deleteScheduleEntry,
  type IsoDate,
  monthEnd,
  monthOf,
  rangeProblem,
  saveScheduleEntry,
  scheduleView,
} from "@finances/core";
import { type Context, Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import { scheduledSnapshot } from "../db/scheduled-snapshot.ts";
import { isoDate, objectList, plainObject } from "../parse.ts";
import { badRequest } from "./ledger-respond.ts";

const HISTORY_DAYS = 730;
const STATUS = { not_found: 404, stale: 409 } as const;

const body = async (c: Context) => plainObject(await c.req.json().catch(() => null));

export const ledgerScheduleRoutes = (
  store: () => OverridableLedger,
  today: (c: { env: unknown }) => IsoDate,
) => {
  const app = new Hono();

  const run = async <I>(
    c: Context,
    command: Command<I>,
    input: unknown,
    answer: object = {},
  ): Promise<Response> => {
    const outcome = await store().run(command, input);
    if (outcome.ok) return c.json({ ...answer, changeId: outcome.plan.changeId });
    const status = STATUS[outcome.code as keyof typeof STATUS] ?? 400;
    return Response.json({ error: outcome.message }, { status });
  };

  const planMoves = async (id: string, cents: unknown, month: unknown, day: IsoDate) => {
    if (typeof month !== "string" || !isoDate(`${month}-01`) || !Number.isInteger(cents)) return [];
    const snapshot = await scheduledSnapshot(store(), addDays(day, -HISTORY_DAYS), day);
    return billAmountEdit(snapshot, id, cents as number, month, day)?.lines ?? [];
  };

  const suggestionIds = async () =>
    (await store().scheduleEntries()).filter((e) => e.state === "suggested").map((e) => e.id);

  app.get("/schedule", async (c) => {
    const day = today(c);
    const month = monthOf(day);
    const from = isoDate(c.req.query("from") ?? `${month}-01`);
    const to = isoDate(c.req.query("to") ?? monthEnd(month));
    if (!from || !to) return badRequest("from and to must be dates like 2030-01-31");
    const problem = rangeProblem({ from, to });
    if (problem) return badRequest(problem);
    const ledger = store();
    const history = addDays(day, -HISTORY_DAYS);
    const snapshot = await ledger.snapshot(from < history ? from : history, day);
    const entries = await ledger.scheduleEntries();
    const range: DateRange = { from, to };
    return c.json(scheduleView(entries, snapshot.transactions, range, day));
  });

  app.post("/schedule", async (c) => {
    const items = objectList((await body(c))?.entries);
    if (!items) return badRequest("entries must be a list of objects");
    if (items.some((item) => "id" in item || "create" in item))
      return badRequest("id cannot be given for a new entry");
    const entries = items.map((item) => ({
      ...item,
      id: `manual:${crypto.randomUUID()}`,
      create: true,
    }));
    return run(
      c,
      saveScheduleEntry,
      { entries, suggestionIds: await suggestionIds(), today: today(c) },
      { ids: entries.map((e) => e.id) },
    );
  });

  app.patch("/schedule/:id", async (c) => {
    const fields = await body(c);
    if (!fields || Object.keys(fields).length === 0) return badRequest("give a field to change");
    if ("id" in fields || "create" in fields) return badRequest("id cannot be changed");
    const { planMonth, ...changes } = fields;
    const id = c.req.param("id");
    const entry = { ...changes, id, create: false };
    const lines = await planMoves(id, changes.amountCents, planMonth, today(c));
    return run(c, saveScheduleEntry, { entries: [entry], lines, today: today(c) });
  });

  app.post("/schedule/decide", async (c) =>
    run(c, decideScheduleEntry, { decisions: (await body(c))?.decisions, today: today(c) }),
  );

  app.delete("/schedule/:id", (c) => run(c, deleteScheduleEntry, { ids: [c.req.param("id")] }));

  return app;
};
