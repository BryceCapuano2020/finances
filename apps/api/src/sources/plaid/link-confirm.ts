import {
  type Account,
  type AdoptHistory,
  adoptHistory,
  type BankRow,
  leavesMoneyOut,
  linkAccount,
  linkWorth,
  moveAccountRefs,
  type RowMatches,
  type RowPair,
  replaceAccount,
  type SeenWorth,
  seenOf,
  syncAccounts,
  todayIso,
} from "@finances/core";
import { stillHolds } from "../../db/changes/spent.ts";
import type { OverridableLedger } from "../../db/ledger.ts";
import { chunked } from "../../db/write/chunks.ts";
import { restoreBalances } from "../../db/write/kept-balances.ts";
import type { CommandOutcome } from "../../db/write/run.ts";
import { emitFor } from "../../telemetry/context.ts";
import { awaitedElsewhere, awaitedHere } from "./awaited.ts";
import { relatedIds } from "./bank-rows.ts";
import type { PlaidApi } from "./client.ts";
import {
  allMatched,
  answerableAccounts,
  heldSessionPrefix,
  matchingSession,
  sessionAccounts,
  unbalancedParts,
} from "./held.ts";
import { finishHeld } from "./held-finish.ts";
import type { PlaidItem, PlaidItems } from "./items.ts";
import { type KeptBalance, keptBalances, replacedSince } from "./kept-balances.ts";
import { type PartChoices, replacements, withFirstBalances } from "./link-parts.ts";
import {
  type AccountPlan,
  fetchItem,
  openEarlierAccounts,
  openWholes,
  planAccount,
  replacingFigures,
} from "./link-preview.ts";
import { syncRuns } from "./runs.ts";
import { syncItemTransactions } from "./sync-item.ts";
import { itemRun, syncLedger, toBankAccounts } from "./writes.ts";

const CHUNK = 200;

export interface Confirmation extends PartChoices {
  matches: Record<string, string | null>;
  likelyAccepted?: string[];
  seen?: SeenWorth;
}

export interface ConfirmDeps {
  api: PlaidApi;
  db: D1Database;
  items: PlaidItems;
  now: Date;
  timeZone: string | undefined;
  ledger?: OverridableLedger;
}

type Command =
  | "sync_accounts"
  | "restore_balances"
  | "link_account"
  | "adopt_history"
  | "replace_account"
  | "move_account_refs"
  | "rollback"
  | "finish";

interface Step {
  command: Command;
  input: unknown;
}

interface Finish {
  accounts: string[];
  products: string[];
}

export interface LinkState {
  status: string;
  done: number;
  total: number;
  error: string | null;
}

interface Settled {
  pairs: RowPair[];
  unmatchedPlaid: string[];
  unmatchedMonarch: string[];
  olderMonarch: string[];
}

const settle = (matches: RowMatches, accepted: Set<string>): Settled => {
  const [taken, declined] = [
    matches.likely.filter((p) => accepted.has(p.plaid_id)),
    matches.likely.filter((p) => !accepted.has(p.plaid_id)),
  ];
  return {
    pairs: [...matches.sure, ...taken],
    unmatchedPlaid: [...matches.unmatched_plaid, ...declined.map((p) => p.plaid_id)],
    unmatchedMonarch: [...matches.unmatched_monarch, ...declined.map((p) => p.monarch_id)],
    olderMonarch: matches.older_monarch,
  };
};

const balanceDates = async (db: D1Database, accountId: string) =>
  (
    await db
      .prepare("SELECT date FROM account_balances WHERE account_id = ? ORDER BY date")
      .bind(accountId)
      .all<{ date: string }>()
  ).results.map((r) => r.date);

