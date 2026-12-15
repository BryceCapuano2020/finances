import { Hono } from "hono";
import { d1Ledger } from "../../db/ledger.ts";
import type { Env } from "../../env.ts";
import type { PlaidDeps } from "./client.ts";
import { type Ctx, handle } from "./handle.ts";
import { plaidItems } from "./items.ts";
import { undoLink, withLinkLock } from "./link-drive.ts";
import { tryLock, unlock } from "./locks.ts";
import { syncRuns } from "./runs.ts";
import { runPlaidSync } from "./source.ts";

const clock = (deps: PlaidDeps) => (deps.now ?? (() => new Date()))();

const LINK_PREFIX = "link:";

const undoLinkRoute = async (c: Ctx, deps: PlaidDeps, itemId: string) => {
  const db = c.env.DB;
  const found = await db
    .prepare("SELECT 1 FROM plaid_items WHERE item_id = ?")
    .bind(itemId)
    .first();
  if (!found) return c.json({ error: "Unknown item" }, 404);
  const now = clock(deps);
  if (!(await tryLock(db, now))) return c.json({ error: "A sync is running" }, 409);
  try {
    const skipped = await withLinkLock(db, itemId, now, () =>
      undoLink(db, itemId, now.toISOString()),
    );
    if (!skipped) return c.json({ error: "Linking is running" }, 409);
    return c.json({ ok: true, skipped });
  } finally {
    await unlock(db);
  }
};

export const runRoutes = (deps: PlaidDeps = {}) =>
  new Hono<{ Bindings: Env }>()
    .post(
      "/runs/:id/undo",
      handle(deps, async (c, { vault }) => {
        const db = c.env.DB;
        const id = c.req.param("id") ?? "";
        if (id.startsWith(LINK_PREFIX)) return undoLinkRoute(c, deps, id.slice(LINK_PREFIX.length));
        const runs = syncRuns(db);
        const run = await runs.get(id);
        if (!run) return c.json({ error: "Unknown run" }, 404);
        if (run.undoneAt) return c.json({ error: "Run was already undone" }, 409);
        if ((await runs.newest(run.itemId))?.id !== run.id)
          return c.json({ error: "Undo the newest run first" }, 409);
        const now = clock(deps);
        if (!(await tryLock(db, now))) return c.json({ error: "A sync is running" }, 409);
        try {
          const stamp = now.toISOString();
          const outcome = await d1Ledger(db, () => stamp).undoSession(run.id, { allowSync: true });
          const items = plaidItems(db, vault);
          await items.saveCursor(run.itemId, run.cursorBefore, stamp);
          await items.setStatus(run.itemId, "paused", stamp);
          await runs.markUndone(run.id, stamp);
          const skipped =
            outcome.kind === "done"
              ? outcome.skipped
              : outcome.kind === "stale"
                ? outcome.rows
                : [];
          return c.json({ ok: true, skipped });
        } finally {
          await unlock(db);
        }
      }),
    )
    .post(
      "/items/:id/resume",
      handle(deps, async (c, { vault }) => {
        const items = plaidItems(c.env.DB, vault);
        const item = await items.get(c.req.param("id") ?? "");
        if (!item) return c.json({ error: "Unknown item" }, 404);
        if (item.status !== "paused") return c.json({ error: "Item is not paused" }, 409);
        const stamp = clock(deps).toISOString();
        await items.setStatus(item.itemId, "live", stamp);
        await items.requestSync(item.itemId, stamp);
        c.executionCtx.waitUntil(runPlaidSync(c.env, deps));
        return c.json({ ok: true });
      }),
    );
