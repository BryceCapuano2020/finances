import { type ChangeRow, arg as s, snakeKeys } from "@finances/core";
import { plainObject } from "../../../parse.ts";
import {
  type ConnectionView,
  defineTool,
  defineWriteTool,
  fail,
  type MatchPicks,
  type Outcome,
  ok,
  type PlaidPort,
  type ToolContext,
  type ToolDef,
} from "../../contract.ts";
import { counted } from "../../rows.ts";
import { THIRD_PARTY_TEXT } from "../read/tool.ts";
import { importedAccounts, replacing } from "./replaced.ts";

const CONNECTION = {
  kind: "text",
  maxLength: 200,
  description: "Connection id from list_connections",
} as const;

const OPTIONAL_CONNECTION = {
  ...CONNECTION,
  optional: true,
  description: "Connection id from list_connections. Omit for all live connections",
} as const;

const hints = (readOnly: boolean, idempotent: boolean) => ({
  readOnlyHint: readOnly,
  destructiveHint: false,
  idempotentHint: idempotent,
  openWorldHint: false as const,
});

const port = (ctx: ToolContext): Outcome<PlaidPort> => {
  if (ctx.connection.accountIds !== "all")
    return fail({
      code: "account_not_allowed",
      message: "Bank connections span accounts, so this needs a connection with all accounts",
      fix: "Reconnect with access to all accounts",
    });
  return ctx.plaid
    ? ok(ctx.plaid)
    : fail({
        code: "plaid_not_configured",
        message: "Bank sync is not set up on this server",
        fix: "Ask the owner to configure Plaid, then retry",
      });
};

const connectionRow = s.obj({
  id: s.str(),
  institution: s.str(),
  status: s.oneOf(["preview", "linking", "live", "paused"]),
  history_ready: s.bool(),
  last_checked: s.nullable(s.str()),
  error: s.nullable(s.str()),
  newest_run_id: s.nullable(s.str()),
  consent_expires_at: s.nullable(s.str()),
  new_accounts: s.bool(),
  waiting: s.bool(),
  matching: s.bool(),
  moving_history: s.opt(s.obj({ done: s.int(0), total: s.int(0) })),
});

const listConnections = defineTool<
  Record<string, never>,
  { rows: ConnectionView[]; syncing?: boolean }
>({
  name: "list_connections",
  title: "List connections",
  description:
    "Bank connections: status, history ready, last check, error, accounts waiting for a match, a running match and newest run_id for undo_sync_run. syncing true while a sync runs. No tokens.",
  input: {},
  output: s.obj({ rows: s.arr(connectionRow), syncing: s.opt(s.bool()) }).fields,
  annotations: hints(true, true),
  async run(_input, ctx) {
    const plaid = port(ctx);
    if (!plaid.ok) return plaid;
    const listed = await plaid.value.connections();
    if (!listed.ok) return listed;
    const syncing = await plaid.value.syncing();
    return ok({ rows: listed.value, ...(syncing && { syncing }) });
  },
});

const connectionRows = (
  rows: { id: string; institution: string }[],
  field: string,
  before: (id: string) => ChangeRow["before"],
  after: ChangeRow["after"],
): ChangeRow[] =>
  rows.map((r) => ({
    entity: "connection",
    entityId: r.id,
    field,
    before: before(r.id),
    after,
    label: r.institution,
  }));

const find = async (plaid: PlaidPort, id: string) => {
  const listed = await plaid.connections();
  if (!listed.ok) return listed;
  const found = listed.value.find((c) => c.id === id);
  return found
    ? ok(found)
    : fail({
        code: "not_found" as const,
        message: `No connection ${id}`,
        fix: "Pick an id from list_connections",
      });
};

interface ConnectionArgs {
  connection?: string;
}

