import {
  type DuplicateRef,
  findDuplicatePairs,
  isBankId,
  MAX_MERGE_PAIRS,
  mergeTransactions,
  staleDuplicate,
} from "@finances/core";
import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import { neverPostedRows } from "../duplicates/pairing.ts";
import { objectList } from "../parse.ts";
import { badRequest } from "./ledger-respond.ts";

const refs = (value: unknown): DuplicateRef[] | null => {
  const list = objectList(value);
  if (!list?.length || list.length > MAX_MERGE_PAIRS) return null;
  const out = list.flatMap(({ keepId, removeId }) =>
    typeof keepId === "string" && typeof removeId === "string" ? [{ keepId, removeId }] : [],
  );
  const ids = new Set(out.flatMap((p) => [p.keepId, p.removeId]));
  return out.length === list.length && ids.size === out.length * 2 ? out : null;
};

const stale = () =>
  Response.json({ error: "These duplicates changed. Load them again." }, { status: 409 });

const load = async (ledger: OverridableLedger) => {
  const accounts = await ledger.importedAndBankAccounts();
  const rows = await ledger.duplicateRows(accounts);
  return {
    rows,
    merged: await ledger.mergedImports(),
    ranges: await ledger.importedRanges(),
    neverPosted: await neverPostedRows(ledger),
  };
};

export const duplicateRoutes = (store: () => OverridableLedger) => {
  const app = new Hono();

  app.get("/duplicates", async (c) => {
    const { rows, merged, ranges, neverPosted } = await load(store());
    return c.json(findDuplicatePairs(rows, merged, ranges, neverPosted));
  });

  app.post("/duplicates/merge", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { pairs?: unknown } | null;
    const pairs = refs(body?.pairs);
    if (!pairs)
      return badRequest(`pairs must list 1 to ${MAX_MERGE_PAIRS} pairs of different rows`);
    if (pairs.some((p) => !isBankId(p.keepId) || isBankId(p.removeId)))
      return badRequest("keepId must be a bank row and removeId an imported row");
    const ledger = store();
    const { rows, merged, ranges, neverPosted } = await load(ledger);
    if (staleDuplicate(pairs, rows, merged, ranges, neverPosted)) return stale();
    const removing = new Set(pairs.map((p) => p.removeId));
    const links = await ledger.transactionLinks(pairs.flatMap((p) => [p.keepId, p.removeId]));
    const outcome = await ledger.run(
      mergeTransactions,
      { pairs: pairs.map((p) => ({ keep_id: p.keepId, remove_id: p.removeId })), ...links },
      {
        expected: Object.fromEntries(
          rows
            .filter((r) => removing.has(r.id))
            .map((r) => [r.id, { amount_cents: r.amount_cents }]),
        ),
      },
    );
    if (outcome.ok) return c.json({ changeId: outcome.plan.changeId });
    return outcome.code === "invalid_input" ? badRequest(outcome.message) : stale();
  });

  return app;
};