const adoptChunks = async (
  db: D1Database,
  plan: AccountPlan,
  settled: Settled,
  kept: KeptBalance[],
) => {
  const monarch = plan.monarch?.id ?? "";
  const closed_on = kept.find((k) => k.account === plan.account.id)?.day;
  const base = {
    ...(closed_on && { closed_on }),
    plaid_account: plan.account.id,
    monarch_account: monarch,
    balance_dates: (await balanceDates(db, monarch)).filter((d) => !closed_on || d <= closed_on),
  };
  const rowChunks: BankRow[][] = chunked(plan.rows, CHUNK);
  const monarchChunks = chunked([...settled.unmatchedMonarch, ...settled.olderMonarch], CHUNK);
  const older = new Set(settled.olderMonarch);
  const count = Math.max(1, rowChunks.length + monarchChunks.length);
  const unmatchedPlaid = new Set(settled.unmatchedPlaid);
  const inputs: AdoptHistory[] = [];
  for (let i = 0; i < count; i++) {
    const rows = rowChunks[i] ?? [];
    const monarchIds = i >= rowChunks.length ? (monarchChunks[i - rowChunks.length] ?? []) : [];
    const ids = new Set(rows.map((r) => r.id));
    const pairs = settled.pairs.filter((p) => ids.has(p.plaid_id));
    const { pairIds, linkIds } = await relatedIds(
      db,
      pairs.map((p) => p.monarch_id),
    );
    inputs.push({
      ...base,
      ...(i > 0 && { balance_dates: [] }),
      plaid_rows: rows,
      pairs,
      unmatched_plaid: rows.filter((r) => unmatchedPlaid.has(r.id)).map((r) => r.id),
      unmatched_monarch: monarchIds.filter((id) => !older.has(id)),
      moved_monarch: monarchIds.filter((id) => older.has(id)),
      pair_ids: pairIds,
      link_ids: linkIds,
    });
  }
  return inputs;
};

const naming = async (db: D1Database, table: string, column: string, ids: string[]) =>
  (
    await db
      .prepare(
        `SELECT id FROM ${table} WHERE EXISTS (
           SELECT 1 FROM (
             SELECT value FROM json_each(${column}, '$.accountIds')
             UNION ALL SELECT value FROM json_each(${column}, '$.exceptAccountIds'))
           WHERE value IN (SELECT value FROM json_each(?)))`,
      )
      .bind(JSON.stringify(ids))
      .all<{ id: string }>()
  ).results.map((r) => r.id);

const scheduledIn = async (db: D1Database, ids: string[]) =>
  (
    await db
      .prepare(
        "SELECT id FROM schedule_entries WHERE account_id IN (SELECT value FROM json_each(?))",
      )
      .bind(JSON.stringify(ids))
      .all<{ id: string }>()
  ).results.map((r) => r.id);

const refsStep = async (
  db: D1Database,
  moves: { from: string; to: string }[],
): Promise<Step | null> => {
  const old = moves.map((m) => m.from);
  const rule_ids = await naming(db, "rules", "criteria_json", old);
  const filter_ids = await naming(db, "saved_filters", "query_json", old);
  const schedule_ids = await scheduledIn(db, old);
  return rule_ids.length || filter_ids.length || schedule_ids.length
    ? { command: "move_account_refs", input: { moves, rule_ids, filter_ids, schedule_ids } }
    : null;
};

const chosen = (pick: string | null | undefined, open: Map<string, unknown>) =>
  pick == null ? null : open.has(pick) ? pick : false;

const COMMANDS = {
  sync_accounts: syncAccounts,
  link_account: linkAccount,
  adopt_history: adoptHistory,
  move_account_refs: moveAccountRefs,
  replace_account: replaceAccount,
} as const;

export const linkSession = (itemId: string) => `link:${itemId}`;

const CHANGED = "Balances changed. Check the new figures, then Confirm";

const stillShows = async (
  db: D1Database,
  accounts: Account[],
  body: Confirmation,
  seen: SeenWorth,
) => {
  const read = {
    ...(await replacingFigures(db)),
    accounts: accounts.map((a) => ({
      plaidAccount: a.id,
      cents: a.balanceMissing ? null : a.balanceCents,
    })),
  };
  const shown = seenOf(linkWorth(read, body));
  return shown.now === seen.now && shown.after === seen.after && shown.left === seen.left;
};

