import {
  addMonths,
  DEMO_TODAY,
  demoSnapshot,
  monthOf,
  type Snapshot,
  type Transaction,
} from "@finances/core";
import { views } from "@finances/views";
import { suggestedLines } from "@finances/views/budget-suggest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { all, hooks, mount, one } from "./hooks.ts";

const month = monthOf(DEMO_TODAY);
const demo = demoSnapshot();
const fresh: Snapshot = { ...demo, budget: demo.budget.filter((l) => l.month < month) };

let snapshot = fresh;
let sent: { path: string; body: { lines: { categoryId: string; plannedCents: number }[] } }[] = [];
let Budget: typeof import("../../screens/Budget.tsx").Budget;
let SuggestBudget: typeof import("../../screens/budget/SuggestBudget.tsx").SuggestBudget;
let PlannedCell: typeof import("../../screens/budget/PlannedCell.tsx").PlannedCell;
let setShowCents: typeof import("../../lib/format.ts").setShowCents;

beforeAll(async () => {
  vi.resetModules();
  vi.doMock("react", async (original) => ({ ...(await original<object>()), ...hooks }));
  vi.doMock("../../api.ts", async (original) => ({
    ...(await original<object>()),
    putJson: async (path: string, body: never) => {
      sent.push({ path, body });
    },
  }));
  vi.doMock("../../data.tsx", () => ({
    useData: () => ({
      snapshot,
      today: DEMO_TODAY,
      editSnapshot: async (_: unknown, send: () => Promise<unknown>) => {
        await send();
      },
    }),
  }));
  vi.doMock("../../components/Toast.tsx", () => ({
    useToast: () => ({ show: () => {}, refuse: () => {} }),
  }));
  vi.doMock("../../hooks/useEditors.ts", () => ({ useEditors: () => ({}) }));
  vi.doMock("../../hooks/usePeriod.ts", () => ({
    usePeriod: () => [{ kind: "month", start: `${month}-01`, end: `${month}-31` }],
  }));
  vi.doMock("../../hooks/usePreferences.ts", () => ({
    usePreferences: () => ({ values: { planCompare: "avg" }, set: () => {} }),
  }));
  ({ Budget } = await import("../../screens/Budget.tsx"));
  ({ SuggestBudget } = await import("../../screens/budget/SuggestBudget.tsx"));
  ({ PlannedCell } = await import("../../screens/budget/PlannedCell.tsx"));
  ({ setShowCents } = await import("../../lib/format.ts"));
});

afterAll(() => {
  setShowCents(false);
  for (const module of ["react", "../../api.ts", "../../data.tsx", "../../components/Toast.tsx"])
    vi.doUnmock(module);
  vi.doUnmock("../../hooks/useEditors.ts");
  vi.doUnmock("../../hooks/usePeriod.ts");
  vi.doUnmock("../../hooks/usePreferences.ts");
  vi.resetModules();
});

const webSaves = async (start: Snapshot, typing: Record<string, string>) => {
  snapshot = start;
  sent = [];
  setShowCents(start.preferences?.showCents === true);
  const screen = mount(Budget);
  const offer = one(screen({}), (n) => n.type === SuggestBudget);
  const dialog = mount(SuggestBudget);
  const open = () => dialog(offer.props as never);
  one(open(), (n) => n.type === "button").props.onClick();
  const names = new Map(start.categories.map((c) => [c.id, c.name]));
  for (const [id, text] of Object.entries(typing)) {
    const cell = one(
      open(),
      (n) => n.type === PlannedCell && n.props.name === `${names.get(id)} suggestion`,
    );
    const own = mount(PlannedCell);
    const input = () => one(own(cell.props as never), (n) => n.type === "input").props;
    input().onFocus();
    input().onChange({ target: { value: text } });
    input().onBlur();
  }
  const shown = open();
  const planned = one(shown, (n) => n.type === "span").props.children.join("");
  one(shown, (n) => n.type === "button" && n.props.children === "Save budget").props.onClick();
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.path).toBe(`/api/budget/${month}`);
  return { lines: sent[0]?.body.lines ?? [], planned };
};

const compare = async (start: Snapshot, typing: Record<string, string>) => {
  const web = await webSaves(start, typing);
  const context = { snapshot: start, today: DEMO_TODAY };
  const params = { month, draft: typing };
  const written = suggestedLines(context, params).written.map((l) => ({
    categoryId: l.categoryId,
    plannedCents: l.plannedCents,
  }));
  expect(written).toEqual(web.lines);
  const view = views.budgetSuggest?.(context, params) as {
    planned: string;
    lines: { id: string; input: string; error: string | null }[];
  };
  expect(view.planned).toBe(web.planned);
  const sentFor = new Map(web.lines.map((l) => [l.categoryId, l.plannedCents]));
  expect(view.lines.map((l) => [l.id, Math.round(Number(l.input) * 100)])).toEqual(
    view.lines.map((l) => [l.id, sentFor.get(l.id)]),
  );
  return { web, view };
};

const ids = () =>
  suggestedLines({ snapshot: fresh, today: DEMO_TODAY }, { month }).lines.map((l) => l.categoryId);

const cents = (on: boolean): Snapshot => ({
  ...fresh,
  preferences: { ...fresh.preferences, showCents: on } as never,
});

describe("a suggested budget saves what web saves", () => {
  it.each([false, true])("for a first plan, cents %s", async (on) => {
    const { web } = await compare(cents(on), {});
    expect(web.lines.length).toBeGreaterThan(2);
  });

  it.each([false, true])("with a changed and an emptied amount, cents %s", async (on) => {
    const [first, second] = ids() as [string, string];
    const { web } = await compare(cents(on), { [first]: "75.5", [second]: "" });
    expect(web.lines.find((l) => l.categoryId === first)?.plannedCents).toBe(7550);
    expect(web.lines.find((l) => l.categoryId === second)?.plannedCents).toBeGreaterThan(0);
  });

  it("keeps the old amount under an unreadable one", async () => {
    const [first] = ids() as [string];
    const { view } = await compare(fresh, { [first]: "1.234" });
    expect(view.lines.find((l) => l.id === first)?.error).not.toBeNull();
  });

  it("for a rollover category and uneven cents", async () => {
    const [first] = ids() as [string];
    const uneven: Snapshot = {
      ...fresh,
      categories: fresh.categories.map((c) => (c.id === first ? { ...c, rollover: true } : c)),
      transactions: fresh.transactions.map((t: Transaction, i) => ({
        ...t,
        amountCents: t.amountCents - (i % 3),
      })),
    };
    const { web } = await compare(uneven, {});
    expect(web.lines.length).toBeGreaterThan(2);
  });

  it("offers nothing on either side once an earlier month carries over", () => {
    const [first] = ids() as [string];
    const line = { month: addMonths(month, -1), categoryId: first, plannedCents: 100_003 };
    const carried: Snapshot = {
      ...fresh,
      categories: fresh.categories.map((c) => (c.id === first ? { ...c, rollover: true } : c)),
      budget: [...fresh.budget, { ...line, rolloverCents: 0 }],
    };
    snapshot = carried;
    const view = views.budget?.({ snapshot, today: DEMO_TODAY }, { month }) as { suggest: unknown };
    expect(all(mount(Budget)({}), (n) => n.type === SuggestBudget)).toEqual([]);
    expect(view.suggest).toBeNull();
  });
});
