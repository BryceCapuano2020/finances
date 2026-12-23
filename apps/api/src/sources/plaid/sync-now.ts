import type { SyncOutcome } from "../../mcp/contract.ts";
import { SKIPPED } from "../../sync.ts";
import type { PlaidDeps } from "./client.ts";
import type { PlaidItems } from "./items.ts";
import { syncRuns } from "./runs.ts";
import { runPlaidSync } from "./source.ts";

export type SyncNowResult =
  | { kind: "unknown" | "not_live" }
  | { kind: "done"; outcome: SyncOutcome };

export const syncRunning = async (db: D1Database, now: Date): Promise<boolean> =>
  (await db
    .prepare("SELECT 1 FROM plaid_locks WHERE name = 'sync' AND expires_at > ?")
    .bind(now.toISOString())
    .first()) !== null;

export const syncNow = async (
  env: Parameters<typeof runPlaidSync>[0],
  deps: PlaidDeps,
  items: PlaidItems,
  itemId: string | null,
): Promise<SyncNowResult> => {
  const listed = await items.list();
  const found = itemId ? listed.find((i) => i.itemId === itemId) : null;
  if (itemId && !found) return { kind: "unknown" };
  if (found && found.status !== "live") return { kind: "not_live" };
  const targets = found ? [found] : listed.filter((i) => i.status === "live");
  const stamp = (deps.now ?? (() => new Date()))().toISOString();
  for (const item of targets) await items.requestSync(item.itemId, stamp);
  const result = await runPlaidSync(env, deps);
  if (!result || result.error?.startsWith(SKIPPED))
    return { kind: "done", outcome: { status: "running" } };
  const wanted = new Set(targets.map((t) => t.itemId));
  const runs = (await syncRuns(env.DB).finishedSince(stamp))
    .filter((r) => wanted.has(r.itemId))
    .map((r) => ({ run_id: r.id, connection_id: r.itemId, counts: r.counts }));
  return {
    kind: "done",
    outcome: { status: "done", ok: result.ok, error: result.error ?? null, runs },
  };
};
