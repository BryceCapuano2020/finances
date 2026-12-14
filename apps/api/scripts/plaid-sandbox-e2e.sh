#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export WRANGLER_HIDE_BANNER=true
api_dir="$(pwd)"

grep -qx 'PLAID_ENV=sandbox' .dev.vars || { echo "apps/api/.dev.vars must set PLAID_ENV=sandbox" >&2; exit 1; }
mkdir -p ../web/dist
state="$(mktemp -d)"
port=$((20000 + RANDOM % 20000))
log="$state/dev.log"
cleanup() {
  [ -z "${pid:-}" ] || kill "$pid" 2>/dev/null || true
  [ -n "${KEEP_STATE:-}" ] || rm -rf "$state"
}
trap cleanup EXIT

cat >"$state/worker.ts" <<EOF
import { buildApp } from "$api_dir/src/index.ts";
const open = { verify: async () => true };
const local = (url: string) => ["127.0.0.1", "localhost"].includes(new URL(url).hostname);
export default {
  fetch: (request: Request, env: any, ctx: ExecutionContext) =>
    env.PLAID_ENV === "sandbox" && local(request.url)
      ? buildApp(env, () => open).fetch(request, env, ctx)
      : new Response("Not found", { status: 404 }),
};
EOF

npx wrangler d1 migrations apply DB --local --persist-to "$state" >/dev/null
npx wrangler dev "$state/worker.ts" --config wrangler.jsonc --local --persist-to "$state" --port "$port" --ip 127.0.0.1 >"$log" 2>&1 &
pid=$!
for _ in $(seq 1 120); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/health" || true)" = 200 ] && break
  kill -0 "$pid" 2>/dev/null || { cat "$log"; exit 1; }
  sleep 0.5
done

db="$(find "$state/v3/d1" -name '*.sqlite' ! -name metadata.sqlite | head -1)"
export BASE="http://127.0.0.1:$port" DB_FILE="$db" API_DIR="$api_dir"
node --input-type=module - <<'JS' || { echo "worker log: $log" >&2; tail -40 "$log" >&2; KEEP_STATE=1; exit 1; }
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const { BASE, DB_FILE, API_DIR } = process.env;
const vars = Object.fromEntries(
  readFileSync(`${API_DIR}/.dev.vars`, "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => [
      l.slice(0, l.indexOf("=")).trim(),
      l
        .slice(l.indexOf("=") + 1)
        .trim()
        .replace(/^"|"$/g, ""),
    ]),
);
if (vars.PLAID_ENV !== "sandbox") throw new Error("sandbox only");
const { tokenVault } = await import(`${API_DIR}/src/sources/plaid/vault.ts`);
const vault = await tokenVault(vars.PLAID_TOKEN_KEY);
const db = new DatabaseSync(DB_FILE);
const all = (sql, ...args) => db.prepare(sql).all(...args);
const one = (sql, ...args) => db.prepare(sql).get(...args);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const plaid = async (path, body) => {
  const res = await fetch(`https://sandbox.plaid.com${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "plaid-client-id": vars.PLAID_CLIENT_ID,
      "plaid-secret": vars.PLAID_SECRET,
    },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${path}: ${json.error_code} ${json.error_message}`);
  return json;
};

const api = async (method, path, body) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "cf-access-jwt-assertion": "local",
      "sec-fetch-site": "same-origin",
      ...(body !== undefined && { "content-type": "application/json" }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { text };
  }
  return { status: res.status, json };
};

const must = (cond, message) => {
  if (!cond) throw new Error(message);
};

const results = [];
const step = async (name, run) => {
  const started = performance.now();
  try {
    const note = (await run()) ?? "";
    results.push({ name, ok: true, ms: Math.round(performance.now() - started), note });
  } catch (e) {
    results.push({ name, ok: false, ms: Math.round(performance.now() - started), note: e.message });
  }
  const r = results.at(-1);
  console.log(`${r.ok ? "PASS" : "FAIL"} ${r.name} (${r.ms} ms) ${r.note}`);
};

const skip = (name, note) => {
  results.push({ name, ok: true, skipped: true, ms: 0, note });
  console.log(`SKIP ${name} ${note}`);
};

const settle = async () => {
  for (let i = 0; i < 120; i++) {
    const items = all("SELECT sync_requested_at FROM plaid_items WHERE status = 'live'");
    const locked = one("SELECT COUNT(*) AS n FROM plaid_locks").n;
    if (locked === 0 && items.every((r) => r.sync_requested_at === null)) return;
    await sleep(250);
  }
  throw new Error("sync did not settle");
};

