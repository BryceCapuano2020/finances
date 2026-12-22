import { describe, expect, it } from "vitest";
import { decideScheduleEntry, deleteScheduleEntry, saveScheduleEntry } from "./schedule.ts";
import { scheduleRecord } from "./schedule-row.ts";
import type { Command } from "./types.ts";

const NOW = "2030-02-01T12:00:00Z";
const TODAY = "2030-02-01";

const stored = (over: Record<string, unknown> = {}) =>
  scheduleRecord(
    {
      id: "e1",
      kind: "bill",
      name: "City Power",
      payees: ["City Power"],
      categoryId: null,
      accountId: "a1",
      amountCents: -9_000,
      amountVaries: false,
      amountFrom: null,
      cadence: { every: "month", interval: 1, day: 5 },
      anchor: "2030-01-05",
      endsOn: null,
      state: "confirmed",
      strength: null,
      dismissedEdits: [],
      ...over,
    },
    NOW,
  );

const run = <I>(command: Command<I>, raw: unknown, rows: (object | null)[]) => {
  const parsed = command.parse(raw);
  if (!parsed.ok) return { ok: false as const, code: "invalid_input", message: parsed.error };
  return command.plan(rows as never, parsed.value, NOW);
};

const fresh = {
  id: "manual:1",
  create: true,
  kind: "bill",
  name: "City Power",
  amountCents: -9_000,
  cadence: { every: "month", interval: 1, day: 5 },
  anchor: "2030-01-05",
};

const valuesOf = (planned: ReturnType<typeof run>, row: object = {}) => {
  if (!planned.ok) throw new Error(planned.message);
  return planned.plan.ops.map((op) =>
    op.kind === "delete" ? null : ({ ...row, ...op.values } as Record<string, unknown>),
  );
};

describe("saveScheduleEntry", () => {
  it("creates a confirmed entry with the defaults", () => {
    const [values] = valuesOf(run(saveScheduleEntry, { entries: [fresh] }, [null]));
    expect(values).toMatchObject({
      payees_json: '["City Power"]',
      category_id: null,
      account_id: null,
      amount_varies: 0,
      ends_on: null,
      state: "confirmed",
      strength: null,
    });
  });

  it.each([
    [{ amountCents: 9_000 }, "amountCents"],
    [{ amountCents: 0 }, "amountCents"],
    [{ kind: "paycheck" }, "amountCents"],
    [{ amountCents: -90.5 }, "amountCents"],
    [{ kind: "loan" }, "kind"],
    [{ name: "   " }, "name"],
    [{ anchor: "2030-02-30" }, "anchor"],
    [{ endsOn: "2030-01-04" }, "endsOn"],
    [{ payees: [] }, "payees"],
    [{ payees: ["###"] }, "payees"],
    [{ cadence: { every: "month", interval: 5, day: 1 } }, "cadence"],
    [{ cadence: { every: "month", interval: 1, day: 32 } }, "cadence"],
    [{ cadence: { every: "half-month", days: [1, 1] } }, "cadence"],
    [{ cadence: { every: "week", interval: 3 } }, "cadence"],
    [{ cadence: { every: "week", interval: 1, day: 2 } }, "cadence"],
    [{ cadence: null }, "cadence"],
    [{ state: "suggested" }, "state"],
    [{ strength: "strong" }, "strength"],
  ])("refuses %j and names the field", (over, field) => {
    const outcome = run(saveScheduleEntry, { entries: [{ ...fresh, ...over }] }, [null]);
    expect(outcome).toMatchObject({ ok: false, code: "invalid_input" });
    expect(!outcome.ok && outcome.message).toContain(field);
  });

  it.each(["kind", "name", "amountCents", "cadence", "anchor"])("needs %s to create", (field) => {
    const outcome = run(saveScheduleEntry, { entries: [{ ...fresh, [field]: undefined }] }, [null]);
    expect(!outcome.ok && outcome.message).toContain(field);
  });

  it("writes nothing when one item in a list is bad", () => {
    const bad = { ...fresh, id: "manual:2", amountCents: 5 };
    expect(run(saveScheduleEntry, { entries: [fresh, bad] }, [null, null]).ok).toBe(false);
  });

  it("refuses more than 100 items and the same id twice", () => {
    const many = Array.from({ length: 101 }, (_, i) => ({ ...fresh, id: `manual:${i}` }));
    expect(saveScheduleEntry.parse({ entries: many }).ok).toBe(false);
    expect(saveScheduleEntry.parse({ entries: [fresh, fresh] }).ok).toBe(false);
    expect(saveScheduleEntry.parse({ entries: [] }).ok).toBe(false);
  });

  it("answers not found for an unknown id", () => {
    const edit = { id: "gone", create: false, name: "x" };
    expect(run(saveScheduleEntry, { entries: [edit] }, [null])).toMatchObject({
      code: "not_found",
    });
  });

  it("confirms what it edits and keeps the other fields", () => {
    const current = stored({ state: "suggested", strength: "weak" });
    const [values] = valuesOf(
      run(saveScheduleEntry, { entries: [{ id: "e1", create: false, name: "Power" }] }, [current]),
      current,
    );
    expect(values).toMatchObject({
      name: "Power",
      state: "confirmed",
      strength: null,
      amount_cents: -9_000,
      payees_json: '["City Power"]',
    });
  });

  it("checks the sign against the kind it ends up with", () => {
    const edit = { id: "e1", create: false, kind: "paycheck" };
    expect(run(saveScheduleEntry, { entries: [edit] }, [stored()]).ok).toBe(false);
  });

  it("removes the suggestions that a new entry covers", () => {
    const same = stored({ id: "s1", state: "suggested", payees: ["CITY POWER, INC"] });
    const otherKind = stored({
      id: "s2",
      state: "suggested",
      kind: "subscription",
      amountCents: -1_000,
    });
    const confirmed = stored({ id: "s3" });
    const planned = run(
      saveScheduleEntry,
      { entries: [fresh], suggestionIds: ["s1", "s2", "s3"] },
      [null, same, otherKind, confirmed],
    );
    expect(planned.ok && planned.plan.ops.filter((op) => op.kind === "delete")).toEqual([
      { kind: "delete", table: "schedule_entries", key: { id: "s1" } },
    ]);
  });

  it("names the accounts before and after", () => {
    const raw = { entries: [{ id: "e1", create: false, accountId: "a2" }] };
    const parsed = saveScheduleEntry.parse(raw);
    if (!parsed.ok) throw new Error(parsed.error);
    const rows = [stored(), { id: "a2" }];
    expect(saveScheduleEntry.accounts?.(rows as never, parsed.value)).toEqual(["a1", "a2"]);
  });
});