const syncNowTool = defineWriteTool<ConnectionArgs, string | null>({
  name: "sync_now",
  title: "Sync now",
  description:
    "Syncs one bank or all live banks now. A call during a sync joins it and returns status running. Returns run ids and counts. Uses no daily rows.",
  input: { connection: OPTIONAL_CONNECTION },
  annotations: hints(false, true),
  limits: "exempt",
  async plan(args, ctx) {
    const plaid = port(ctx);
    if (!plaid.ok) return plaid;
    const listed = await plaid.value.connections();
    if (!listed.ok) return listed;
    const live = listed.value.filter((c) => c.status === "live");
    if (args.connection) {
      const one = await find(plaid.value, args.connection);
      if (!one.ok) return one;
      if (one.value.status !== "live")
        return fail({
          code: "conflict",
          message: `This connection is ${one.value.status}, not live`,
          fix: "Use resume_connection if it is paused",
        });
    }
    const targets = args.connection ? live.filter((c) => c.id === args.connection) : live;
    return ok({
      ops: args.connection ?? null,
      preview: connectionRows(targets, "sync", () => null, "synced"),
      rows: targets.length,
      summary: `Synced ${counted(targets.length, "connection")}`,
    });
  },
  async apply(connection, ctx) {
    const plaid = port(ctx);
    if (!plaid.ok) return plaid;
    const done = await plaid.value.sync(connection);
    if (!done.ok) return done;
    if (done.value.status === "running")
      return ok({
        changeId: null,
        transient: true,
        preview: [],
        summary: "A sync is already running. This one joined it. Check list_connections later",
      });
    const { runs, ok: clean, error } = done.value;
    const changed = runs.reduce((n, r) => n + (r.counts.transactions ?? 0), 0);
    return ok({
      changeId: null,
      summary: clean
        ? `Synced ${counted(runs.length, "run")}, ${counted(changed, "transaction")} changed`
        : `Sync finished with errors: ${error ?? "unknown"}`,
      preview: runs.map((r) => ({
        entity: "connection",
        entityId: r.connection_id,
        field: "sync_run",
        before: null,
        after: { run_id: r.run_id, ...r.counts },
      })),
    });
  },
});

const undoSyncRunTool = defineWriteTool<
  { run_id: string; drop_edits?: number },
  { runId: string; drop?: number | undefined }
>({
  name: "undo_sync_run",
  title: "Undo sync run",
  description:
    "Undoes a bank's newest sync run, rewinds its cursor and pauses it. Accepts a link or account match session from list_changes, like link:<connection id>. Dry run shows counts. Rows edited since are skipped. drop_edits throws edits away: pass it only after the person was told the number and said yes.",
  input: {
    run_id: {
      kind: "text",
      maxLength: 220,
      description: "run_id from sync_now or list_connections",
    },
    drop_edits: {
      kind: "integer",
      min: 1,
      optional: true,
      description: "The count from the refusal, after the person said yes",
    },
  },
  annotations: hints(false, false),
  limits: "exempt",
  async plan(args, ctx) {
    const plaid = port(ctx);
    if (!plaid.ok) return plaid;
    const run = await plaid.value.run(args.run_id, args.drop_edits);
    if (!run.ok) return run;
    const { counts, institution, connection_id: id } = run.value;
    return ok({
      ops: { runId: args.run_id, drop: args.drop_edits },
      preview: connectionRows(
        [{ id, institution }],
        run.value.link ? "link" : "sync_run",
        () => counts,
        null,
      ),
      rows: 1,
      summary: run.value.link
        ? `Undid the link of ${institution}`
        : `Undid sync of ${institution}: ${counted(counts.transactions ?? 0, "transaction")}, ${counts.removed ?? 0} removed. Connection paused`,
    });
  },
  async apply({ runId, drop }, ctx) {
    const plaid = port(ctx);
    if (!plaid.ok) return plaid;
    const done = await plaid.value.undoRun(runId, drop);
    if (!done.ok) return done;
    const { change_id: changeId, dropped, waiting, skipped } = done.value;
    const notes = [
      ...(dropped ? [`dropped ${counted(dropped, "edit")}`] : []),
      ...(waiting ? [`${counted(waiting, "edited row")} waiting for the next sync`] : []),
      ...(skipped ? [`skipped ${counted(skipped, "row")} edited since`] : []),
    ];
    return ok({ changeId, ...(notes.length && { summary: `Undone, ${notes.join(", ")}` }) });
  },
});