const accessToken = async (itemId) =>
  vault.open(
    one("SELECT access_token_enc FROM plaid_items WHERE item_id = ?", itemId).access_token_enc,
  );

const syncAll = async (token) => {
  const added = [];
  let cursor;
  for (let more = true; more; ) {
    const page = await plaid("/transactions/sync", {
      access_token: token,
      count: 500,
      ...(cursor && { cursor }),
    });
    added.push(...page.added);
    cursor = page.next_cursor;
    more = page.has_more;
    if (
      !more &&
      (page.transactions_update_status !== "HISTORICAL_UPDATE_COMPLETE" || added.length === 0)
    ) {
      await sleep(2000);
      added.length = 0;
      cursor = undefined;
      more = true;
    }
  }
  return added;
};

const cents = (dollars) => -Math.round(dollars * 100);
const addDays = (iso, n) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const now = new Date().toISOString();
const today = now.slice(0, 10);

const seedBase = () => {
  const cat = db.prepare(
    "INSERT INTO categories (id, name, grp, kind, variability, rollover, emoji, disabled) VALUES (?, ?, ?, ?, NULL, 0, '', 0)",
  );
  for (const [id, name, grp, kind] of [
    ["monarch:cat-dining", "Dining", "Food", "expense"],
    ["monarch:cat-groceries", "Groceries", "Food", "expense"],
    ["monarch:cat-pay", "Paycheck", "Income", "income"],
    ["monarch:cat-shopping", "Shopping", "Shopping", "expense"],
  ])
    cat.run(id, name, grp, kind);
  db.exec(
    "INSERT INTO tags (id, name) VALUES ('monarch:tag-work', 'Work'), ('monarch:tag-trip', 'Trip')",
  );
  const acct = db.prepare(
    "INSERT INTO accounts (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at, user_name, hidden) VALUES (?, 'monarch', ?, ?, 'First Platypus Bank', ?, ?, ?, ?, ?, 0)",
  );
  acct.run(
    "monarch:acct-chk",
    "acct-chk",
    "Everyday Checking (...1000)",
    "cash",
    "checking",
    0,
    now,
    "Bills checking",
  );
  acct.run(
    "monarch:acct-sav",
    "acct-sav",
    "Platypus Savings",
    "cash",
    "savings",
    250_000,
    now,
    null,
  );
  acct.run(
    "monarch:acct-card",
    "acct-card",
    "Platypus Rewards Card",
    "credit",
    "credit_card",
    0,
    now,
    null,
  );
  acct.run(
    "monarch:acct-loan",
    "acct-loan",
    "Platypus Auto Loan",
    "loan",
    "auto",
    -1_200_000,
    now,
    null,
  );
};

const insertTx = db.prepare(
  "INSERT INTO transactions (id, account_id, date, amount_cents, merchant, raw_description, category_id, notes, pending, reviewed) VALUES (?, ?, ?, ?, ?, ?, ?, '', 0, 1)",
);

