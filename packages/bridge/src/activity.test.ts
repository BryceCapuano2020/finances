import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import { beforeEach, describe, expect, test } from "vitest";
import * as session from "./session.ts";

const view = (name: string, params: object) =>
  JSON.parse(session.view(name, JSON.stringify(params)));

beforeEach(() => {
  session.close();
  session.open(JSON.stringify(demoSnapshot()), DEMO_TODAY);
});

describe("activity through the bridge", () => {
  test("reads served pages with the names from the held snapshot", () => {
    const batch = {
      id: "b1",
      at: "2030-01-02T10:00:00Z",
      actor: { kind: "user" },
      rows: [
        {
          entity: "transaction",
          entityId: "t1",
          field: "category_id",
          before: null,
          after: "groceries",
          label: "Corner Market",
        },
      ],
    };
    const shown = view("activity", {
      demo: false,
      pages: [JSON.stringify({ batches: [batch], next: null })],
    });
    expect(shown.days[0].rows[0]).toMatchObject({
      from: "Uncategorized",
      to: "Groceries",
      undo: { path: "api/changes/b1/undo", body: null },
    });
  });

  test("replays a demo undo without touching the held snapshot", () => {
    const before = session.text();
    const first = view("activity", { demo: true }).days[0].rows[0];
    expect(view("activityResult", { demo: true, ops: [first.undo.op] }).ok).toBe(true);
    expect(session.text()).toBe(before);
  });
});
