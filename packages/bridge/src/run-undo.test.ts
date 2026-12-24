import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import { beforeEach, describe, expect, it } from "vitest";
import * as session from "./session.ts";

const path = "api/plaid/runs/run-1/undo";

const answered = (status: number, body: object) =>
  JSON.parse(
    session.view(
      "runUndo",
      JSON.stringify({
        status,
        body: JSON.stringify(body),
        message: (body as { error?: string }).error ?? `The server answered ${status}`,
        done: "Undid sync for Example Bank",
        path,
      }),
    ),
  );

const refusal = { error: "Edited after the sync: 2 edits", edits: 2, droppable: true };

beforeEach(() => {
  session.close();
  session.open(JSON.stringify(demoSnapshot()), DEMO_TODAY);
});

describe("an undo the server refuses over edits", () => {
  it("asks with the count and toasts nothing, so cancelling sends nothing", () => {
    expect(answered(409, refusal)).toMatchObject({
      ok: false,
      toast: null,
      asking: "2 edits would be lost",
      blockers: [],
      more: null,
    });
    expect(answered(409, { ...refusal, edits: 1 }).asking).toBe("1 edit would be lost");
  });

  it("offers one request that drops the count shown", () => {
    expect(answered(409, refusal).confirm).toEqual({ path, body: '{"dropEdits":2}' });
  });

  it("lists what is in the way and offers nothing to force", () => {
    const shown = answered(409, {
      ...refusal,
      droppable: false,
      blockers: [
        { type: "transaction", id: "t1", name: "Corner Market", date: "2026-12-09" },
        { type: "filter", name: "Filter Food", date: "" },
      ],
      more: 3,
    });
    expect(shown.confirm).toBeNull();
    expect(shown.asking).toBeNull();
    expect(shown.blockers).toEqual([
      { type: "transaction", id: "t1", text: "Corner Market Dec 9" },
      { type: "filter", id: null, text: "Filter Food" },
    ]);
    expect(shown.more).toBe("3 more");
  });

  it.each([
    [409, { error: "A sync is running" }],
    [409, { error: "Undo the newest run first" }],
    [500, { error: "boom" }],
  ])("only says why after %i %j", (status, body) => {
    expect(answered(status, body)).toMatchObject({
      ok: false,
      toast: body.error,
      asking: null,
      confirm: null,
      blockers: [],
    });
  });

  it("says what a forced undo dropped and skipped", () => {
    expect(answered(200, { ok: true, dropped: 2, skipped: [{}] })).toMatchObject({
      ok: true,
      toast: "Undid sync for Example Bank, dropped 2 edits, 1 skipped, changed since",
      skipped: 1,
      asking: null,
      confirm: null,
    });
    expect(answered(200, { ok: true, dropped: 1 }).toast).toBe(
      "Undid sync for Example Bank, dropped 1 edit",
    );
  });
});