const seedFromPlaid = (rows, accounts) => {
  const byName = (name) => accounts.find((a) => a.name === name).account_id;
  const posted = (id) =>
    rows
      .filter((t) => t.account_id === id && !t.pending)
      .sort(
        (a, b) => a.date.localeCompare(b.date) || a.transaction_id.localeCompare(b.transaction_id),
      );
  const checking = posted(byName("Checking"));
  const card = posted(byName("Credit card"));
  const plan = { sure: [], likely: [], omitted: [], decoy: [], old: [] };
  let n = 0;
  const id = () => `monarch:tx-${String(++n).padStart(4, "0")}`;
  const oldest = checking[0].date;
  for (let d = addDays(oldest, -180), i = 0; d < oldest; d = addDays(d, 4), i++) {
    const tx = id();
    const [merchant, amount, category] =
      i % 3 === 0
        ? ["Corner Grocer", -4_215 - i, "monarch:cat-groceries"]
        : i % 3 === 1
          ? ["Acme Payroll", 123_400, "monarch:cat-pay"]
          : ["Noodle House", -1_850, "monarch:cat-dining"];
    insertTx.run(tx, "monarch:acct-chk", d, amount, merchant, merchant.toUpperCase(), category);
    plan.old.push(tx);
  }
  checking.forEach((t, i) => {
    const merchant = t.merchant_name ?? t.name;
    const kind = ["sure", "likely", "omitted", "decoy"][i % 4];
    if (kind === "omitted") return plan.omitted.push(t.transaction_id);
    const tx = id();
    if (kind === "sure")
      insertTx.run(tx, "monarch:acct-chk", t.date, cents(t.amount), merchant, t.name, null);
    if (kind === "likely")
      insertTx.run(
        tx,
        "monarch:acct-chk",
        addDays(t.date, 1),
        Math.round(cents(t.amount) * 1.1),
        merchant,
        merchant,
        null,
      );
    if (kind === "decoy")
      insertTx.run(
        tx,
        "monarch:acct-chk",
        t.date,
        cents(t.amount) * 3 - 7,
        "Zzyzx Outfitters",
        "ZZYZX OUTFITTERS",
        null,
      );
    plan[kind].push({ plaid: `plaid:${t.transaction_id}`, monarch: tx, cents: cents(t.amount) });
  });
  const mid = card[Math.floor(card.length / 2)].date;
  plan.cardHistory = card.filter((t) => t.date < mid).map((t) => `plaid:${t.transaction_id}`);
  for (const t of card.filter((t) => t.date >= mid)) {
    const tx = id();
    insertTx.run(
      tx,
      "monarch:acct-card",
      t.date,
      cents(t.amount),
      t.merchant_name ?? t.name,
      t.name,
      "monarch:cat-shopping",
    );
    plan.sure.push({ plaid: `plaid:${t.transaction_id}`, monarch: tx, cents: cents(t.amount) });
  }
  const charge = plan.sure.find((p) => p.cents < 0);
  const payback = plan.sure.find((p) => p.cents > 0);
  db.prepare(
    "UPDATE transactions SET category_id = 'monarch:cat-dining', notes = 'Team lunch' WHERE id = ?",
  ).run(charge.monarch);
  db.prepare(
    "INSERT INTO transaction_tags (transaction_id, tag_id) VALUES (?, 'monarch:tag-work')",
  ).run(charge.monarch);
  db.prepare(
    "INSERT INTO transaction_overrides (transaction_id, category_id, notes, reviewed, updated_at, category_override, count_as_spending) VALUES (?, 'monarch:cat-dining', NULL, 1, ?, 1, 0)",
  ).run(charge.monarch, now);
  db.prepare(
    "INSERT INTO payback_links (id, charge_id, payback_id, confirmed, dismissed) VALUES ('monarch:link-1', ?, ?, 1, 0)",
  ).run(charge.monarch, payback.monarch);
  plan.charge = charge;
  plan.payback = payback;
  const latest = (account) =>
    one("SELECT MAX(date) AS d FROM transactions WHERE account_id = ?", account).d;
  const tie = (plaidAccount, monarchAccount) => {
    const since = latest(monarchAccount);
    return posted(plaidAccount)
      .filter((t) => t.date > since)
      .reduce((s, t) => s + cents(t.amount), 0);
  };
  const balance = (name) => {
    const a = accounts.find((x) => x.name === name);
    const c = Math.round(a.balances.current * 100);
    return a.type === "credit" ? -c : c;
  };
  db.prepare("UPDATE accounts SET balance_cents = ? WHERE id = 'monarch:acct-chk'").run(
    balance("Checking") - tie(byName("Checking"), "monarch:acct-chk"),
  );
  db.prepare("UPDATE accounts SET balance_cents = ? WHERE id = 'monarch:acct-card'").run(
    balance("Credit card") - tie(byName("Credit card"), "monarch:acct-card") - 1_234,
  );
  const bal = db.prepare(
    "INSERT INTO account_balances (account_id, date, balance_cents) VALUES ('monarch:acct-chk', ?, ?)",
  );
  for (let m = 1; m <= 6; m++) bal.run(addDays(oldest, -30 * m), 400_000 + m * 1_000);
  return plan;
};

const state = {};

await step("seed Monarch accounts", () => {
  seedBase();
  return `${one("SELECT COUNT(*) AS n FROM accounts").n} accounts`;
});