const saidAllEarly = async (
  deps: ConfirmDeps,
  itemId: string,
  listed: Account[],
  accounts: Account[],
  body: Confirmation,
  day: string,
) => {
  const { wholes } = await replacingFigures(deps.db);
  const sent = accounts.map((a) => ({ id: a.id, cents: a.balanceCents }));
  if (!leavesMoneyOut(wholes, sent, body, day)) return null;
  const here = await awaitedHere(deps.db, listed);
  if (here.length)
    return `The bank has not sent ${here.join(", ")} yet. Choose More to come. If it never comes, close the old account by hand`;
  const elsewhere = await awaitedElsewhere(deps, itemId);
  return elsewhere.length
    ? `${elsewhere.join(", ")} at another bank is not counted yet. Choose More to come, or link it first`
    : null;
};

const planSteps = async (
  deps: ConfirmDeps,
  item: PlaidItem,
  body: Confirmation,
  only?: Set<string>,
): Promise<
  | { ok: false; error: string; stale?: boolean }
  | {
      ok: true;
      steps: Step[];
      absent: string[];
      unbalanced: string[];
      names: ReadonlyMap<string, string>;
    }
> => {
  if (!only && (await stillHolds(deps.db, linkSession(item.itemId))))
    return { ok: false, error: "Undo the earlier link in Activity, then Confirm" };
  const fetched = await fetchItem(deps.api, item, deps.now);
  const sent = fetched.accounts;
  if (only) fetched.accounts = fetched.accounts.filter((a) => only.has(a.id));
  const listed = new Set(fetched.accounts.map((a) => a.id));
  const absent = [...(only ?? [])].filter((id) => !listed.has(id));
  if (!fetched.historyReady) return { ok: false, error: "History is still loading" };
  const unbalanced = await unbalancedParts(deps.db, fetched.accounts);
  const names = new Map(fetched.accounts.map((a) => [a.id, a.name]));
  fetched.accounts = fetched.accounts.filter((a) => !unbalanced.includes(a.id));
  const day = todayIso(deps.now, deps.timeZone);
  const early = await saidAllEarly(deps, item.itemId, sent, fetched.accounts, body, day);
  if (early) return { ok: false, error: early };
  if (body.seen && !(await stillShows(deps.db, fetched.accounts, body, body.seen)))
    return { ok: false, error: CHANGED, stale: true };
  const open = new Map((await openEarlierAccounts(deps.db)).map((m) => [m.id, m]));
  const asked = only ? [...only] : fetched.accounts.map((a) => a.id);
  const picks = asked.map((id) => chosen(body.matches[id], open));
  if (picks.includes(false)) return { ok: false, error: "Unknown Monarch account" };
  const taken = [
    ...picks.filter((p): p is string => typeof p === "string"),
    ...(await waitingPicks(deps.db, asked)),
  ];
  if (new Set(taken).size !== taken.length)
    return { ok: false, error: "A Monarch account is matched twice" };
  const replaced = replacements(
    body,
    fetched.accounts,
    await openWholes(deps.db),
    new Map(fetched.accounts.map((a) => [a.id, chosen(body.matches[a.id], open) || null])),
    day,
  );
  if (!replaced) return { ok: false, error: "That account cannot be replaced" };
  const plans = await Promise.all(
    fetched.accounts.map((account) => {
      const pick = chosen(body.matches[account.id], open) || null;
      return planAccount(
        deps.db,
        account,
        { kind: "new", plaid: account.id },
        fetched.rows,
        pick ? (open.get(pick) ?? null) : null,
      );
    }),
  );
  const accepted = new Set(body.likelyAccepted ?? []);
  const ids = fetched.accounts.map((a) => a.id);
  const kept = await keptBalances(deps.db, ids, deps.timeZone);
  const steps: Step[] = [
    {
      command: "sync_accounts",
      input: { item_id: item.itemId, accounts: toBankAccounts(fetched.accounts, fetched.details) },
    },
  ];
  if (kept.length) steps.push({ command: "restore_balances", input: kept });
  for (const plan of plans) {
    steps.push({
      command: "link_account",
      input: {
        plaid_account: plan.account.id,
        item_id: item.itemId,
        monarch_account: plan.monarch?.id ?? null,
      },
    });
    if (!plan.monarch || !plan.matches) continue;
    for (const input of await adoptChunks(deps.db, plan, settle(plan.matches, accepted), kept))
      steps.push({ command: "adopt_history", input });
  }
  for (const input of await withFirstBalances(
    deps.db,
    replacedSince(replaced, kept),
    fetched.accounts,
    kept,
  ))
    steps.push({ command: "replace_account", input });
  const refs = await refsStep(
    deps.db,
    plans.flatMap((p) => (p.monarch ? [{ from: p.monarch.id, to: p.account.id }] : [])),
  );
  if (refs) steps.push(refs);
  const finish: Finish = {
    accounts: fetched.accounts.map((a) => a.id),
    products: fetched.products,
  };
  steps.push({ command: "finish", input: finish });
  return { ok: true, steps, absent, unbalanced, names };
};

