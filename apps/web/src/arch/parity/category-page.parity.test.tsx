import { addMonths, monthOf, type Snapshot, windowed } from "@finances/core";
import { views } from "@finances/views";
import { presentAccounts } from "@finances/views/present-accounts";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type Household, households } from "./households.ts";
import { attributes, element, section, tokens } from "./html.ts";
import { dataFor, stubbedWindow } from "./object-web.ts";

let month: string | null = null;
let read: Snapshot | "failed" | undefined;
let CategoryObject: typeof import("../../screens/objects/CategoryObject.tsx").CategoryObject;
let DataContext: typeof import("../../data.tsx").DataContext;
let setShowCents: typeof import("../../lib/format.ts").setShowCents;

beforeAll(async () => {
  vi.stubGlobal("window", stubbedWindow());
  vi.resetModules();
  vi.doMock("../../router.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../router.ts")>()),
    useLocation: () => ({ path: "/", params: new URLSearchParams(month ? { month } : {}) }),
  }));
  vi.doMock("../../hooks/useLongerSnapshot.ts", () => ({
    useLongerSnapshot: (wanted: boolean) => ({
      longer: wanted && typeof read === "object" ? presentAccounts(read) : undefined,
      loading: wanted && read === undefined,
      failed: wanted && read === "failed",
    }),
  }));
  ({ CategoryObject } = await import("../../screens/objects/CategoryObject.tsx"));
  ({ DataContext } = await import("../../data.tsx"));
  ({ setShowCents } = await import("../../lib/format.ts"));
});
afterAll(() => {
  setShowCents(false);
  vi.unstubAllGlobals();
});

type Shared = Record<string, any>;

const web = (house: Household, id: string): string => {
  setShowCents(house.snapshot.preferences?.showCents === true);
  return renderToString(
    <DataContext.Provider value={dataFor(house)}>
      <CategoryObject id={id} variant="page" onClose={() => {}} />
    </DataContext.Provider>,
  );
};

const merchants = (html: string, list: Shared) => {
  const shown = tokens(section(html, list.title)).filter((t) => t !== "<i></i>");
  if (list.loading) expect(shown).toEqual([list.title]);
  else if (list.failed) expect(shown).toEqual([list.title, list.failed]);
  else
    expect(shown).toEqual(
      list.rows.length
        ? expect.arrayContaining([
            list.title,
            ...list.rows.flatMap((r: Shared) => [r.name, r.amount]),
          ])
        : [],
    );
};

const check = (house: Household, id: string, asked: string | null) => {
  month = asked;
  const html = web(house, id);
  const v = views.categoryPage?.(
    { snapshot: house.snapshot, today: house.today },
    { id, month: asked, longer: read },
  ) as Shared;
  const figure = tokens(element(html, /<div class="obj-figure"/)).filter((t) => t !== "<i></i>");
  expect(figure.slice(0, 2)).toEqual([v.figure.label, v.figure.value]);
  if (v.over) expect(figure).toContain(v.over);
  else if (v.chip) expect(figure).toContain(v.chip.amount);
  else expect(figure).toHaveLength(2);
  const props = tokens(element(html, /<div class="obj-props"/));
  expect(props).toContain(v.average.value);
  expect(props).toContain(v.plan.value);
  const labels = attributes(element(html, /<div class="obj-chart-wrap"/), "aria-label");
  for (const bar of v.chart.bars) expect(labels).toContain(`${bar.label} ${bar.value}`);
  expect(tokens(element(html, /<div class="obj-chart-head"/))).toContain(v.chart.title);
  merchants(html, v.topMonth);
  merchants(html, v.topYear);
  const list = tokens(element(html, /<div class="obj-tx"/));
  if (v.empty) expect(list).toContain(v.empty);
  for (const day of v.days) {
    if (day.total) expect(list).toContain(day.total);
    for (const row of day.rows) {
      expect(list).toContain(row.title);
      expect(list).toContain(row.amount.text);
    }
  }
};

const run = (house: Household) => {
  for (const category of house.snapshot.categories.slice(0, 4)) {
    check(house, category.id, null);
    check(house, category.id, house.month);
  }
};

describe("category page reads the same on web and in the shared view", () => {
  const all = households();

  it("matches for demo data", () => {
    run(all[0] as Household);
  });

  it("matches while a month that lacks rows loads, has loaded and has failed", () => {
    const [demo] = all as [Household];
    const cut = {
      ...demo,
      snapshot: windowed(demo.snapshot, `${addMonths(monthOf(demo.today), -2)}-01`),
    };
    const seen = [undefined, "failed" as const, demo.snapshot].map((state) => {
      read = state;
      run(cut);
      const v = views.categoryPage?.(
        { snapshot: cut.snapshot, today: cut.today },
        { id: cut.snapshot.categories[0]?.id, longer: read },
      ) as Shared;
      read = undefined;
      expect(v.longer).not.toBeNull();
      return [v.topYear.loading, v.topYear.failed !== null];
    });
    expect(seen).toEqual([
      [true, false],
      [false, true],
      [false, false],
    ]);
  });

  it("matches for 200 generated households", () => {
    all.slice(1).forEach(run);
  }, 120_000);
});
