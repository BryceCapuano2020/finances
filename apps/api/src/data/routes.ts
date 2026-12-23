import { todayIso } from "@finances/core";
import { Hono } from "hono";
import type { Env } from "../env.ts";
import { csvExport } from "./csv.ts";
import { jsonExport } from "./json.ts";

const NO_STORE = { "cache-control": "no-store" };

const attachment = (
  body: ReadableStream<Uint8Array> | string,
  type: "application/json" | "text/csv",
  filename: string,
) =>
  new Response(body, {
    headers: {
      ...NO_STORE,
      "content-type": `${type}; charset=utf-8`,
      "content-disposition": `attachment; filename="${filename}"`,
    },
  });

export const dataRoutes = () => {
  const app = new Hono<{ Bindings: Env }>();

  app.onError((error) => {
    console.error(error);
    return Response.json({ error: "internal error" }, { status: 500, headers: NO_STORE });
  });

  app.get("/export.json", (c) => {
    const now = new Date();
    return attachment(
      jsonExport(c.env.DB, now.toISOString()),
      "application/json",
      `ingot-export-${todayIso(now, c.env.APP_TIME_ZONE)}.json`,
    );
  });

  app.get("/transactions.csv", async (c) =>
    attachment(
      await csvExport(c.env.DB),
      "text/csv",
      `ingot-transactions-${todayIso(new Date(), c.env.APP_TIME_ZONE)}.csv`,
    ),
  );

  return app;
};