await step("create sandbox item and exchange", async () => {
  const { public_token } = await plaid("/sandbox/public_token/create", {
    institution_id: "ins_109508",
    initial_products: ["transactions"],
    options: { override_username: "user_transactions_dynamic", override_password: "pass_good" },
  });
  const res = await api("POST", "/api/plaid/exchange", {
    public_token,
    institution_name: "First Platypus Bank",
    institution_id: "ins_109508",
  });
  must(res.status === 200, `exchange ${res.status} ${JSON.stringify(res.json)}`);
  state.itemId = res.json.itemId;
  const item = one("SELECT status FROM plaid_items WHERE item_id = ?", state.itemId);
  must(item.status === "preview", `status ${item.status}`);
  state.token = await accessToken(state.itemId);
  return "status preview";
});

await step("preview before history refuses confirm", async () => {
  const res = await api("GET", `/api/plaid/items/${state.itemId}/preview`);
  must(res.status === 200, `preview ${res.status}`);
  if (res.json.historyReady) return "history was already ready";
  const confirm = await api("POST", `/api/plaid/items/${state.itemId}/confirm`, { matches: {} });
  must(confirm.status === 409, `confirm ${confirm.status} ${JSON.stringify(confirm.json)}`);
  return "historyReady false, confirm 409";
});

await step("wait for history", async () => {
  const started = performance.now();
  state.rows = await syncAll(state.token);
  for (let n = -1; n !== state.rows.length; ) {
    n = state.rows.length;
    await sleep(3000);
    state.rows = await syncAll(state.token);
  }
  state.accounts = (await plaid("/accounts/get", { access_token: state.token })).accounts;
  return `${state.rows.length} rows, ${state.accounts.length} accounts, ${state.rows.filter((r) => r.pending).length} pending, ready after ${Math.round(performance.now() - started)} ms`;
});

await step("seed Monarch history", () => {
  state.plan = seedFromPlaid(state.rows, state.accounts);
  const p = state.plan;
  return `${one("SELECT COUNT(*) AS n FROM transactions").n} rows: ${p.sure.length} exact, ${p.likely.length} likely, ${p.decoy.length} decoy, ${p.old.length} older`;
});

await step("preview", async () => {
  const started = performance.now();
  const res = await api("GET", `/api/plaid/items/${state.itemId}/preview`);
  state.previewMs = Math.round(performance.now() - started);
  must(res.status === 200, `preview ${res.status} ${JSON.stringify(res.json)}`);
  state.preview = res.json;
  const by = (name) => res.json.accounts.find((a) => a.name === name);
  const chk = by("Checking");
  const card = by("Credit card");
  must(
    chk.match.kind === "sure" && chk.monarchAccount === "monarch:acct-chk",
    `checking match ${JSON.stringify(chk.match)}`,
  );
  must(
    card.match.kind === "sure" && card.monarchAccount === "monarch:acct-card",
    `card match ${JSON.stringify(card.match)}`,
  );
  const loans = res.json.accounts.filter((a) => a.type === "loan");
  must(
    loans.every((a) => a.match.kind !== "sure"),
    "a loan was matched for sure",
  );
  must(chk.tieOut?.ties === true, `checking tie-out ${JSON.stringify(chk.tieOut)}`);
  must(card.tieOut?.difference_cents === 1_234, `card tie-out ${JSON.stringify(card.tieOut)}`);
  const sure = state.plan.sure.length;
  must(
    chk.adopted.sure + card.adopted.sure >= sure,
    `sure ${chk.adopted.sure}+${card.adopted.sure} vs ${sure}`,
  );
  must(chk.adopted.likely.length > 0, "no likely matches");
  must(
    card.newHistory >= state.plan.cardHistory.length,
    `card history ${card.newHistory} vs ${state.plan.cardHistory.length}`,
  );
  return res.json.accounts
    .map(
      (a) =>
        `${a.name}: ${a.match.kind} sure ${a.adopted.sure} likely ${a.adopted.likely.length} unmatched ${a.unmatched.plaid}/${a.unmatched.monarch} new ${a.newHistory}${a.tieOut ? ` tie ${a.tieOut.difference_cents}` : ""}`,
    )
    .join("; ");
});

