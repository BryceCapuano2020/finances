import { Hono } from "hono";
import { d1Ledger } from "../../db/ledger.ts";
import type { Env } from "../../env.ts";
import { plainObject } from "../../parse.ts";
import type { PlaidDeps } from "./client.ts";
import { handle } from "./handle.ts";
import { accountsAdded } from "./held.ts";
import { plaidItems } from "./items.ts";
import { previewRunUndo, repairItem, resumeItem, type UndoResult, undoRun } from "./ops.ts";
import { runPlaidSync } from "./source.ts";
import { syncNow } from "./sync-now.ts";

const clock = (deps: PlaidDeps) => (deps.now ?? (() => new Date()))();

const REFUSALS: Record<
  Exclude<UndoResult["kind"], "done" | "nothing_restored" | "edited">,
  [string, 404 | 409]
> = {
  unknown_item: ["Unknown item", 404],
  unknown_run: ["Unknown run", 404],
  undone: ["Run was already undone", 409],
  not_newest: ["Undo the newest run first", 409],
  sync_running: ["A sync is running", 409],
  linking: ["Linking is running", 409],
  added_by_hand: ["Delete the rows added by hand on this account first", 409],
};

export const runRoutes = (deps: PlaidDeps = {}) =>
  new Hono<{ Bindings: Env }>()
    .get(
      "/runs/:id/undo",
      handle(deps, async (c) => {
        const now = clock(deps);
        const ledger = d1Ledger(c.env.DB, () => now.toISOString());
        const found = await previewRunUndo(c.env.DB, ledger, c.req.param("id") ?? "", now);
        if (!found) return c.json({ ok: true });
        if (found.kind === "edited") {
          const { kind, message, ...why } = found;
          return c.json({ error: message, ...why }, 409);
        }
        const [error, status] = REFUSALS[found.kind];
        return c.json({ error }, status);
      }),
    )
    .post(
      "/runs/:id/undo",
      handle(deps, async (c, { vault }) => {
        const now = clock(deps);
        const body = plainObject(await c.req.json().catch(() => null));
        const result = await undoRun(
          c.env.DB,
          plaidItems(c.env.DB, vault),
          d1Ledger(c.env.DB, () => now.toISOString()),
          c.req.param("id") ?? "",
          now,
          typeof body?.dropEdits === "number" ? body.dropEdits : 0,
        );
        if (result.kind === "done") {
          const { skipped, dropped, waiting } = result;
          return c.json({
            ok: true,
            skipped,
            ...(dropped && { dropped }),
            ...(waiting && { waiting }),
          });
        }
        if (result.kind === "nothing_restored")
          return c.json(
            { error: "Nothing was restored: every row was edited since", skipped: result.skipped },
            409,
          );
        if (result.kind === "edited") {
          const { kind, message, ...why } = result;
          return c.json({ error: message, ...why }, 409);
        }
        const [error, status] = REFUSALS[result.kind];
        return c.json({ error }, status);
      }),
    )
    .post(
      "/items/:id/resume",
      handle(deps, async (c, { vault }) => {
        const items = plaidItems(c.env.DB, vault);
        const result = await resumeItem(items, c.req.param("id") ?? "", clock(deps).toISOString());
        if (result === "unknown") return c.json({ error: "Unknown item" }, 404);
        if (result === "not_paused") return c.json({ error: "Item is not paused" }, 409);
        c.executionCtx.waitUntil(runPlaidSync(c.env, deps));
        return c.json({ ok: true });
      }),
    )
    .post(
      "/items/:id/repaired",
      handle(deps, async (c, { api, vault }) => {
        const items = plaidItems(c.env.DB, vault);
        const id = c.req.param("id") ?? "";
        if (!(await repairItem(items, id, clock(deps).toISOString())))
          return c.json({ error: "Unknown item" }, 404);
        const body = plainObject(await c.req.json().catch(() => null));
        if (body?.addedAccounts === true)
          await accountsAdded(api, c.env.DB, items, id, clock(deps));
        c.executionCtx.waitUntil(runPlaidSync(c.env, deps));
        return c.json({ ok: true });
      }),
    )
    .post(
      "/sync",
      handle(deps, async (c, { vault }) => {
        const body = (plainObject(await c.req.json().catch(() => null)) ?? {}) as {
          itemId?: string;
        };
        const result = await syncNow(c.env, deps, plaidItems(c.env.DB, vault), body.itemId ?? null);
        if (result.kind === "done") return c.json(result.outcome);
        return result.kind === "unknown"
          ? c.json({ error: "Unknown item" }, 404)
          : c.json({ error: "Item is not live" }, 409);
      }),
    );