const resumeConnectionTool = defineWriteTool<{ connection: string }, string>({
  name: "resume_connection",
  title: "Resume connection",
  description: "Resumes a paused bank connection and syncs it. Use after undo_sync_run.",
  input: { connection: { ...CONNECTION } },
  annotations: hints(false, true),
  limits: "exempt",
  async plan(args, ctx) {
    const plaid = port(ctx);
    if (!plaid.ok) return plaid;
    const found = await find(plaid.value, args.connection);
    if (!found.ok) return found;
    if (found.value.status !== "paused")
      return fail({
        code: "conflict",
        message: `This connection is ${found.value.status}, not paused`,
        fix: "Check status with list_connections",
      });
    return ok({
      ops: args.connection,
      preview: connectionRows([found.value], "status", () => "paused", "live"),
      rows: 1,
      summary: `Resumed ${found.value.institution}`,
    });
  },
  async apply(connection, ctx) {
    const plaid = port(ctx);
    if (!plaid.ok) return plaid;
    const done = await plaid.value.resume(connection);
    return done.ok ? ok({ changeId: null }) : done;
  },
});

const accountRow = (
  field: "added" | "waiting_for_match",
  account: { id: string; name: string },
): ChangeRow => ({
  entity: "account",
  entityId: account.id,
  field,
  before: null,
  after: account.name,
  label: account.name,
});

const markRepairedTool = defineWriteTool<
  { connection: string; added_accounts?: boolean },
  { connection: string; addedAccounts: boolean; preview: ChangeRow[]; summary: string }
>({
  name: "mark_repaired",
  title: "Mark repaired",
  description:
    "Tells Ingot a bank's reconnect is done: clears its error and syncs. The reconnect itself needs the owner in the browser. Answers with accounts waiting for a match.",
  input: {
    connection: { ...CONNECTION },
    added_accounts: {
      kind: "boolean",
      optional: true,
      description: "The owner added accounts at the bank. The answer lists them",
    },
  },
  annotations: hints(false, true),
  limits: "exempt",
  async plan(args, ctx) {
    const plaid = port(ctx);
    if (!plaid.ok) return plaid;
    const found = await find(plaid.value, args.connection);
    if (!found.ok) return found;
    const preview = connectionRows([found.value], "error", () => found.value.error, null);
    const summary = `Marked ${found.value.institution} repaired`;
    return ok({
      ops: {
        connection: args.connection,
        addedAccounts: args.added_accounts === true,
        preview,
        summary,
      },
      preview,
      rows: 1,
      summary,
    });
  },
  async apply(ops, ctx) {
    const plaid = port(ctx);
    if (!plaid.ok) return plaid;
    const done = await plaid.value.markRepaired(ops.connection, ops.addedAccounts);
    if (!done.ok) return done;
    const { added, waiting } = done.value;
    const read = waiting.length
      ? await plaid.value.bankMatches(ops.connection).catch(() => null)
      : null;
    const names = new Map([
      ...(await accountNamesById(ctx)),
      ...(added ?? []).map((a) => [a.id, a.name] as const),
      ...(read?.ok ? read.value.accounts.map((a) => [a.plaidAccount, a.name] as const) : []),
    ]);
    const found =
      added === null
        ? "the bank's account list could not be read"
        : `${counted(added.length, "account")} new at the bank`;
    const report = ops.addedAccounts ? [found] : [];
    if (added !== null && waiting.some((id) => !names.has(id)))
      report.push("the bank's account list could not be read, so some show as ids");
    if (waiting.length) report.push(`${waiting.length} waiting for a match, see get_bank_matches`);
    return ok({
      changeId: null,
      preview: [
        ...ops.preview,
        ...(added ?? []).map((a) => accountRow("added", a)),
        ...waiting.map((id) => accountRow("waiting_for_match", { id, name: names.get(id) ?? id })),
      ],
      summary: [ops.summary, ...report].join(", "),
    });
  },
});

const snakeDeep = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(snakeDeep);
  if (typeof value !== "object" || value === null) return value;
  const inner = Object.entries(value).map(([k, v]) => [k, snakeDeep(v)]);
  return snakeKeys(Object.fromEntries(inner));
};

const getBankMatches = defineTool<{ connection: string }, Record<string, unknown>>({
  name: "get_bank_matches",
  title: "Bank account matches",
  description: `The review of a bank's accounts against imported history, for a first link or for held accounts. imported_accounts are investment accounts that new ones can replace: left_cents is what is not yet replaced. ${THIRD_PARTY_TEXT}`,
  input: { connection: { ...CONNECTION } },
  output: s.obj({
    net_worth_cents: s.int(),
    imported_accounts: s.arr(s.json()),
    connection: s.str(),
    status: s.str(),
    history_ready: s.bool(),
    accounts: s.arr(s.json()),
  }).fields,
  annotations: hints(true, true),
  async run(args, ctx) {
    const plaid = port(ctx);
    if (!plaid.ok) return plaid;
    const read = await plaid.value.bankMatches(args.connection);
    if (!read.ok) return read;
    const { itemId, status, historyReady, accounts } = read.value;
    return ok({
      net_worth_cents: read.value.netWorthCents,
      imported_accounts: snakeDeep(importedAccounts(read.value)) as never,
      connection: itemId,
      status,
      history_ready: historyReady,
      accounts: snakeDeep(accounts) as never,
    });
  },
});

