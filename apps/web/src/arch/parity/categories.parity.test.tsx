import { historyStart } from "@finances/core";
import { views } from "@finances/views";
import { iconFor } from "@finances/views/category-icon";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Data } from "../../data.tsx";
import { type Household, households } from "./households.ts";
import { attributes, element, tokens } from "./html.ts";

let DataContext: typeof import("../../data.tsx").DataContext;
let Categories: typeof import("../../screens/Categories.tsx").Categories;
let CategoryForm: typeof import("../../screens/categories/CategoryForm.tsx").CategoryForm;

beforeAll(async () => {
  vi.resetModules();
  ({ DataContext } = await import("../../data.tsx"));
  ({ Categories } = await import("../../screens/Categories.tsx"));
  ({ CategoryForm } = await import("../../screens/categories/CategoryForm.tsx"));
});

type Shown = Record<string, any>;

const shared = (house: Household, name: string, chosen: object = {}): Shown =>
  views[name]?.(
    { snapshot: house.snapshot, today: house.today },
    chosen as Record<string, unknown>,
  ) as Shown;

const table = (house: Household): string => {
  const data = {
    snapshot: house.snapshot,
    demo: true,
    today: house.today,
    historyFrom: historyStart(house.today),
  } as unknown as Data;
  return renderToString(
    <DataContext.Provider value={data}>
      <Categories />
    </DataContext.Provider>,
  );
};

const webRows = (html: string): string[][] =>
  [...element(html, /<tbody/).matchAll(/<tr[\s\S]*?<\/tr>/g)].map(([row]) =>
    tokens(row).filter((t) => t !== "<i></i>"),
  );

const form = (house: Household, id: string): string => {
  const draft = house.snapshot.categories.find((c) => c.id === id);
  if (!draft) throw new Error(id);
  const noop = () => {};
  return renderToString(
    <CategoryForm
      draft={draft}
      categories={house.snapshot.categories}
      isNew={false}
      onChange={noop}
      onSave={noop}
      onCancel={noop}
      onMerge={noop}
    />,
  );
};

const check = (house: Household) => {
  const html = table(house);
  const list = shared(house, "categories");
  const groups = list.groups as Shown[];
  const rows = groups.flatMap((g) => g.rows.map((r: Shown) => ({ ...r, group: g.title })));

  expect(attributes(html, "data-category")).toEqual(rows.map((r) => r.id));
  expect(webRows(html)).toEqual(
    rows.map((r) => [
      r.name,
      ...(r.hidden ? ["Hidden"] : []),
      r.group,
      ...r.details.filter((d: string) => d !== "Rollover"),
      r.count,
    ]),
  );
  expect(attributes(html, "aria-label").filter((l) => l === "Rollover").length).toBe(
    rows.filter((r) => r.details.includes("Rollover")).length,
  );
  for (const r of rows) expect(r.icon).toBe(iconFor(house.snapshot.categories, r.name, r.group));

  for (const r of rows) {
    const editor = shared(house, "categoryEditor", { id: r.id });
    const webForm = form(house, r.id);
    expect(tokens(webForm)[0]).toBe(editor.title);
    expect(editor.targets.length > 0).toBe(r.canMerge);
    expect(webForm.includes("Already in")).toBe(editor.taken !== null);
    expect(webForm.includes('data-focus="merge"')).toBe(editor.targets.length > 0);
    expect(webForm.includes('data-focus="rollover"')).toBe(editor.draft.kind === "expense");
  }
};

afterAll(() => {
  vi.resetModules();
});

describe("the shared categories views show what web shows", () => {
  const all = households();

  it("matches the demo household", () => {
    check(all[0] as Household);
  });

  it("matches 200 generated households", () => {
    for (const house of all.slice(1)) check(house);
  }, 300_000);
});
