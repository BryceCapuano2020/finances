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
import {
  type PlaidConfig,
  type PlaidDeps,
  PlaidError,
  plaidConfig,
  UNREACHABLE,
} from "./client.ts";
import { accountsAdded, waitingAccounts } from "./held.ts";
import { heldActions, linkDeps } from "./held-actions.ts";
import { type PlaidItem, plaidItems } from "./items.ts";
import { alreadyMatched, linkRefusal, linkState, runningMatch } from "./link-confirm.ts";
import { confirmItem, isConfirmation, previewItem, runLink } from "./link-review.ts";
import { isLocked } from "./locks.ts";
import {
  linkUndoRefusal,
  repairItem,
  resumeItem,
  runUndoRefusal,
  type UndoResult,
  undoRun,
} from "./ops.ts";
import { syncRuns } from "./runs.ts";
import { runPlaidSync } from "./source.ts";
import { syncNow, syncRunning } from "./sync-now.ts";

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

const refusedMatch = (message: string) =>
  fail({ code: "conflict", message, fix: "Read get_bank_matches and list_connections" });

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

const refusedUndo = (result: Exclude<UndoResult, { kind: "done" | "nothing_restored" }>) =>
  result.kind === "edited"
    ? fail({
        code: "conflict",
        message: result.message,
        fix: result.droppable
          ? `Undo those edits with undo_change. Only after the person is told that ${result.edits} would be lost and says yes, pass drop_edits ${result.edits}`
          : "Undo those edits with undo_change, then undo",
      })
    : REFUSALS[result.kind]();