await step("confirm", async () => {
  const chk = state.preview.accounts.find((a) => a.name === "Checking");
  const card = state.preview.accounts.find((a) => a.name === "Credit card");
  const likely = chk.adopted.likely.map((p) => p.plaid_id);
  state.declined = likely.at(-1);
  const started = performance.now();
  const res = await api("POST", `/api/plaid/items/${state.itemId}/confirm`, {
    matches: { [chk.plaidAccount]: "monarch:acct-chk", [card.plaidAccount]: "monarch:acct-card" },
    likelyAccepted: likely.slice(0, -1),
  });
  state.confirmMs = Math.round(performance.now() - started);
  must(res.status === 200, `confirm ${res.status} ${JSON.stringify(res.json)}`);
  state.firstRun = res.json.runId;
  const settleStart = performance.now();
  await settle();
  state.settleMs = Math.round(performance.now() - settleStart);
  const item = one("SELECT status, cursor FROM plaid_items WHERE item_id = ?", state.itemId);
  must(item.status === "live" && item.cursor, `item ${item.status}`);
  return `request ${state.confirmMs} ms, background sync ${state.settleMs} ms, run ${state.firstRun}`;
});

await step("adopted rows keep user state", () => {
  const { charge, payback, sure, likely, old } = state.plan;
  const row = one("SELECT * FROM transactions WHERE id = ?", charge.plaid);
  must(row, "charge row missing");
  must(
    row.category_id === "monarch:cat-dining" && row.notes === "Team lunch" && row.reviewed === 1,
    `charge ${JSON.stringify(row)}`,
  );
  must(
    one("SELECT COUNT(*) AS n FROM transactions WHERE id = ?", charge.monarch).n === 0,
    "Monarch row kept",
  );
  must(
    one("SELECT tag_id FROM transaction_tags WHERE transaction_id = ?", charge.plaid)?.tag_id ===
      "monarch:tag-work",
    "tag lost",
  );
  const override = one(
    "SELECT * FROM transaction_overrides WHERE transaction_id = ?",
    charge.plaid,
  );
  must(
    override?.category_override === 1 && override.count_as_spending === 0,
    `override ${JSON.stringify(override)}`,
  );
  const link = one("SELECT * FROM payback_links WHERE id = 'monarch:link-1'");
  must(
    link?.charge_id === charge.plaid && link.payback_id === payback.plaid,
    `link ${JSON.stringify(link)}`,
  );
  const left = all(
    "SELECT id FROM transactions WHERE id IN (" + sure.map(() => "?").join(",") + ")",
    ...sure.map((p) => p.monarch),
  );
  must(left.length === 0, `${left.length} sure Monarch rows left`);
  const keptLikely = likely.filter((p) => p.plaid !== state.declined);
  const adopted = all(
    "SELECT COUNT(*) AS n FROM transactions WHERE id IN (" +
      keptLikely.map(() => "?").join(",") +
      ")",
    ...keptLikely.map((p) => p.plaid),
  )[0].n;
  must(adopted === keptLikely.length, `likely adopted ${adopted}/${keptLikely.length}`);
  return `${sure.length} sure and ${keptLikely.length} likely adopted, ${old.length} older Monarch rows kept`;
});

await step("unmatched rows flagged, history added", () => {
  const flagged = all(
    "SELECT transaction_id FROM transaction_flags WHERE reason = 'unmatched'",
  ).map((r) => r.transaction_id);
  const set = new Set(flagged);
  const { decoy, omitted, cardHistory, old } = state.plan;
  const misses = [
    ...decoy.flatMap((p) => [p.plaid, p.monarch]),
    ...omitted.map((id) => `plaid:${id}`),
    state.declined,
  ].filter((id) => !set.has(id));
  must(misses.length === 0, `not flagged: ${misses.slice(0, 5).join(", ")}`);
  const history = cardHistory.filter((id) => one("SELECT id FROM transactions WHERE id = ?", id));
  must(history.length === cardHistory.length, `history ${history.length}/${cardHistory.length}`);
  must(
    cardHistory.every((id) => !set.has(id)),
    "history rows flagged",
  );
  const checking = state.preview.accounts.find((a) => a.name === "Checking").plaidAccount;
  const oldestBank = one(
    "SELECT MIN(date) AS d FROM transactions WHERE account_id = ? AND id LIKE 'plaid:%'",
    checking,
  ).d;
  const dateOf = (id) => one("SELECT date FROM transactions WHERE id = ?", id)?.date;
  const wrong = old.filter((id) => set.has(id) !== dateOf(id) >= oldestBank).length;
  must(wrong === 0, `${wrong} Monarch rows flagged against the bank's oldest row ${oldestBank}`);
  const moved = old.filter(
    (id) => one("SELECT account_id FROM transactions WHERE id = ?", id)?.account_id === checking,
  ).length;
  must(moved === old.length, `older Monarch rows moved ${moved}/${old.length}`);
  return `${flagged.length} flagged, ${history.length} history rows, ${old.filter((id) => !set.has(id)).length} Monarch rows older than the bank's history moved unflagged`;
});