interface DecideArgs {
  connection: string;
  action: "confirm" | "discard";
  matches?: unknown;
  likely_accepted?: string[];
  parts?: unknown;
  finished?: string[];
  seen?: unknown;
}

interface Decision {
  connection: string;
  picks: MatchPicks | null;
}

const accountNamesById = async (ctx: ToolContext) =>
  new Map((await ctx.ledger.accounts()).map((a) => [a.id, a.name]));

const UNDOING = "failed match undone";

interface Decided {
  id: string;
  name: string;
  after: string;
}

const resumable = async (
  { picks: stored, paired }: { picks: Record<string, string | null>; paired: string[] },
  picks: MatchPicks,
  ctx: ToolContext,
): Promise<Outcome<Decided[]>> => {
  const asked = picks.matches ?? {};
  const same =
    Object.keys(asked).every((key) => Object.hasOwn(stored, key)) &&
    Object.entries(stored).every(([key, pick]) => (asked[key] ?? null) === pick) &&
    (picks.likelyAccepted ?? []).every((row) => paired.includes(row));
  if (!same)
    return fail({
      code: "conflict",
      message: `A match is already running with other picks: ${JSON.stringify(stored)}`,
      fix: "Confirm again with those picks to finish it",
    });
  const names = await accountNamesById(ctx);
  return ok(
    Object.entries(stored).map(([account, pick]) => ({
      id: account,
      name: names.get(account) ?? account,
      after: pick ?? "new account",
    })),
  );
};

interface Confirmable {
  accounts: Decided[];
  replaced?: ReturnType<typeof replacing>;
}

const confirmable = async (
  plaid: PlaidPort,
  id: string,
  picks: MatchPicks,
  ctx: ToolContext,
): Promise<Outcome<Confirmable>> => {
  const running = await plaid.runningMatch(id);
  if (!running.ok) return running;
  const { undoing, picks: stored } = running.value;
  if (undoing) return ok({ accounts: [{ id, name: id, after: UNDOING }] });
  if (Object.keys(stored).length) {
    const resumed = await resumable(running.value, picks, ctx);
    return resumed.ok ? ok({ accounts: resumed.value }) : resumed;
  }
  const read = await plaid.bankMatches(id);
  if (!read.ok) return read;
  const known = new Set(read.value.accounts.map((a) => a.plaidAccount));
  const unknown = Object.keys(picks.matches ?? {}).filter((key) => !known.has(key));
  if (unknown.length)
    return fail({
      code: "invalid_input",
      message: `Not a waiting bank account: ${unknown.join(", ")}`,
      fix: "Key matches by plaid_account from get_bank_matches",
    });
  const checked = await plaid.checkMatches(id, picks);
  if (!checked.ok) return checked;
  const someOnly = ["live", "paused"].includes(read.value.status);
  const answered = read.value.accounts.filter(
    (a) => !someOnly || Object.hasOwn(picks.matches, a.plaidAccount),
  );
  const accounts = answered.map((a) => ({
    id: a.plaidAccount,
    name: a.name,
    after:
      a.cents === null && read.value.wholes.length
        ? "waiting for the bank"
        : (picks.matches[a.plaidAccount] ?? "new account"),
  }));
  return ok({ accounts, replaced: replacing({ ...read.value, accounts: answered }, picks) });
};

const discardable = async (
  plaid: PlaidPort,
  id: string,
  ctx: ToolContext,
): Promise<Outcome<Confirmable>> => {
  const waiting = await plaid.discardableMatches(id);
  if (!waiting.ok) return waiting;
  const read = await plaid.bankMatches(id).catch(() => null);
  const names = new Map([
    ...(await accountNamesById(ctx)),
    ...(read?.ok ? read.value.accounts.map((a) => [a.plaidAccount, a.name] as const) : []),
  ]);
  return ok({
    accounts: waiting.value.map((account) => ({
      id: account,
      name: names.get(account) ?? account,
      after: "discarded",
    })),
  });
};

