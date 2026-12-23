import { shortMessage } from "@finances/core";
import type { Env } from "../../env.ts";
import {
  type AgentLedger,
  fail,
  type Outcome,
  ok,
  type PlaidPort,
  type RunView,
} from "../../mcp/contract.ts";
import { type PlaidConfig, type PlaidDeps, plaidConfig } from "./client.ts";
import { plaidItems } from "./items.ts";
import { repairItem, resumeItem, undoRun } from "./ops.ts";
import { syncRuns } from "./runs.ts";
import { runPlaidSync } from "./source.ts";
import { syncNow } from "./sync-now.ts";

const missing = (id: string) =>
  fail({
    code: "not_found",
    message: shortMessage(`No connection ${id}`),
    fix: "Pick an id from list_connections",
  });

const notConfigured = () =>
  fail({
    code: "plaid_not_configured",
    message: "Bank sync is not set up on this server",
    fix: "Ask the owner to configure Plaid, then retry",
  });

const REFUSALS = {
  unknown_item: () => missing("for that run"),
  unknown_run: () =>
    fail({
      code: "not_found",
      message: "No run with that id",
      fix: "Use a run_id from list_connections",
    }),
  undone: () =>
    fail({ code: "already_undone", message: "This run was already undone", fix: "Nothing to do" }),
  not_newest: () =>
    fail({ code: "conflict", message: "A newer run exists", fix: "Undo the newest run first" }),
  sync_running: () =>
    fail({ code: "conflict", message: "A sync is running", fix: "Retry in a minute" }),
  linking: () =>
    fail({ code: "conflict", message: "Linking is running", fix: "Retry in a minute" }),
  added_by_hand: () =>
    fail({
      code: "conflict",
      message: "Rows were added by hand on this account",
      fix: "Delete or move them, then undo",
    }),
} as const;

export const plaidService = (
  env: Env,
  deps: PlaidDeps,
  ledger: AgentLedger,
  waitUntil: (p: Promise<unknown>) => void = () => undefined,
): PlaidPort => {
  const clock = () => (deps.now ?? (() => new Date()))();
  const use = async <T>(run: (config: PlaidConfig) => Promise<Outcome<T>>): Promise<Outcome<T>> => {
    const config = await plaidConfig(env, deps);
    return config ? run(config) : notConfigured();
  };
  return {
    connections: () =>
      use(async ({ vault }) => {
        const items = plaidItems(env.DB, vault);
        const runs = syncRuns(env.DB);
        const listed = await items.list();
        return ok(
          await Promise.all(
            listed.map(async (i) => ({
              id: i.itemId,
              institution: i.institutionName,
              status: i.status,
              history_ready: i.historyReady,
              last_checked: i.lastSyncedAt,
              error: i.error,
              newest_run_id: (await runs.newest(i.itemId))?.id ?? null,
              consent_expires_at: i.consentExpiresAt,
              new_accounts: i.newAccounts,
            })),
          ),
        );
      }),
    sync: (connectionId) =>
      use(async ({ vault }) => {
        const result = await syncNow(env, deps, plaidItems(env.DB, vault), connectionId);
        if (result.kind === "done") return ok(result.outcome);
        if (result.kind === "unknown") return missing(connectionId ?? "");
        return fail({
          code: "conflict",
          message: "This connection is not live",
          fix: "Use resume_connection if it is paused, or ask the owner to finish linking",
        });
      }),
    run: (runId) =>
      use<RunView>(async ({ vault }) => {
        const runs = syncRuns(env.DB);
        const items = plaidItems(env.DB, vault);
        const itemOf = async (itemId: string) =>
          (await items.list()).find((i) => i.itemId === itemId);
        if (runId.startsWith("link:")) {
          const item = await itemOf(runId.split(":")[1] ?? "");
          return item
            ? ok({
                run_id: runId,
                connection_id: item.itemId,
                institution: item.institutionName,
                counts: {},
                link: true,
              })
            : REFUSALS.unknown_item();
        }
        const run = await runs.get(runId);
        if (!run) return REFUSALS.unknown_run();
        if (run.undoneAt) return REFUSALS.undone();
        if ((await runs.newest(run.itemId))?.id !== run.id) return REFUSALS.not_newest();
        return ok({
          run_id: run.id,
          connection_id: run.itemId,
          institution: (await itemOf(run.itemId))?.institutionName ?? "",
          counts: run.counts,
          link: false,
        });
      }),
    undoRun: (runId) =>
      use(async ({ vault }) => {
        const result = await undoRun(env.DB, plaidItems(env.DB, vault), ledger, runId, clock());
        if (result.kind === "nothing_restored")
          return fail({
            code: "stale",
            message: `Nothing was restored: every row was edited since (${result.skipped.length} skipped)`,
            fix: "The run and cursor were left as they were",
          });
        if (result.kind === "edited")
          return fail({
            code: "conflict",
            message: result.message,
            fix: "Undo those edits with undo_change, then undo",
          });
        return result.kind === "done"
          ? ok({ skipped: result.skipped.length, change_id: result.batchId })
          : REFUSALS[result.kind]();
      }),
    resume: (id) =>
      use(async ({ vault }) => {
        const result = await resumeItem(plaidItems(env.DB, vault), id, clock().toISOString());
        if (result === "unknown") return missing(id);
        if (result === "not_paused")
          return fail({
            code: "conflict",
            message: "This connection is not paused",
            fix: "Check status with list_connections",
          });
        waitUntil(runPlaidSync(env, deps));
        return ok(null);
      }),
    markRepaired: (id) =>
      use(async ({ vault }) => {
        if (!(await repairItem(plaidItems(env.DB, vault), id, clock().toISOString())))
          return missing(id);
        waitUntil(runPlaidSync(env, deps));
        return ok(null);
      }),
  };
};
