import { arg as s } from "@finances/core";
import { readTool } from "./tool.ts";

const NOT_CONFIGURED = "Metrics are not configured on this server.";

const row = s.obj({
  name: s.str(),
  count: s.int(0),
  p50_ms: s.num(),
  p95_ms: s.num(),
  avg_rows_read: s.opt(s.num()),
  avg_queries: s.opt(s.num()),
});

export const getPerformance = readTool({
  name: "get_performance",
  title: "App performance",
  description:
    "Slowest app actions (default) or API routes by p95 milliseconds. Holds no ledger data.",
  input: s.obj({
    kind: s.opt(s.oneOf(["actions", "routes"])),
    days: s.opt(s.int(1, 30)),
  }),
  output: s.obj({
    status: s.oneOf(["ok", "not_configured", "unavailable"]),
    kind: s.str(),
    days: s.int(1, 30),
    message: s.opt(s.str()),
    rows: s.arr(row),
  }),
  async run(input, ctx) {
    const days = input.days ?? 7;
    const kind = input.kind ?? "actions";
    const base = { kind, days };
    if (!ctx.performance)
      return { ...base, status: "not_configured" as const, message: NOT_CONFIGURED, rows: [] };
    const report = await ctx.performance(kind, days);
    return report.status === "ok"
      ? { ...base, status: "ok" as const, rows: report.rows }
      : { ...base, status: "unavailable" as const, message: report.message, rows: [] };
  },
});
