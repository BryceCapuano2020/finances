import { paybackProblem } from "@finances/core";
import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import {
  parseBudgetSettings,
  parseNewSavedFilter,
  parsePaybackLink,
  parseSavedFilterPatch,
  parseTagIds,
  parseTagName,
  parseTransferPair,
  parseViewSettings,
} from "./ledger-input-daily.ts";
import { badRequest, found, notFound, removed } from "./ledger-respond.ts";

const readBody = (c: { req: { json(): Promise<unknown> } }) => c.req.json().catch(() => null);

export const ledgerDailyRoutes = (store: () => OverridableLedger) => {
  const app = new Hono();

  app.post("/transfer-pairs", async (c) => {
    const pair = parseTransferPair(await readBody(c));
    if (!pair) return badRequest("body needs two different transaction ids, outId and inId");
    const saved = await store().confirmTransferPair(pair.outId, pair.inId);
    return saved ? Response.json(saved, { status: 201 }) : notFound("transaction");
  });

  app.delete("/transfer-pairs/:id", async (c) =>
    removed(await store().deleteTransferPair(c.req.param("id")), "transfer pair"),
  );

  app.post("/payback-links", async (c) => {
    const ids = parsePaybackLink(await readBody(c));
    if (!ids) return badRequest("body needs two different transaction ids, chargeId and paybackId");
    const ledger = store();
    const [charge, payback] = await Promise.all([
      ledger.transactionById(ids.chargeId),
      ledger.transactionById(ids.paybackId),
    ]);
    if (!charge || !payback) return notFound("transaction");
    const kind = charge.categoryId ? await ledger.categoryKind(charge.categoryId) : null;
    const problem = paybackProblem(charge, payback, kind);
    if (problem) return badRequest(problem);
    const copies = await ledger.copiesOf(ids.paybackId);
    const link = await ledger.createPaybackLink(ids.chargeId, ids.paybackId, copies);
    return Response.json(link, { status: 201 });
  });

  app.delete("/payback-links/:id", async (c) => {
    const ledger = store();
    const id = c.req.param("id");
    const { paybackLinks = [] } = await ledger.snapshot("0000-01-01", "9999-12-31");
    const shown = paybackLinks.find((l) => l.id === id);
    const copies = shown ? await ledger.copiesOf(shown.paybackId) : [];
    return removed(await ledger.deletePaybackLink(id, copies), "payback link");
  });

  const nameTaken = async (name: string) => (await store().tags()).some((t) => t.name === name);

  app.get("/tags", async (c) => c.json(await store().tags()));

  app.post("/tags", async (c) => {
    const parsed = parseTagName(await readBody(c));
    if ("error" in parsed) return badRequest(parsed.error);
    const { name } = parsed;
    if (await nameTaken(name)) return badRequest("tag name already exists");
    return Response.json(await store().createTag(name), { status: 201 });
  });

  app.patch("/tags/:id", async (c) => {
    const parsed = parseTagName(await readBody(c));
    if ("error" in parsed) return badRequest(parsed.error);
    const { name } = parsed;
    if (await nameTaken(name)) return badRequest("tag name already exists");
    return found(await store().updateTag(c.req.param("id"), name), "tag");
  });

  app.delete("/tags/:id", async (c) => removed(await store().deleteTag(c.req.param("id")), "tag"));

  app.put("/transactions/:id/tags", async (c) => {
    const tagIds = parseTagIds(await readBody(c));
    if (!tagIds) return badRequest("body needs tagIds");
    const known = new Set((await store().tags()).map((t) => t.id));
    if (!tagIds.every((id) => known.has(id))) return badRequest("tagIds must be existing tags");
    const id = c.req.param("id");
    const saved = await store().setTransactionTags(id, tagIds);
    return found(saved ? await store().transactionById(id) : null, "transaction");
  });

  app.get("/saved-filters", async (c) => c.json(await store().savedFilters()));

  app.post("/saved-filters", async (c) => {
    const input = parseNewSavedFilter(await readBody(c));
    if (!input) return badRequest("body needs a name and a valid query");
    return Response.json(await store().createSavedFilter(input), { status: 201 });
  });

  app.patch("/saved-filters/:id", async (c) => {
    const patch = parseSavedFilterPatch(await readBody(c));
    if (!patch) return badRequest("body must set a name or query");
    return found(await store().updateSavedFilter(c.req.param("id"), patch), "saved filter");
  });

  app.delete("/saved-filters/:id", async (c) =>
    removed(await store().deleteSavedFilter(c.req.param("id")), "saved filter"),
  );

  app.get("/budget-settings", async (c) => c.json(await store().budgetSettings()));

  app.put("/budget-settings", async (c) => {
    const settings = parseBudgetSettings(await readBody(c));
    if (!settings)
      return badRequest("body needs savingsTargetCents, offCategoryIds and sinkingFunds");
    const categoryIds = [
      ...settings.offCategoryIds,
      ...settings.sinkingFunds.map((f) => f.categoryId),
    ];
    const exists = await Promise.all(categoryIds.map((id) => store().categoryExists(id)));
    if (!exists.every(Boolean)) return badRequest("every category id must exist");
    return c.json(await store().saveBudgetSettings(settings));
  });

  app.put("/view-settings", async (c) => {
    const settings = parseViewSettings(await readBody(c));
    if (!settings) return badRequest("body needs spendingChart and compareTo");
    const { spendingChart, compareTo } = await store().savePreferences(settings);
    return c.json({ spendingChart, compareTo });
  });

  return app;
};
