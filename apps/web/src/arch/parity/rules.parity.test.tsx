import { historyStart, type Rule } from "@finances/core";
import { views } from "@finances/views";
import { presentAccounts } from "@finances/views/present-accounts";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Data } from "../../data.tsx";
import { type Household, households } from "./households.ts";
import { element, tokens } from "./html.ts";

let params = new URLSearchParams();
let Rules: typeof import("../../screens/Rules.tsx").Rules;
let DataContext: typeof import("../../data.tsx").DataContext;
let setShowCents: typeof import("../../lib/format.ts").setShowCents;

beforeAll(async () => {
  vi.resetModules();
  vi.doMock("../../router.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../router.ts")>()),
    useLocation: () => ({ path: "/settings/rules", params }),
    useParam: (key: string) => params.get(key),
  }));
  ({ Rules } = await import("../../screens/Rules.tsx"));
  ({ DataContext } = await import("../../data.tsx"));
  ({ setShowCents } = await import("../../lib/format.ts"));
});

type Shown = Record<string, any>;

const page = (house: Household, open?: string): string => {
  setShowCents(house.snapshot.preferences?.showCents === true);
  params = new URLSearchParams(open ? { rule: open } : {});
  const data = {
    snapshot: presentAccounts(house.snapshot),
    allAccounts: house.snapshot.accounts,
    savedFilters: [],
    hiddenIds: new Set<string>(),
    demo: true,
    today: house.today,
    historyFrom: historyStart(house.today),
  } as unknown as Data;
  return renderToString(
    <DataContext.Provider value={data}>
      <Rules />
    </DataContext.Provider>,
  );
};

const shared = (house: Household, name: string, chosen: object = {}): Shown =>
  views[name]?.(
    { snapshot: house.snapshot, today: house.today },
    chosen as Record<string, unknown>,
  ) as Shown;

const webRow = (html: string, id: string) =>
  tokens(element(html.slice(html.indexOf(`data-rule="${id}"`) - 200), /<div class="rules-grid/))
    .join(" ")
    .replace(/\s+/g, " ");

const checkList = (house: Household) => {
  const html = page(house);
  const v = shared(house, "ruleList");
  const rows: Shown[] = [...v.rows, ...v.unused];
  expect([...html.matchAll(/data-rule="([^"]*)"/g)].map((m) => m[1])).toEqual(
    rows.map((r) => r.id),
  );
  for (const row of rows) {
    const shown = webRow(html, row.id);
    const expected = [
      row.number,
      row.title,
      ...row.conditions,
      row.category,
      ...row.notes,
      row.status ?? row.matches,
    ].filter((t) => t !== null);
    let at = 0;
    for (const text of expected) {
      const found = shown.indexOf(text, at);
      expect(found, `${text} in ${shown}`).toBeGreaterThanOrEqual(0);
      at = found + text.length;
    }
  }
  expect(html.includes("Matches nothing")).toBe(v.unused.length > 0);
  if (v.unusedTitle) expect(tokens(html).join(" ")).toContain(v.unusedTitle);
};

const checkEditor = (house: Household, rule: Rule) => {
  const html = page(house, rule.id);
  const v = shared(house, "ruleEditor", { id: rule.id });
  const preview = tokens(element(html, /<div class="rule-preview"/));
  expect(preview).toEqual([
    "Matches",
    v.matches.count,
    ...v.matches.rows.flatMap((r: Shown) => [r.title, r.detail, r.amount.text]),
    ...(v.matches.more ? [v.matches.more] : []),
  ]);
  const editor = tokens(element(html, /<div class="rules-editor-col"/));
  expect(editor[0]).toBe(v.title);
  for (const issue of Object.values(v.issues)) if (issue) expect(editor).toContain(issue);
  expect(html.includes('role="alert"')).toBe(Object.values(v.issues).some(Boolean));
  expect(/<button[^>]*disabled=""[^>]*>Save/.test(html)).toBe(!v.valid);
};

afterAll(() => {
  setShowCents(false);
  vi.doUnmock("../../router.ts");
  vi.resetModules();
});

describe("rules read the same on web and in the shared view", () => {
  const all = households();

  it("matches the demo list and every demo rule", () => {
    const [demo] = all as [Household];
    checkList(demo);
    for (const rule of demo.snapshot.rules) checkEditor(demo, rule);
  });

  it("matches the generated households", () => {
    for (const house of all.slice(1)) {
      checkList(house);
      for (const rule of house.snapshot.rules) checkEditor(house, rule);
    }
  }, 120_000);
});