await step("first sync recorded as a sync session", async () => {
  const runs = all(
    "SELECT * FROM plaid_sync_runs WHERE item_id = ? ORDER BY started_at, rowid",
    state.itemId,
  );
  must(runs.length >= 1, "no run");
  const res = await api(
    "GET",
    `/api/changes?session=${encodeURIComponent(`link:${state.itemId}`)}&limit=200`,
  );
  must(res.status === 200, `changes ${res.status}`);
  state.rowCount = one("SELECT COUNT(*) AS n FROM transactions WHERE id LIKE 'plaid:%'").n;
  return `${runs.length} runs, ${state.rowCount} Plaid rows in ledger`;
});

await step("dynamic transactions sync", async () => {
  const before = one("SELECT COUNT(*) AS n FROM transactions").n;
  await plaid("/sandbox/transactions/create", {
    access_token: state.token,
    transactions: [
      {
        amount: 12.34,
        date_posted: addDays(today, -1),
        date_transacted: addDays(today, -1),
        description: "Sandbox Bakery",
        iso_currency_code: "USD",
      },
      {
        amount: 56.78,
        date_posted: addDays(today, -1),
        date_transacted: addDays(today, -2),
        description: "Sandbox Hardware",
        iso_currency_code: "USD",
      },
      {
        amount: -250,
        date_posted: today,
        date_transacted: today,
        description: "Sandbox Refund",
        iso_currency_code: "USD",
      },
    ],
  });
  let added = 0;
  for (let i = 0; i < 20 && added < 3; i++) {
    await sleep(1500);
    const res = await api("POST", `/api/plaid/items/${state.itemId}/repaired`, {});
    must(res.status === 200, `repaired ${res.status}`);
    await settle();
    added = one("SELECT COUNT(*) AS n FROM transactions").n - before;
  }
  must(added === 3, `added ${added}`);
  const run = one(
    "SELECT * FROM plaid_sync_runs WHERE item_id = ? AND undone_at IS NULL ORDER BY started_at DESC, rowid DESC LIMIT 1",
    state.itemId,
  );
  state.dynamicRun = run.id;
  state.dynamicCursor = run.cursor_before;
  const charge = one(
    "SELECT category_id, notes FROM transactions WHERE id = ?",
    state.plan.charge.plaid,
  );
  must(charge.notes === "Team lunch", "user edit lost after sync");
  return `3 added in run ${run.id}, counts ${run.counts_json}`;
});

skip(
  "removes, modifies and pending to posted",
  "sandbox only sends these after /transactions/refresh, which this app never calls",
);

await step("user edit, undo newest run, resume", async () => {
  const fresh = one("SELECT id FROM transactions WHERE raw_description = 'Sandbox Bakery'")?.id;
  must(fresh, "Sandbox Bakery row missing");
  const edit = await api("PATCH", `/api/transactions/${encodeURIComponent(fresh)}`, {
    categoryId: "monarch:cat-groceries",
  });
  must(edit.status === 200, `edit ${edit.status} ${JSON.stringify(edit.json)}`);
  const again = await api("POST", `/api/plaid/runs/${state.firstRun}/undo`, {});
  must(again.status === 409, `older run undo ${again.status}`);
  const undo = await api("POST", `/api/plaid/runs/${state.dynamicRun}/undo`, {});
  must(undo.status === 200, `undo ${undo.status} ${JSON.stringify(undo.json)}`);
  const item = one("SELECT status, cursor FROM plaid_items WHERE item_id = ?", state.itemId);
  must(item.status === "paused", `status ${item.status}`);
  must(item.cursor === state.dynamicCursor, "cursor not rewound");
  const others = all(
    "SELECT id FROM transactions WHERE raw_description IN ('Sandbox Hardware', 'Sandbox Refund')",
  );
  must(others.length === 0, `${others.length} undone rows still present`);
  const resume = await api("POST", `/api/plaid/items/${state.itemId}/resume`, {});
  must(resume.status === 200, `resume ${resume.status}`);
  await settle();
  const back = all(
    "SELECT id, category_id FROM transactions WHERE raw_description IN ('Sandbox Bakery', 'Sandbox Hardware', 'Sandbox Refund')",
  );
  must(back.length === 3, `replayed ${back.length}/3`);
  const status = one("SELECT status FROM plaid_items WHERE item_id = ?", state.itemId).status;
  must(status === "live", `status after resume ${status}`);
  const category = one(
    "SELECT COALESCE(o.category_id, t.category_id) AS c FROM transactions t LEFT JOIN transaction_overrides o ON o.transaction_id = t.id WHERE t.id = ?",
    fresh,
  ).c;
  must(category === "monarch:cat-groceries", `edit lost, category ${category}`);
  const sessions = await api("GET", `/api/changes?session=${encodeURIComponent(state.dynamicRun)}`);
  must(sessions.status === 200, `changes ${sessions.status}`);
  return `cursor rewound, paused, replay restored 3, user edit kept`;
});