const waitingPicks = async (db: D1Database, asked: string[]) =>
  (
    await db
      .prepare(
        `SELECT json_extract(answer_json, '$.match') AS pick FROM plaid_held_accounts
         WHERE answer_json IS NOT NULL AND account_id NOT IN (SELECT value FROM json_each(?))`,
      )
      .bind(JSON.stringify(asked))
      .all<{ pick: string | null }>()
  ).results.flatMap((r) => r.pick ?? []);

const inPreview = "EXISTS (SELECT 1 FROM plaid_items WHERE item_id = ? AND status = 'preview')";

const claim = async (
  db: D1Database,
  itemId: string,
  {
    steps,
    unbalanced,
    names,
  }: { steps: Step[]; unbalanced: string[]; names: ReadonlyMap<string, string> },
  now: string,
) => {
  const results = await db.batch([
    db
      .prepare(`DELETE FROM plaid_link_steps WHERE item_id = ? AND ${inPreview}`)
      .bind(itemId, itemId),
    ...unbalanced.map((id) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO plaid_held_accounts
             (account_id, item_id, held_at, no_balance, waiting_name)
           SELECT ?, ?, ?, 1, ? WHERE ${inPreview}`,
        )
        .bind(id, itemId, now, names.get(id) ?? null, itemId),
    ),
    ...steps.map((step, seq) =>
      db
        .prepare(
          `INSERT INTO plaid_link_steps (item_id, seq, command, input_json)
           SELECT ?, ?, ?, ? WHERE ${inPreview}`,
        )
        .bind(itemId, seq, step.command, JSON.stringify(step.input), itemId),
    ),
    db
      .prepare(
        "UPDATE plaid_items SET status = 'linking', link_error = NULL, updated_at = ? WHERE item_id = ? AND status = 'preview'",
      )
      .bind(now, itemId),
  ]);
  return results.at(-1)?.meta.changes === 1;
};

// A first press may claim the item and write its link batch while a second
// press is still planning from the preview it read earlier. The refusal is then
// stale: the item left preview, so the second press joins the first.
const movedOn = async (deps: ConfirmDeps, itemId: string) => {
  const now = await deps.items.get(itemId);
  return now !== null && now.status !== "preview";
};

const decidedPicks = async (db: D1Database, itemId: string) => {
  const { undoing, picks } = await runningMatch(db, itemId);
  const session = undoing ? await matchingSession(db, itemId) : null;
  if (undoing && !session) return { decided: {}, running: true, undoing };
  const { results } = await db
    .prepare(
      `SELECT plaid_account_id AS id, monarch_account_id AS pick FROM plaid_account_links
       WHERE item_id = ? AND plaid_account_id NOT IN
         (SELECT account_id FROM plaid_held_accounts WHERE matched_at IS NULL OR session_id = ?)`,
    )
    .bind(itemId, session)
    .all<{ id: string; pick: string | null }>();
  const saved = Object.fromEntries(results.map((r) => [r.id, r.pick]));
  return {
    decided: { ...saved, ...(undoing ? {} : picks) } as Record<string, string | null>,
    running: undoing || Object.keys(picks).length > 0,
    undoing,
  };
};

const matchedTo = async (db: D1Database, pick: string | null) => {
  if (!pick) return "Already added as a new account";
  const account = await db
    .prepare("SELECT COALESCE(user_name, name) AS name FROM accounts WHERE id = ?")
    .bind(pick)
    .first<{ name: string }>();
  return `Already matched to ${account?.name ?? pick}`;
};

export const alreadyMatched = async (db: D1Database, itemId: string, body: Confirmation) => {
  const { decided, running, undoing } = await decidedPicks(db, itemId);
  const asked = Object.keys(body.matches);
  const takenBack = undoing && asked.some((id) => !Object.hasOwn(decided, id));
  const other = asked.find(
    (id) => Object.hasOwn(decided, id) && decided[id] !== (body.matches[id] ?? null),
  );
  if (other !== undefined)
    return { refusal: await matchedTo(db, decided[other] ?? null), done: false, takenBack };
  return { refusal: null, done: !running && (await allMatched(db, itemId, asked)), takenBack };
};

const UNDER_UNDO = { ok: false as const, error: "Linking is running", stale: true };

export const startLink = async (deps: ConfirmDeps, item: PlaidItem, body: Confirmation) => {
  const join = async () => {
    const { refusal, takenBack } = await alreadyMatched(deps.db, item.itemId, body);
    if (refusal) return { ok: false as const, error: refusal, stale: true };
    return takenBack ? UNDER_UNDO : { ok: true as const };
  };
  if (item.status !== "preview") return join();
  const planned = await planSteps(deps, item, body);
  if (!planned.ok) return (await movedOn(deps, item.itemId)) ? join() : planned;
  return (await claim(deps.db, item.itemId, planned, deps.now.toISOString()))
    ? { ok: true as const }
    : join();
};

export const linkRefusal = async (deps: ConfirmDeps, item: PlaidItem, body: Confirmation) => {
  if (item.status === "preview") {
    const planned = await planSteps(deps, item, body);
    return planned.ok ? null : planned.error;
  }
  const { refusal } = await alreadyMatched(deps.db, item.itemId, body);
  if (refusal) return refusal;
  if (item.status === "linking") return null;
  const waiting = await answerableAccounts(deps.db, item.itemId);
  const named = new Set(Object.keys(body.matches).filter((id) => waiting.has(id)));
  const running = await matchingSession(deps.db, item.itemId);
  if (running) {
    const claimed = await sessionAccounts(deps.db, running);
    return [...named].every((id) => claimed.includes(id)) ? null : "Linking is running";
  }
  if (!named.size) return "Nothing is waiting";
  const planned = await planSteps(deps, item, body, named);
  return planned.ok ? null : planned.error;
};

const claimHeld = async (
  db: D1Database,
  itemId: string,
  { accounts, later }: { accounts: string[]; later: [string, string][] },
  { steps, unbalanced }: { steps: Step[]; unbalanced: string[] },
) => {
  const session = `${heldSessionPrefix(itemId)}${crypto.randomUUID()}`;
  const claimed = "EXISTS (SELECT 1 FROM plaid_held_accounts WHERE session_id = ?)";
  const idle = "NOT EXISTS (SELECT 1 FROM plaid_link_steps WHERE item_id = ?)";
  await db.batch([
    ...later.map(([account, answer]) =>
      db
        .prepare(
          `UPDATE plaid_held_accounts SET session_id = ?, answer_json = ?
           WHERE account_id = ? AND matched_at IS NULL AND ${idle}`,
        )
        .bind(session, answer, account, itemId),
    ),
    db
      .prepare(
        `UPDATE plaid_held_accounts SET no_balance = 1
         WHERE account_id IN (SELECT value FROM json_each(?))`,
      )
      .bind(JSON.stringify(unbalanced)),
    db
      .prepare(
        `UPDATE plaid_held_accounts SET session_id = ?, answer_json = NULL
         WHERE account_id IN (SELECT value FROM json_each(?)) AND matched_at IS NULL AND ${idle}`,
      )
      .bind(session, JSON.stringify(accounts), itemId),
    ...(accounts.length ? steps : []).map((step, seq) =>
      db
        .prepare(
          `INSERT INTO plaid_link_steps (item_id, seq, command, input_json, session_id)
           SELECT ?, ?, ?, ?, ? WHERE ${claimed}`,
        )
        .bind(itemId, seq, step.command, JSON.stringify(step.input), session, session),
    ),
    db.prepare("UPDATE plaid_items SET link_error = NULL WHERE item_id = ?").bind(itemId),
  ]);
};

/** Matches the waiting accounts the body names, at a bank that stays live. */
export const startHeldLink = async (deps: ConfirmDeps, item: PlaidItem, body: Confirmation) => {
  const waiting = await answerableAccounts(deps.db, item.itemId);
  const named = new Set(Object.keys(body.matches).filter((id) => waiting.has(id)));
  // A first press may still be running, or may have finished while this one was on its way.
  const join = async () => {
    const { refusal, done, takenBack } = await alreadyMatched(deps.db, item.itemId, body);
    if (refusal) return { ok: false as const, error: refusal, stale: true };
    if (takenBack) return UNDER_UNDO;
    const running = await matchingSession(deps.db, item.itemId);
    if (!running) return done ? { ok: true as const } : null;
    const claimed = await sessionAccounts(deps.db, running);
    return [...named].every((id) => claimed.includes(id))
      ? { ok: true as const }
      : { ok: false as const, error: "Linking is running" };
  };
  const joined = await join();
  if (joined) return joined;
  if (!named.size) return { ok: false as const, error: "Nothing is waiting" };
  const planned = await planSteps(deps, item, body, named);
  if (!planned.ok) return (await join()) ?? planned;
  const absent = new Set(planned.absent);
  const likelyAccepted = body.likelyAccepted ?? [];
  const later = planned.absent.map((id): [string, string] => [
    id,
    JSON.stringify({
      match: body.matches[id] ?? null,
      likelyAccepted,
      at: deps.now.toISOString(),
    }),
  ]);
  const accounts = [...named].filter((id) => !absent.has(id) && !planned.unbalanced.includes(id));
  await claimHeld(deps.db, item.itemId, { accounts, later }, planned);
  return (await join()) ?? { ok: true as const };
};

export const runningMatch = async (db: D1Database, itemId: string) => {
  const steps = await db
    .prepare(
      `SELECT command, input_json FROM plaid_link_steps s JOIN plaid_items i ON i.item_id = s.item_id
       WHERE s.item_id = ? AND i.status <> 'preview' ORDER BY seq`,
    )
    .bind(itemId)
    .all<{ command: Command; input_json: string }>();
  const inputs = (command: Command) =>
    steps.results.filter((s) => s.command === command).map((s) => JSON.parse(s.input_json));
  return {
    undoing: inputs("rollback").length > 0,
    picks: Object.fromEntries(
      inputs("link_account").map((i) => [i.plaid_account, i.monarch_account]),
    ) as Record<string, string | null>,
    paired: (inputs("adopt_history") as AdoptHistory[]).flatMap((i) =>
      i.pairs.map((p) => p.plaid_id),
    ),
  };
};

export const linkState = async (db: D1Database, itemId: string): Promise<LinkState | null> => {
  const row = await db
    .prepare(
      `SELECT status, link_error,
         (SELECT COUNT(*) FROM plaid_link_steps s WHERE s.item_id = i.item_id) AS total,
         (SELECT COUNT(*) FROM plaid_link_steps s WHERE s.item_id = i.item_id AND done_at IS NOT NULL) AS done
       FROM plaid_items i WHERE item_id = ?`,
    )
    .bind(itemId)
    .first<{ status: string; link_error: string | null; total: number; done: number }>();
  if (!row) return null;
  const matching = row.status !== "preview" && row.total > 0;
  return {
    status: matching ? "linking" : row.status,
    done: row.done,
    total: row.total,
    error: row.link_error,
  };
};

const nextStep = (db: D1Database, itemId: string) =>
  db
    .prepare(
      "SELECT seq, command, input_json, (SELECT COUNT(*) FROM plaid_link_steps t WHERE t.item_id = plaid_link_steps.item_id) AS total FROM plaid_link_steps WHERE item_id = ? AND done_at IS NULL ORDER BY seq LIMIT 1",
    )
    .bind(itemId)
    .first<{ seq: number; command: Command; input_json: string; total: number }>();

export const setError = (db: D1Database, itemId: string, error: string | null) =>
  db.prepare("UPDATE plaid_items SET link_error = ? WHERE item_id = ?").bind(error, itemId).run();

const finishLink = async (
  deps: ConfirmDeps,
  ledger: OverridableLedger,
  item: PlaidItem,
  finish: Finish,
  stamp: string,
) => {
  await deps.items.linkAccounts(item.itemId, finish.accounts);
  await deps.items.setProducts(item.itemId, finish.products);
  if (finish.products.includes("transactions"))
    await syncItemTransactions(
      {
        api: deps.api,
        db: deps.db,
        items: deps.items,
        runs: syncRuns(deps.db),
        ledger,
        now: () => stamp,
        timeZone: deps.timeZone,
      },
      { ...item, cursor: null },
    );
  await deps.db.batch([
    deps.db.prepare("DELETE FROM plaid_link_steps WHERE item_id = ?").bind(item.itemId),
    deps.db
      .prepare(
        "UPDATE plaid_items SET status = 'live', link_error = NULL, last_synced_at = ?, updated_at = ? WHERE item_id = ?",
      )
      .bind(stamp, stamp, item.itemId),
  ]);
};

const runStep = async (step: Command, run: () => Promise<CommandOutcome>) => {
  const outcome = await run();
  const reread = step === "move_account_refs" && !outcome.ok && outcome.code === "stale";
  return reread ? run() : outcome;
};

const refusal = (command: string, outcome: CommandOutcome) =>
  outcome.ok ? null : `${command} refused: ${outcome.message}`;

export const advanceLink = async (
  deps: ConfirmDeps,
  item: PlaidItem,
  session: string,
  until: number,
  rollback: (message: string | null) => Promise<void>,
) => {
  const stamp = deps.now.toISOString();
  const ledger = deps.ledger ?? syncLedger(deps.db, () => stamp);
  const options = itemRun(item, session);
  try {
    await setError(deps.db, item.itemId, null);
    for (let step = await nextStep(deps.db, item.itemId); step; ) {
      const input: unknown = JSON.parse(step.input_json);
      if (step.command === "rollback") {
        await rollback((input as { error: string | null }).error);
        return "failed" as const;
      }
      if (step.command === "finish") {
        if (item.status === "linking") await finishLink(deps, ledger, item, input as Finish, stamp);
        else await finishHeld(deps, ledger, item, input as Finish, session, stamp);
        emitFor(deps.db, "link.confirm.step", {
          step: "finish",
          rows: step.seq + 1,
          of: step.total,
        });
        return "live" as const;
      }
      let refused: string | null = null;
      if (step.command === "restore_balances")
        await restoreBalances(deps.db, input as KeptBalance[]);
      else {
        const command = COMMANDS[step.command] as (typeof COMMANDS)["sync_accounts"];
        const run = () => ledger.run(command, input, options);
        refused = refusal(command.name, await runStep(step.command, run));
      }
      if (refused) {
        emitFor(deps.db, "link.confirm.step", { step: "rollback", rows: step.seq, of: step.total });
        await rollback(refused);
        return "failed" as const;
      }
      await deps.db
        .prepare("UPDATE plaid_link_steps SET done_at = ? WHERE item_id = ? AND seq = ?")
        .bind(stamp, item.itemId, step.seq)
        .run();
      emitFor(deps.db, "link.confirm.step", {
        step: step.command,
        rows: step.seq + 1,
        of: step.total,
      });
      if (Date.now() > until) return "linking" as const;
      step = await nextStep(deps.db, item.itemId);
    }
    return "linking" as const;
  } catch (e) {
    await setError(deps.db, item.itemId, e instanceof Error ? e.message : String(e));
    throw e;
  }
};