const decideBankMatches = defineWriteTool<DecideArgs, Decision | null>({
  name: "decide_bank_matches",
  title: "Decide bank matches",
  description:
    "Confirms how a bank's accounts match imported history, or discards the held accounts' review. Read get_bank_matches first. A first link is discarded only by the owner.",
  input: {
    connection: { ...CONNECTION },
    action: { kind: "enum", values: ["confirm", "discard"] },
    matches: {
      kind: "any",
      optional: true,
      description: "{ plaid_account: imported account id, or null for a new one }",
    },
    likely_accepted: {
      kind: "list",
      optional: true,
      maxItems: 5000,
      of: { kind: "text", maxLength: 200 },
      description: "plaid_id of each adopted.likely pair to accept",
    },
    parts: {
      kind: "any",
      optional: true,
      description:
        "{ plaid_account: imported_accounts id } for each account that is part of it. Its match is null. Leave out when none is",
    },
    finished: {
      kind: "list",
      optional: true,
      maxItems: 20,
      of: { kind: "text", maxLength: 200 },
      description:
        "imported_accounts ids where that was all: what is left is removed. Leave out while more is to come",
    },
    seen: {
      kind: "any",
      optional: true,
      description:
        "{ now, after, left }: those cents from the dry run. Refused when balances have changed since",
    },
  },
  annotations: hints(false, false),
  limits: "exempt",
  async plan(args, ctx) {
    const plaid = port(ctx);
    if (!plaid.ok) return plaid;
    const found = await find(plaid.value, args.connection);
    if (!found.ok) return found;
    const confirm = args.action === "confirm";
    if (!confirm && !["live", "paused"].includes(found.value.status))
      return fail({
        code: "conflict",
        message: "Discarding a first link removes the bank, which stays with the owner",
        fix: "Ask the owner to discard it in the app",
      });
    if (confirm && !plainObject(args.matches))
      return fail({
        code: "invalid_input",
        message: "matches is required",
        fix: "Fix the argument named in the message and retry",
      });
    const picks = {
      matches: args.matches,
      ...(args.likely_accepted ? { likelyAccepted: args.likely_accepted } : {}),
      ...(args.parts ? { parts: args.parts } : {}),
      ...(args.finished ? { finished: args.finished } : {}),
      ...(args.seen ? { seen: args.seen } : {}),
    } as MatchPicks;
    if (confirm) {
      const done = await plaid.value.matchedAlready(args.connection, picks);
      if (!done.ok) return done;
      if (done.value)
        return ok({
          ops: null,
          preview: [],
          rows: 0,
          summary: `Already matched ${counted(Object.keys(picks.matches).length, "account")}. Nothing changed`,
        });
    }
    const listed = confirm
      ? await confirmable(plaid.value, args.connection, picks, ctx)
      : await discardable(plaid.value, args.connection, ctx);
    if (!listed.ok) return listed;
    const { accounts, replaced } = listed.value;
    return ok({
      ops: {
        connection: args.connection,
        picks: confirm ? (accounts[0]?.after === UNDOING ? { matches: {} } : picks) : null,
      },
      preview: [
        ...accounts.map(
          (a): ChangeRow => ({
            entity: "account",
            entityId: a.id,
            field: "match",
            before: null,
            after: a.after,
            label: a.name,
          }),
        ),
        ...(replaced?.rows ?? []),
      ],
      rows: accounts.length,
      summary:
        accounts[0]?.after === UNDOING
          ? "Started undoing a failed match"
          : `${confirm ? "Started matching" : "Discarded"} ${counted(accounts.length, "account")}${replaced?.note ?? ""}`,
    });
  },
  async apply(decision, ctx) {
    if (!decision) return ok({ changeId: null });
    const { connection, picks } = decision;
    const plaid = port(ctx);
    if (!plaid.ok) return plaid;
    const done = picks
      ? await plaid.value.confirmMatches(connection, picks)
      : await plaid.value.discardMatches(connection);
    return done.ok ? ok({ changeId: null }) : done;
  },
});

export const PLAID_TOOLS = [
  listConnections,
  syncNowTool,
  undoSyncRunTool,
  resumeConnectionTool,
  markRepairedTool,
  getBankMatches,
  decideBankMatches,
] as ToolDef[];