await step("reset login and item health", async () => {
  await plaid("/sandbox/item/reset_login", { access_token: state.token });
  await api("POST", `/api/plaid/items/${state.itemId}/repaired`, {});
  await settle();
  const items = await api("GET", "/api/plaid/items");
  const item = items.json.items.find((i) => i.itemId === state.itemId);
  must(item.error === "ITEM_LOGIN_REQUIRED", `error ${item.error}`);
  return "error ITEM_LOGIN_REQUIRED";
});

await step("update-mode link token", async () => {
  const items = await api("GET", "/api/plaid/items");
  const count = items.json.items.length;
  const token = await api("POST", "/api/plaid/link-token", { itemId: state.itemId });
  must(
    token.status === 200 && token.json.linkToken,
    `update link token ${token.status} ${JSON.stringify(token.json)}`,
  );
  const after = await api("GET", "/api/plaid/items");
  must(after.json.items.length === count, "update mode added an item");
  return "update-mode link token created, no new item";
});

await step("duplicate institution exchange", async () => {
  const { public_token } = await plaid("/sandbox/public_token/create", {
    institution_id: "ins_109508",
    initial_products: ["transactions"],
  });
  const res = await api("POST", "/api/plaid/exchange", {
    public_token,
    institution_name: "First Platypus Bank",
    institution_id: "ins_109508",
  });
  must(
    res.status === 409 && res.json.itemId === state.itemId,
    `duplicate ${res.status} ${JSON.stringify(res.json)}`,
  );
  return "409 Use Reconnect";
});

await step("OAuth institution link token", async () => {
  const res = await api("POST", "/api/plaid/link-token", { kind: "banking" });
  must(
    res.status === 200 && res.json.linkToken,
    `link token ${res.status} ${JSON.stringify(res.json)}`,
  );
  return "link token with redirect_uri created";
});

await step("OAuth institution item preview and discard", async () => {
  const { public_token } = await plaid("/sandbox/public_token/create", {
    institution_id: "ins_127287",
    initial_products: ["transactions"],
  });
  const res = await api("POST", "/api/plaid/exchange", {
    public_token,
    institution_name: "Platypus OAuth Bank",
    institution_id: "ins_127287",
  });
  must(res.status === 200, `exchange ${res.status} ${JSON.stringify(res.json)}`);
  const preview = await api("GET", `/api/plaid/items/${res.json.itemId}/preview`);
  must(preview.status === 200, `preview ${preview.status}`);
  const discard = await api("POST", `/api/plaid/items/${res.json.itemId}/discard`, {});
  must(discard.status === 200, `discard ${discard.status}`);
  return `${preview.json.accounts.length} accounts, all ${[...new Set(preview.json.accounts.map((a) => a.match.kind))].join("/")}`;
});

await step("clean up sandbox item", async () => {
  const res = await api("POST", `/api/plaid/items/${state.itemId}/remove`, {});
  must(res.status === 200, `remove ${res.status}`);
});

console.log("\nTimings");
console.log(`  first sync rows: ${state.rows?.length}, Plaid rows in ledger: ${state.rowCount}`);
console.log(`  preview request: ${state.previewMs} ms`);
console.log(
  `  confirm request: ${state.confirmMs} ms, background sync after confirm: ${state.settleMs} ms`,
);
const failed = results.filter((r) => !r.ok);
const skipped = results.filter((r) => r.skipped);
console.log(
  `\n${results.length - failed.length - skipped.length} passed, ${failed.length} failed, ${skipped.length} skipped`,
);
process.exit(failed.length ? 1 : 0);
JS