describe("decideScheduleEntry", () => {
  const decide = (decision: object, current: object | null = stored()) =>
    run(decideScheduleEntry, { decisions: [{ id: "e1", ...decision }], today: TODAY }, [current]);

  it("confirms, clearing an end", () => {
    const [values] = valuesOf(
      decide({ decision: "confirm" }, stored({ state: "suggested", endsOn: "2030-01-31" })),
    );
    expect(values).toMatchObject({ state: "confirmed", ends_on: null });
  });

  it("dismisses", () => {
    expect(valuesOf(decide({ decision: "dismiss" }))[0]).toMatchObject({ state: "dismissed" });
  });

  it("ends today unless a day is given, and keeps an ended suggestion out of sync", () => {
    expect(valuesOf(decide({ decision: "end" }))[0]).toMatchObject({ ends_on: TODAY });
    const [values] = valuesOf(
      decide({ decision: "end", endsOn: "2030-01-05" }, stored({ state: "suggested" })),
    );
    expect(values).toMatchObject({ ends_on: "2030-01-05", state: "confirmed" });
  });

  it("ends on its first date an entry whose first date is still to come", () => {
    const [values] = valuesOf(decide({ decision: "end" }, stored({ anchor: "2030-03-05" })));
    expect(values).toMatchObject({ ends_on: "2030-03-05" });
  });

  it.each([
    [{ decision: "end", endsOn: "2030-01-04" }, "endsOn"],
    [{ decision: "confirm", endsOn: "2030-01-06" }, "endsOn"],
    [{ decision: "drop" }, "decision"],
  ])("refuses %j", (decision, field) => {
    const outcome = decide(decision);
    expect(!outcome.ok && outcome.message).toContain(field);
  });

  it("answers not found for an unknown id", () => {
    expect(decide({ decision: "confirm" }, null)).toMatchObject({ code: "not_found" });
  });
});

describe("deleteScheduleEntry", () => {
  it("deletes any state, and nothing when one id is unknown", () => {
    const state = stored({ state: "dismissed" });
    expect(run(deleteScheduleEntry, { ids: ["e1"] }, [state]).ok).toBe(true);
    expect(run(deleteScheduleEntry, { ids: ["e1", "no"] }, [state, null])).toMatchObject({
      code: "not_found",
    });
  });
});

describe("dismissing a proposed edit", () => {
  const decide = (fields: object, row = stored()) =>
    run(
      decideScheduleEntry,
      { decisions: [{ id: "e1", decision: "dismiss-edit", ...fields }], today: TODAY },
      [row],
    );
  const kept = (planned: ReturnType<typeof run>, row: object) =>
    JSON.parse(valuesOf(planned, row)[0]?.dismissed_edits_json as string);

  it("remembers it and changes nothing else, so a suggestion stays one", () => {
    const row = stored({ state: "suggested", strength: "strong" });
    const planned = decide({ reason: "amount", value: -9_900 }, row);
    expect(kept(planned, row)).toEqual([{ reason: "amount", value: -9_900 }]);
    expect(valuesOf(planned, row)[0]).toMatchObject({
      state: "suggested",
      strength: "strong",
      ends_on: null,
      amount_cents: -9_000,
    });
  });

  it("adds to the ones before, once each, with the payee normalized", () => {
    const before = stored({ dismissedEdits: [{ reason: "payee", value: "power" }] });
    expect(kept(decide({ reason: "payee", value: "SQ *Power Co" }, before), before)).toEqual([
      { reason: "payee", value: "power" },
    ]);
    expect(kept(decide({ reason: "ended", value: "2030-01-05" }, before), before)).toHaveLength(2);
  });

  it.each([
    {},
    { reason: "amount" },
    { value: -9_900 },
    { reason: "amount", value: "-9900" },
    { reason: "amount", value: 0.5 },
    { reason: "ended", value: "2030-02-30" },
    { reason: "payee", value: "###" },
    { reason: "price", value: 1 },
  ])("refuses %j", (fields) => {
    expect(decide(fields)).toMatchObject({ ok: false });
  });

  it("takes reason and value with no other decision", () => {
    const fields = { decision: "confirm", reason: "amount", value: -1 };
    expect(decide(fields)).toMatchObject({ ok: false });
  });
});
