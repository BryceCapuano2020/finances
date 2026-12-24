import { shortMessage, validateArgs } from "@finances/core";
import {
  type Applied,
  fail,
  isWrite,
  type Outcome,
  ok,
  type ToolContext,
  type ToolDef,
  type WritePlan,
  type WriteResult,
  type WriteToolDef,
} from "./contract.ts";
import { argsHash, LIMITS, type LimitStore, type Stored } from "./limits.ts";
import { shownRows } from "./rows.ts";
import { namesAgentRun, validRunId } from "./runs.ts";
import { writeInput } from "./shapes.ts";

const SHOWN_ROWS = 50;

export type CallContext = (
  summary: string,
  idempotency?: { key: string; hash: string },
  usage?: { bucket: string; rows: number },
  runSessionId?: string,
) => ToolContext;

interface WriteControls {
  dry_run?: boolean;
  idempotency_key?: string;
  preview_handle?: string;
  run_id?: string;
}

const refuseScope = (tool: ToolDef) =>
  fail({
    code: "insufficient_scope",
    message: `${tool.name} needs the ${tool.scope} scope`,
    fix: `Reconnect and grant ${tool.scope}`,
  });

const resultOf = (
  plan: WritePlan<unknown>,
  changeId: string | null,
  dryRun: boolean,
  dailyRowsLeft: number,
  applied: Applied = { changeId },
): WriteResult => {
  const shown = shownRows(applied.preview ?? plan.preview);
  return {
    change_id: changeId,
    dry_run: dryRun,
    rows_changed: plan.rows,
    rows: shown.slice(0, SHOWN_ROWS),
    more_rows: Math.max(0, shown.length - SHOWN_ROWS),
    ...(plan.report ? { report: plan.report } : {}),
    summary: applied.summary ?? plan.summary,
    daily_rows_left: dailyRowsLeft,
  };
};

const checkHandle = async (
  limits: LimitStore,
  tool: string,
  hash: string,
  handle: string | undefined,
): Promise<Outcome<null>> => {
  if (!handle)
    return fail({
      code: "dry_run_required",
      message: `This call changes more than ${LIMITS.previewAboveRows} rows`,
      fix: "Run it with dry_run: true, then repeat it with the returned preview_handle",
      example: { dry_run: true },
    });
  const check = await limits.checkPreview(handle, tool, hash);
  if (check === "ok") return ok(null);
  return fail({
    code: check,
    message:
      check === "preview_expired"
        ? "The preview handle expired"
        : "The preview handle does not match this call",
    fix: "Run the same call with dry_run: true for a new preview_handle",
  });
};

const placeholderId = (result: unknown): string | null => {
  const keys = result && typeof result === "object" ? Object.keys(result) : [];
  return keys.length === 1 && keys[0] === "change_id"
    ? String((result as { change_id: unknown }).change_id)
    : null;
};

// The call that commits stores a placeholder with its change, then saves its result. Wait for
// that while it may still arrive, never for this call's own.
const saved = async (
  key: string,
  first: Stored,
  limits: LimitStore,
  own: string | null,
): Promise<unknown> => {
  let row = first;
  const due = () => {
    const id = placeholderId(row.result);
    const age = Date.now() - Date.parse(row.createdAt);
    return id !== null && id !== own && age < LIMITS.resultDueMs;
  };
  for (let n = 0; n < LIMITS.resultPolls && due(); n++) {
    await new Promise((done) => setTimeout(done, LIMITS.resultPollMs));
    row = (await limits.replay(key)) ?? row;
  }
  return row.result;
};

const settled = async (
  key: string,
  prior: Stored,
  hash: string,
  limits: LimitStore,
  ctx: ToolContext,
): Promise<Outcome<WriteResult>> => {
  if (prior.hash !== hash)
    return fail({
      code: "idempotency_conflict",
      message: "This idempotency_key was used with other arguments",
      fix: "Use a new idempotency_key for a different call",
    });
  const result = await saved(key, prior, limits, ctx.claimedChange());
  const id = placeholderId(result);
  if (id === null) return ok(result as WriteResult);
  const change = await limits.changeOf(id);
  const used = await limits.rowsUsedToday();
  return ok({
    change_id: change ? id : null,
    dry_run: false,
    rows_changed: change?.rows ?? 0,
    rows: [],
    more_rows: 0,
    summary: change?.summary ?? "",
    daily_rows_left: Math.max(0, ctx.connection.dailyRowCap - used),
  });
};

