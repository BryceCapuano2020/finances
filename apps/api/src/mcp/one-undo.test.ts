import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeInsight } from "../../test/builders.ts";
import { assistant } from "../../test/mcp/bank.ts";
import { screenWorld, TODAY } from "../../test/mcp/screen.ts";

const world = async () => {
  const w = await screenWorld();
  await w.ledger.saveInsights([makeInsight({ key: "one" }), makeInsight({ key: "two" })]);
  const call = assistant(w.db, { DB: w.db } as never, {} as never, new Date(`${TODAY}T12:00:00Z`));
  const batches = async () =>
    (await w.db.prepare("SELECT COUNT(*) n FROM change_batches").first<{ n: number }>())?.n ?? 0;
  const done = async (name: string, args: object) => {
    const out = await call(name, { ...args, dry_run: false });
    expect(out.ok, JSON.stringify(out)).toBe(true);
    return out.value;
  };
  const app = async () => ({
    preferences: await w.get("/api/preferences"),
    insights: (await w.get<{ key: string }[]>("/api/insights")).map((i) => i.key).sort(),
  });
  return { ...w, call, batches, done, app };
};

describe.each([
  [
    "set_preferences",
    { values: { showCents: true, netWorthBackfill: true } },
    (now: any) => expect(JSON.stringify(now.preferences)).toContain("true"),
  ],
  ["decide", { insight: { key: "one" } }, (now: any) => expect(now.insights).toEqual(["two"])],
])("%s", (name, args, applied) => {
  it("writes one change batch and one undo_change restores what the app reads", async () => {
    const w = await world();
    const before = await w.app();
    const batches = await w.batches();
    const out = await w.done(name, args);
    const after = await w.app();
    expect(after).not.toEqual(before);
    applied(after);
    expect(await w.batches()).toBe(batches + 1);
    expect(out.change_id).toBeTruthy();
    await w.done("undo_change", { change_id: out.change_id });
    expect(await w.app()).toEqual(before);
  });
});
