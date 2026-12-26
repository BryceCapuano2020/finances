import { activityEntries, type ChangeBatch } from "@finances/core";
import { views } from "@finances/views";
import { demoBanks } from "@finances/views/activity/demo";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type Household, households } from "./households.ts";
import { tokens } from "./html.ts";

let demoChanges: typeof import("../../fixtureChanges.ts").demoChanges;
let dayLabel: typeof import("../../lib/activity.ts").dayLabel;
let entriesByDay: typeof import("../../lib/activity.ts").entriesByDay;
let isRunBatch: typeof import("../../lib/activity.ts").isRunBatch;
let nameLookup: typeof import("../../lib/activity.ts").nameLookup;
let shownBatches: typeof import("../../lib/activity.ts").shownBatches;
let setShowCents: typeof import("../../lib/format.ts").setShowCents;
let newestRunIds: typeof import("../../lib/syncRuns.ts").newestRunIds;
let runView: typeof import("../../lib/syncRuns.ts").runView;
let BatchRow: typeof import("../../screens/activity/BatchRow.tsx").BatchRow;
let GroupRow: typeof import("../../screens/activity/GroupRow.tsx").GroupRow;
let RunRow: typeof import("../../screens/activity/RunRow.tsx").RunRow;

beforeAll(async () => {
  vi.resetModules();
  ({ demoChanges } = await import("../../fixtureChanges.ts"));
  ({ dayLabel, entriesByDay, isRunBatch, nameLookup, shownBatches } = await import(
    "../../lib/activity.ts"
  ));
  ({ setShowCents } = await import("../../lib/format.ts"));
  ({ newestRunIds, runView } = await import("../../lib/syncRuns.ts"));
  ({ BatchRow } = await import("../../screens/activity/BatchRow.tsx"));
  ({ GroupRow } = await import("../../screens/activity/GroupRow.tsx"));
  ({ RunRow } = await import("../../screens/activity/RunRow.tsx"));
});

afterAll(() => {
  setShowCents(false);
  vi.resetModules();
});

type Shown = Record<string, any>;

const changesFor = ({ snapshot }: Household): ChangeBatch[] =>
  snapshot.transactions.slice(0, 8).map((t, i) => ({
    id: `h${i}`,
    at: `2026-12-0${8 - i}T12:00:00Z`,
    actor: { kind: "user" },
    rows: [
      {
        entity: "transaction",
        entityId: t.id,
        field: "category_id",
        before: null,
        after: t.categoryId ?? "gone",
        label: t.merchant,
        date: t.date,
        amountCents: t.amountCents,
      },
    ],
  }));

const present = (...list: unknown[]): string[] =>
  list.filter((t) => t !== null && t !== undefined && t !== "").map(String);

const noop = () => {};

const webRows = (house: Household, batches: ChangeBatch[]) => {
  const nameOf = nameLookup(house.snapshot.categories, house.snapshot.tags);
  const visible = shownBatches(batches);
  const bankOf = (id: string) => demoBanks.find((b) => b.itemId === id)?.institutionName;
  const runs = new Map(
    visible.filter(isRunBatch).map((b) => {
      const id = b.sessionId ?? "";
      const own = batches.filter((x) => x.sessionId === id && isRunBatch(x));
      return [id, runView(id, own, batches, bankOf)] as const;
    }),
  );
  const newest = newestRunIds([...runs.values()]);
  const batchHtml = (batch: ChangeBatch) =>
    renderToString(
      <BatchRow
        batch={batch}
        batches={batches}
        nameOf={nameOf}
        busy={false}
        onUndo={noop}
        onRedo={noop}
      />,
    );
  return entriesByDay(activityEntries(visible)).map((day) => ({
    title: dayLabel(day.date),
    rows: day.entries.flatMap((entry) => {
      if (entry.kind === "batch") return [batchHtml(entry.batch)];
      if (entry.kind === "session") return entry.batches.map(batchHtml);
      if (entry.kind === "group")
        return [
          renderToString(
            <GroupRow
              group={entry.group}
              nameOf={nameOf}
              busy={false}
              onUndo={noop}
              onRedo={noop}
            />,
          ),
        ];
      const run = runs.get(entry.sessionId);
      return run
        ? [
            renderToString(
              <RunRow
                run={run}
                canUndo={newest.has(run.id)}
                busy={false}
                onAsk={() => Promise.resolve(null)}
                onUndo={() => Promise.resolve()}
                refused={null}
                onDismiss={noop}
              />,
            ),
          ]
        : [];
    }),
  }));
};

const rowTokens = (row: Shown): string[] =>
  present(
    row.title,
    row.field,
    row.from,
    row.to,
    row.chip,
    ...row.pills,
    row.amount?.text,
    row.total,
    row.count,
    row.undo?.label,
    row.redo?.label,
  );

const compare = (house: Household, batches: ChangeBatch[], params: Shown) => {
  setShowCents(house.snapshot.preferences?.showCents === true);
  const shown = views.activity?.({ snapshot: house.snapshot, today: house.today }, params) as Shown;
  const web = webRows(house, batches);
  expect(shown.days.map((d: Shown) => d.title)).toEqual(web.map((d) => d.title));
  shown.days.forEach((day: Shown, i: number) => {
    const rows = day.rows.flatMap((r: Shown) => (r.kind === "session" ? r.rows : [r]));
    expect(rows).toHaveLength(web[i]?.rows.length ?? 0);
    rows.forEach((row: Shown, j: number) => {
      const words = tokens(web[i]?.rows[j] ?? "");
      for (const word of rowTokens(row)) expect(words).toContain(word);
    });
  });
};

describe("activity parity with web", () => {
  it("shows web's rows for the demo change log", () => {
    const [demo] = households(0);
    compare(demo as Household, demoChanges(), { demo: true });
  });

  it("shows web's rows for generated households", () => {
    for (const house of households().slice(1)) {
      const batches = changesFor(house);
      compare(house, batches, { pages: [JSON.stringify({ batches, next: null })] });
    }
  });
});