const runWrite = async (
  tool: WriteToolDef<unknown, unknown>,
  args: Record<string, unknown>,
  context: CallContext,
  limits: LimitStore,
): Promise<Outcome<WriteResult>> => {
  const ctx = context(tool.title);
  const {
    dry_run: dryRun = false,
    idempotency_key: key,
    preview_handle: handle,
    run_id: runId,
    ...rest
  } = args as WriteControls & Record<string, unknown>;
  const ownRun = "run_id" in tool.input;
  const input = ownRun && runId !== undefined ? { ...rest, run_id: runId } : rest;
  const run = !ownRun && runId !== undefined ? await ctx.ledger.runOf(runId) : null;
  if (!ownRun && runId !== undefined && !run)
    return fail({
      code: "not_found",
      message: `No run ${runId} on this connection`,
      fix: "Call start_run with this run_id first",
      example: { run_id: runId, name: "Close the month" },
    });
  // Undoing and redoing is how an undone run reopens, so undo_change may still name it.
  if (run?.undone && tool.name !== "undo_change")
    return fail({
      code: "conflict",
      message: `Run ${runId} was undone`,
      fix: "Use a new run_id",
    });
  const hash = await argsHash(
    tool.name,
    !ownRun && runId !== undefined ? { ...input, run_id: runId } : input,
  );
  if (key && !dryRun) {
    const prior = await limits.replay(key);
    if (prior) return settled(key, prior, hash, limits, ctx);
  }
  let call = ctx;
  let transient = false;
  // What another call stored under this key since the replay above. It answers this call too,
  // and a placeholder for this call's own change counts only when `own` asks for it.
  const stored = async ({ own = false } = {}) => {
    const prior = key && !dryRun ? await limits.replay(key) : null;
    if (!key || !prior) return null;
    const id = placeholderId(prior.result);
    if (!own && id !== null && id === call.claimedChange()) return null;
    return settled(key, prior, hash, limits, call);
  };
  const attempt = async (): Promise<Outcome<WriteResult>> => {
    const planned = await tool.plan(input, ctx, dryRun);
    if (!planned.ok) return planned;
    const plan = planned.value;
    const counted = tool.limits === "counted";
    const left = Math.max(0, ctx.connection.dailyRowCap - (await limits.rowsUsedToday()));
    const large = (counted && plan.rows > LIMITS.previewAboveRows) || tool.previewRequired === true;
    if (dryRun) {
      const result = resultOf(plan, null, true, left);
      if (!large) return ok(result);
      const { handle: preview_handle, expiresAt } = await limits.savePreview(
        tool.name,
        hash,
        plan.rows,
      );
      return ok({ ...result, preview_handle, expires_at: expiresAt });
    }
    if (large) {
      const checked = await checkHandle(limits, tool.name, hash, handle);
      if (!checked.ok) return checked;
    }
    if (counted && plan.rows > left)
      return fail({
        code: "daily_limit",
        message: `This call changes ${plan.rows} rows and ${left} are left today`,
        fix: "Try again after the reset, or ask the owner to raise the daily cap in Settings",
        details: { daily_rows_left: left, resets_on: limits.resetsOn() },
      });
    const rows = counted ? plan.rows : 0;
    const keyed = key ? { key, hash } : undefined;
    const usage = rows ? { bucket: limits.usageBucket(), rows } : undefined;
    call = context(plan.summary, keyed, usage, run?.sessionId);
    const applied = await tool.apply(plan.ops, call);
    if (!applied.ok) return applied;
    transient = applied.value.transient === true;
    // A claim counts its own rows. Without one, a stored result means another call did.
    if (rows && call.claimedChange() === null && !(await stored())) await limits.addRows(rows);
    return ok(resultOf(plan, applied.value.changeId, false, left - rows, applied.value));
  };
  const outcome = await attempt().catch(async (e) => {
    // Any stored row answers, this call's own too: its write may have committed before the error.
    const prior = await stored({ own: true });
    if (prior) return prior;
    throw e;
  });
  if (outcome.ok && key && !dryRun && !transient)
    await limits.remember(key, hash, outcome.value, call.claimedChange());
  return (await stored()) ?? outcome;
};

const invalidInput = (tool: ToolDef, message: string) =>
  fail({
    code: "invalid_input",
    message,
    fix: "Fix the argument named in the message and retry",
    ...(tool.example ? { example: tool.example } : {}),
  });

const dispatch = async (
  tool: ToolDef,
  raw: Record<string, unknown>,
  context: CallContext,
  limits: LimitStore,
): Promise<Outcome<unknown>> => {
  const ctx = context(tool.title);
  if (!ctx.connection.scopes.includes(tool.scope)) return refuseScope(tool);
  const args = tool.normalize ? tool.normalize(raw ?? {}) : raw;
  const removed = tool.removed?.(args ?? {});
  if (removed) return invalidInput(tool, removed);
  const checked = validateArgs(isWrite(tool) ? writeInput(tool.input) : tool.input, args ?? {});
  if (!checked.ok) return invalidInput(tool, checked.error);
  const badRunId = isWrite(tool) && namesAgentRun(tool) && !validRunId(args?.run_id);
  if (badRunId)
    return invalidInput(
      tool,
      "run_id must be 1 to 100 letters, digits, dots, colons, dashes or underscores, starting with a letter or digit",
    );
  const call = await limits.countCall();
  if (!call.ok)
    return fail({
      code: "call_limit",
      message: `More than ${LIMITS.callsPerMinute} calls this minute`,
      fix: `Wait ${call.retryAfterSeconds} seconds, then retry`,
      details: { retry_after_seconds: call.retryAfterSeconds },
    });
  return isWrite(tool) ? runWrite(tool, args, context, limits) : tool.run(args, ctx);
};

export const runTool = async (...args: Parameters<typeof dispatch>): Promise<Outcome<unknown>> => {
  const outcome = await dispatch(...args);
  return outcome.ok
    ? outcome
    : fail({ ...outcome.error, message: shortMessage(outcome.error.message) });
};
