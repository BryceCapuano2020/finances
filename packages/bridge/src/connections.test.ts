import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import { beforeEach, describe, expect, it } from "vitest";
import * as session from "./session.ts";

const edit = (name: string, input: object) => JSON.parse(session.edit(name, JSON.stringify(input)));
const held = () => JSON.parse(session.text());
const listed = () => JSON.parse(session.view("connections", '{"demo":true}'));
const account = () => listed().banks.flatMap((b: any) => b.accounts)[0];

beforeEach(() => {
  session.close();
  session.open(JSON.stringify(demoSnapshot()), DEMO_TODAY);
});

describe("connection edits", () => {
  it("removes a bank and takes it back when the send fails", () => {
    const made = edit("removeBank", { id: "item1", name: "Example Bank" });
    expect(made.label).toBe("Removed Example Bank");
    expect(made.requests).toEqual([{ method: "DELETE", path: "api/plaid/items/item1" }]);
    expect(listed().banks.map((b: any) => b.id)).not.toContain("item1");
    session.revert(made.token);
    expect(listed().banks.map((b: any) => b.id)).toContain("item1");
  });

  it("resumes a paused bank", () => {
    const made = edit("resumeBank", { id: "item8", at: `${DEMO_TODAY}T08:00:00Z` });
    expect(made.requests).toEqual([{ method: "POST", path: "api/plaid/items/item8/resume" }]);
    expect(made.reread).toBe(true);
  });

  it("settles a demo review with no request", () => {
    const made = edit("settleBank", { id: "item5", saved: false, at: `${DEMO_TODAY}T08:00:00Z` });
    expect(made.requests).toEqual([]);
    expect(listed().banks.map((b: any) => b.id)).not.toContain("item5");
  });

  it("merges duplicates and undoes by the change the server named", () => {
    const refs = [{ keepId: "plaid:t542", removeId: "monarch:t542" }];
    const made = edit("mergeDuplicates", { refs });
    expect(made.label).toBe("Merged 1 duplicate");
    expect(made.requests).toEqual([
      { method: "POST", path: "api/duplicates/merge", body: JSON.stringify({ pairs: refs }) },
    ]);
    session.confirm(made.token, ['{"changeId":"c9"}']);
    const undone = edit("undo", { token: made.token });
    expect(undone.requests).toEqual([{ method: "POST", path: "api/changes/c9/undo" }]);
    session.confirm(undone.token, ["{}"]);
    expect(held().bankEdits.merged).toEqual([]);
  });

  it("closes an account with Undo", () => {
    const { id } = account();
    const made = edit("closeAccount", { id });
    expect(made.label).toMatch(/closed$/);
    expect(made.requests).toEqual([
      { method: "PATCH", path: `api/accounts/${id}`, body: '{"closed":true}' },
    ]);
    expect(held().accounts.find((a: any) => a.id === id).closedOn).toBeUndefined();
    session.confirm(made.token, ['{"changeId":"c3"}']);
    expect(held().accounts.find((a: any) => a.id === id).closedOn).toBe(DEMO_TODAY);
    const undone = edit("undo", { token: made.token });
    expect(undone.requests).toEqual([{ method: "POST", path: "api/changes/c3/undo" }]);
    session.confirm(undone.token, ["{}"]);
    expect(held().accounts.find((a: any) => a.id === id).closedOn).toBeUndefined();
  });

  it("keeps an account by statement", () => {
    const { id } = account();
    const made = edit("keepByStatement", { id });
    expect(made.requests).toEqual([
      { method: "PATCH", path: `api/accounts/${id}`, body: '{"source":"manual"}' },
    ]);
    expect(account().byStatement).toBe(true);
  });

  it("keeps removed banks and merged pairs hidden after a reread, not resumed ones", () => {
    const removed = edit("removeBank", { id: "item1", name: "Example Bank" });
    const merged = edit("mergeDuplicates", {
      refs: [{ keepId: "plaid:t542", removeId: "monarch:t542" }],
    });
    const resumed = edit("resumeBank", { id: "item8", at: `${DEMO_TODAY}T08:00:00Z` });
    for (const made of [removed, merged, resumed]) session.confirm(made.token, []);
    session.open(JSON.stringify(demoSnapshot()), DEMO_TODAY);
    expect(held().bankEdits).toEqual({ removed: ["item1"], merged: ["monarch:t542"] });
  });

  it("lets the server say which pairs are merged once a live reread lands", () => {
    const merged = edit("mergeDuplicates", {
      refs: [{ keepId: "plaid:t542", removeId: "monarch:t542" }],
    });
    const removed = edit("removeBank", { id: "item1", name: "Example Bank" });
    for (const made of [merged, removed]) session.confirm(made.token, []);
    const { mark } = JSON.parse(session.mark());
    session.open(JSON.stringify(demoSnapshot()), DEMO_TODAY, mark);
    expect(held().bankEdits).toEqual({ removed: ["item1"] });
  });
});
