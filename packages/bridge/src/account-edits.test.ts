import { beforeEach, describe, expect, test } from "vitest";
import { account, household } from "./household.ts";
import * as session from "./session.ts";

const TODAY = "2030-01-15";
const json = (text: string) => JSON.parse(text);
const edit = (name: string, input: object) => json(session.edit(name, JSON.stringify(input)));
const held = () => json(session.text()).accounts[0];
const shown = () =>
  json(session.view("wealth", JSON.stringify({ showHidden: true }))).groups.flatMap(
    (g: { rows: object[] }) => g.rows,
  )[0];
const sent = (made: { requests: { method: string; path: string; body?: string }[] }) =>
  made.requests.map((r) => [r.method, r.path, r.body === undefined ? null : json(r.body)]);
const path = (id: string) => `api/accounts/${id}`;
let id = "";

beforeEach(() => {
  session.close();
  const first = account("a1", { name: "Checking" });
  id = first.id;
  session.open(JSON.stringify(household({ accounts: [first] })), TODAY);
});

describe("account edits", () => {
  test("renames at once, sends the trimmed name and takes it back", () => {
    const made = edit("renameAccount", { id, name: "  Bills  " });
    expect(sent(made)).toEqual([["PATCH", path(id), { userName: "Bills" }]]);
    expect(made.label).toBe("Renamed");
    expect(shown().name).toContain("Bills");
    session.confirm(made.token, []);
    const back = edit("undo", { token: made.token });
    expect(sent(back)).toEqual([["PATCH", path(id), { userName: null }]]);
    session.confirm(back.token, []);
    expect(held().userName).toBeUndefined();
  });

  test("leaves a later name alone when an older rename is undone", () => {
    const first = edit("renameAccount", { id, name: "Bills" });
    session.confirm(first.token, []);
    session.confirm(edit("renameAccount", { id, name: "Rent" }).token, []);
    expect(sent(edit("undo", { token: first.token }))).toEqual([]);
    expect(held().userName).toBe("Rent");
  });

  test("sends nothing for an unchanged name and clears an empty one", () => {
    expect(sent(edit("renameAccount", { id, name: shown().name }))).toEqual([]);
    session.confirm(edit("renameAccount", { id, name: "Bills" }).token, []);
    expect(sent(edit("renameAccount", { id, name: "   " }))).toEqual([
      ["PATCH", path(id), { userName: null }],
    ]);
  });

  test("reverts a refused rename", () => {
    const made = edit("renameAccount", { id, name: "Bills" });
    session.revert(made.token);
    expect(shown().name).not.toContain("Bills");
  });

  test("hides with Undo and shows without it", () => {
    const made = edit("hideAccount", { id, hidden: true });
    expect(made.label).toBe("Checking hidden");
    expect(sent(made)).toEqual([["PATCH", path(id), { hidden: true }]]);
    expect(shown().hidden).toBe(true);
    session.confirm(made.token, []);
    const back = edit("undo", { token: made.token });
    expect(sent(back)).toEqual([["PATCH", path(id), { hidden: false }]]);
    expect(shown().hidden).toBe(false);
    expect(edit("hideAccount", { id, hidden: false }).label).toBeNull();
  });

  test("closes an account and undoes it by the change id", () => {
    const made = edit("closeAccount", { id });
    expect(sent(made)).toEqual([["PATCH", path(id), { closed: true }]]);
    expect(made.label).toBe("Checking closed");
    expect(held().closedOn).toBeUndefined();
    session.confirm(made.token, ['{"changeId":"ch1"}']);
    expect(held().closedOn).toBe(TODAY);
    const back = edit("undo", { token: made.token });
    expect(sent(back)).toEqual([["POST", "api/changes/ch1/undo", null]]);
    session.confirm(back.token, []);
    expect(held().closedOn).toBeUndefined();
  });

  describe("closing an imported account by hand", () => {
    const whole = () => account("a1", { name: "Old", source: "monarch", balanceCents: 2_000_000 });
    const part = () =>
      account("a2", { name: "New", partOf: id, partCents: 100_000, partOn: "2030-01-01" });
    const worth = () =>
      json(session.view("accountClose", JSON.stringify({ id }))).closing?.figures[0].value;
    const closed = () =>
      json(session.view("account", JSON.stringify({ id, demo: true }))).account.closed;

    beforeEach(() => {
      session.close();
      session.open(JSON.stringify(household({ accounts: [whole(), part()] })), TODAY);
    });

    test("changes no figure until the server takes it, then undoes the same way", () => {
      const before = worth();
      const made = edit("closeImported", { id });
      expect(sent(made)).toEqual([["PATCH", path(id), { closed: true }]]);
      expect(made.label).toBe("Old closed");
      expect([worth(), closed()]).toEqual([before, null]);
      session.confirm(made.token, ['{"changeId":"ch1"}']);
      expect(closed()).not.toBeNull();
      const back = edit("undo", { token: made.token });
      expect(sent(back)).toEqual([["POST", "api/changes/ch1/undo", null]]);
      expect(closed()).not.toBeNull();
      session.confirm(back.token, ["{}"]);
      expect([worth(), closed()]).toEqual([before, null]);
    });

    test("a refusal leaves everything as it was", () => {
      const before = worth();
      session.revert(edit("closeImported", { id }).token);
      expect([worth(), closed()]).toEqual([before, null]);
    });

    test("closes and reopens in demo, where nothing is sent", () => {
      const made = edit("closeImported", { id });
      session.confirm(made.token, []);
      expect(closed()).not.toBeNull();
      session.confirm(edit("undo", { token: made.token }).token, []);
      expect(closed()).toBeNull();
    });

    test("has no Undo to run when the server says it was closed already", () => {
      const made = edit("closeImported", { id });
      session.confirm(made.token, ["{}"]);
      const back = edit("undo", { token: made.token });
      expect(sent(back)).toEqual([]);
      session.confirm(back.token, []);
      expect(closed()).not.toBeNull();
    });

    test("refuses an account that may no longer be closed", () => {
      session.confirm(edit("closeImported", { id }).token, ['{"changeId":"ch1"}']);
      expect(edit("closeImported", { id }).error).toBeDefined();
    });
  });

  test("keeps by statement and stores the chart switch", () => {
    expect(sent(edit("keepByStatement", { id }))).toEqual([
      ["PATCH", path(id), { source: "manual" }],
    ]);
    expect(sent(edit("backfill", { on: false }))).toEqual([
      ["PATCH", "api/preferences", { netWorthBackfill: false }],
    ]);
    expect(json(session.view("wealth", "{}")).backfill).toEqual({ on: false });
  });

  test("undoes a history entry on the server and reads again", () => {
    const made = edit("undoChange", { id: "ch 9" });
    expect(sent(made)).toEqual([["POST", "api/changes/ch%209/undo", null]]);
    expect(made.reread).toBe(true);
  });
});