export const plaidService = (
  env: Env,
  deps: PlaidDeps,
  ledger: AgentLedger,
  waitUntil: (p: Promise<unknown>) => void = () => undefined,
): PlaidPort => {
  const clock = () => (deps.now ?? (() => new Date()))();
  const use = async <T>(run: (config: PlaidConfig) => Promise<Outcome<T>>): Promise<Outcome<T>> => {
    const config = await plaidConfig(env, deps);
    if (!config) return notConfigured();
    try {
      return await run(config);
    } catch (e) {
      if (!(e instanceof PlaidError)) throw e;
      if (e.code === UNREACHABLE)
        return fail({ code: "conflict", message: e.message, fix: "Retry in a minute" });
      return fail({
        code: "conflict",
        message: `The bank answered with an error: ${e.code}`,
        fix: "Check list_connections. The owner may need to reconnect the bank",
      });
    }
  };
  const onItem = <T>(
    id: string,
    run: (config: PlaidConfig, item: PlaidItem) => Promise<Outcome<T>>,
  ) =>
    use<T>(async (config) => {
      const item = await plaidItems(env.DB, config.vault).get(id);
      return item ? run(config, item) : missing(id);
    });
  return {
    connections: () =>
      use(async ({ vault }) => {
        const items = plaidItems(env.DB, vault);
        const runs = syncRuns(env.DB);
        const listed = await items.list();
        return ok(
          await Promise.all(
            listed.map(async (i) => {
              const link = await linkState(env.DB, i.itemId);
              return {
                id: i.itemId,
                institution: i.institutionName,
                status: i.status,
                history_ready: i.historyReady,
                last_checked: i.lastSyncedAt,
                error: i.error ?? link?.error ?? null,
                ...(link?.status === "linking"
                  ? { moving_history: { done: link.done, total: link.total } }
                  : {}),
                newest_run_id: (await runs.newest(i.itemId))?.id ?? null,
                consent_expires_at: i.consentExpiresAt,
                new_accounts: i.newAccounts,
                waiting: i.waiting === true,
                matching: i.matching === true,
              };
            }),
          ),
        );
      }),
    syncing: () => syncRunning(env.DB, (deps.now ?? (() => new Date()))()),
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
    run: (runId, dropEdits) =>
      use<RunView>(async ({ vault }) => {
        const runs = syncRuns(env.DB);
        const items = plaidItems(env.DB, vault);
        const itemOf = async (itemId: string) =>
          (await items.list()).find((i) => i.itemId === itemId);
        if (runId.startsWith("link:")) {
          const item = await itemOf(runId.split(":")[1] ?? "");
          if (!item) return REFUSALS.unknown_item();
          const refused = await linkUndoRefusal(env.DB, runId, clock(), dropEdits);
          if (refused) return refusedUndo(refused);
          return ok({
            run_id: runId,
            connection_id: item.itemId,
            institution: item.institutionName,
            counts: {},
            link: true,
          });
        }
        const run = await runs.get(runId);
        if (!run) return REFUSALS.unknown_run();
        if (run.undoneAt) return REFUSALS.undone();
        if ((await runs.newest(run.itemId))?.id !== run.id) return REFUSALS.not_newest();
        if (await isLocked(env.DB, clock())) return REFUSALS.sync_running();
        const refused = await runUndoRefusal(env.DB, ledger, run.id, dropEdits);
        if (refused) return refusedUndo(refused);
        return ok({
          run_id: run.id,
          connection_id: run.itemId,
          institution: (await itemOf(run.itemId))?.institutionName ?? "",
          counts: run.counts,
          link: false,
        });
      }),
    undoRun: (runId, dropEdits) =>
      use(async ({ vault }) => {
        const result = await undoRun(
          env.DB,
          plaidItems(env.DB, vault),
          ledger,
          runId,
          clock(),
          dropEdits,
        );
        if (result.kind === "nothing_restored")
          return fail({
            code: "stale",
            message: `Nothing was restored: every row was edited since (${result.skipped.length} skipped)`,
            fix: "The run and cursor were left as they were",
          });
        return result.kind === "done"
          ? ok({
              skipped: result.skipped.length,
              change_id: result.batchId,
              ...(result.dropped && { dropped: result.dropped }),
              ...(result.waiting && { waiting: result.waiting }),
            })
          : refusedUndo(result);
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
    bankMatches: (id) =>
      onItem(id, async (config, item) => {
        const read = await previewItem(env, deps, config, item);
        return read.ok ? ok(read.preview) : refusedMatch(read.error);
      }),
    checkMatches: (id, body) =>
      onItem(id, async (config, item) => {
        if (!isConfirmation(body))
          return fail({
            code: "invalid_input",
            message: "matches is required",
            fix: "Fix the argument named in the message and retry",
          });
        const error = await linkRefusal(linkDeps(env, deps, config), item, body);
        return error ? refusedMatch(error) : ok(null);
      }),
    matchedAlready: (id, body) =>
      onItem(id, async (_, item) => {
        if (!isConfirmation(body)) return ok(false);
        const { refusal, done } = await alreadyMatched(env.DB, item.itemId, body);
        return refusal ? refusedMatch(refusal) : ok(done);
      }),
    confirmMatches: (id, body) =>
      onItem(id, async (config, item) => {
        const started = await confirmItem(env, deps, config, item, body);
        if (!started.ok) return refusedMatch(started.error);
        waitUntil(runLink(env, deps, config, id));
        return ok(null);
      }),
    runningMatch: (id) => onItem(id, async () => ok(await runningMatch(env.DB, id))),
    discardableMatches: (id) =>
      onItem(id, async () => {
        const found = await heldActions(env, deps).discardable(id);
        return found.ok ? ok(found.waiting) : refusedMatch(found.error);
      }),
    discardMatches: (id) =>
      onItem(id, async () => {
        const done = await heldActions(env, deps).discard(id);
        return done.ok ? ok(null) : refusedMatch(done.error);
      }),
    markRepaired: (id, addedAccounts) =>
      use(async ({ api, vault }) => {
        const items = plaidItems(env.DB, vault);
        if (!(await repairItem(items, id, clock().toISOString()))) return missing(id);
        const added = addedAccounts ? await accountsAdded(api, env.DB, items, id, clock()) : [];
        const waiting = [...(await waitingAccounts(env.DB, id))];
        waitUntil(runPlaidSync(env, deps));
        return ok({ added, waiting });
      }),
  };
};
