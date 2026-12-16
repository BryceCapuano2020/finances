import type { ChangeBatch, ChangeRow } from "@finances/core";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { sessionPending } from "../../lib/activity.ts";
import { BatchRow } from "./BatchRow.tsx";

// Goals were scrapped on 2026-12-15. A goal change row stays as plain text.
const row = (entity: ChangeRow["entity"]): ChangeRow => ({
  entity,
  entityId: "x1",
  field: "name",
  before: "Trip",
  after: "Trip fund",
  label: "Trip fund",
});

const batch = (entity: ChangeRow["entity"], over: Partial<ChangeBatch> = {}): ChangeBatch => ({
  id: "b1",
  at: "2030-12-01T09:00:00Z",
  actor: { kind: "user" },
  rows: [row(entity)],
  ...over,
});

const html = (b: ChangeBatch) =>
  renderToString(
    <ul>
      <BatchRow batch={b} batches={[b]} nameOf={() => undefined} busy={false} onUndo={() => {}} />
    </ul>,
  );

describe("a goal entry in Activity", () => {
  it("renders as text with no link and no Undo", () => {
    const out = html(batch("goal"));
    expect(out).toContain("Goal Trip fund");
    expect(out).not.toContain("<a ");
    expect(out).not.toContain("href=");
    expect(out).not.toMatch(/>Undo</);
    expect(out).not.toContain('aria-label="Undo');
  });

  it("keeps Undo on an entry for a live object", () => {
    expect(html(batch("category"))).toMatch(/>Undo</);
  });

  it("leaves a goal entry out of an agent session's undo", () => {
    expect(sessionPending([batch("goal", { sessionId: "s1" })])).toEqual([]);
    expect(sessionPending([batch("category", { sessionId: "s1" })])).toHaveLength(1);
  });
});
