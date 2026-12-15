import { freshRows, importStatement } from "@finances/core";
import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import { badRequest } from "./ledger-respond.ts";

type Body = { account?: unknown; start?: unknown; end?: unknown; rows?: unknown };

export const ledgerStatementRoutes = (store: () => OverridableLedger) => {
  const app = new Hono();

  app.post("/statements/import", async (c) => {
    const body = (await c.req.json().catch(() => null)) as Body | null;
    if (
      typeof body?.account !== "string" ||
      typeof body.start !== "string" ||
      typeof body.end !== "string"
    )
      return badRequest("body needs account, start, end, opening_cents, closing_cents and rows");
    const ledger = store();
    const input = {
      ...body,
      import_id: `import:${crypto.randomUUID()}`,
      existing: await ledger.statementRows(body.account, body.start, body.end),
      newest_balance_date: await ledger.newestBalanceDate(body.account),
    };
    const outcome = await ledger.run(importStatement, input, {
      dryRun: c.req.query("dryRun") === "1",
    });
    if (!outcome.ok) return badRequest(outcome.message);
    const parsed = importStatement.parse(input);
    if (!parsed.ok) return badRequest(parsed.error);
    const added = freshRows(parsed.value.rows, parsed.value.existing).length;
    return c.json({
      added,
      skipped: parsed.value.rows.length - added,
      changeId: outcome.plan.changeId,
    });
  });

  return app;
};
