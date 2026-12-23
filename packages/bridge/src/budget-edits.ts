import {
  addDays,
  type BudgetSettings,
  billAmountEdit,
  billMarks,
  type CellEdit,
  changePlan,
  changePlanLines,
  editNeedsReread,
  monthLines,
  monthOf,
  planChange,
  storedFor,
  withDefaults,
  withEntries,
} from "@finances/core";
import { billPage } from "@finances/views/bill";
import { parsePlanned } from "@finances/views/bill-money-input";
import { budgetScreen } from "@finances/views/budget";
import { FUND_DEFAULT_DAYS } from "@finances/views/budget-funds";
import { EMPTY_SETTINGS, removeFund, toggleOff, upsertFund } from "@finances/views/budget-settings";
import { suggestedLines } from "@finances/views/budget-suggest";
import { type Change, request } from "./change.ts";
import type { Making } from "./edits.ts";
import { flag, type Input, isoDate, text } from "./input.ts";
import type { World } from "./world.ts";

const nothing = (): Change => ({ label: null, apply: (s) => s, requests: [] });

const centsOf = (typed: string): number => {
  if (typed.trim() === "") return 0;
  const parsed = parsePlanned(typed);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.cents;
};

const planWrite = (
  world: World,
  month: string,
  categoryId: string,
  cents: number | null,
  label: string | null,
): Change => {
  const path = `api/budget/${month}/${categoryId}`;
  return {
    label,
    apply: (s) => ({
      ...s,
      budget: changePlan(s.budget, month, [{ categoryId, plannedCents: cents }], monthOf(s.asOf)),
    }),
    requests: [
      cents === null ? request("DELETE", path) : request("PUT", path, { plannedCents: cents }),
    ],
    reread: editNeedsReread(world.snapshot),
  };
};

type BillAmount = Extract<CellEdit, { kind: "bill" }>;

const billWrite = (
  world: World,
  today: string,
  { entryId }: BillAmount,
  month: string,
  cents: number,
  label: string | null,
): Change => {
  const found = world.snapshot.schedule?.find((e) => e.id === entryId);
  const sign = Math.sign(found?.amountCents ?? -1);
  return {
    label,
    apply: (s) => {
      const edit = billAmountEdit(s, entryId, cents, month, today);
      if (!edit) return s;
      return {
        ...withEntries(s, [edit.entry]),
        budget: changePlanLines(s.budget, edit.lines, monthOf(today)),
      };
    },
    requests: [
      request("PATCH", `api/schedule/${encodeURIComponent(entryId)}`, {
        amountCents: sign * Math.abs(cents),
        planMonth: month,
      }),
    ],
    reread: true,
  };
};

const plan = ({ world, today }: Making, input: Input): Change => {
  const month = text(input, "month");
  const context = { snapshot: world.snapshot, today };
  const target = budgetScreen(context, input).targets.get(text(input, "key"));
  if (!target) throw new Error("No plan to change here");
  const { edit, name, shownCents } = target;
  const typed = centsOf(text(input, "text"));
  const change = planChange(shownCents, typed);
  if (change === "none") return nothing();
  const cents = storedFor(edit, typed);
  if (cents === null) throw new Error("Invalid");
  const label = change === "cleared" ? `${name} plan cleared` : "Plan saved";
  if (edit.kind === "bill")
    return {
      ...billWrite(world, today, edit, month, cents, label),
      undo: (_, now) => billWrite(now, today, edit, month, edit.priceCents, null),
    };
  const { categoryId, lineCents } = edit;
  const had = monthLines(world.snapshot.budget, month).some((l) => l.categoryId === categoryId);
  const before = !had && lineCents === 0 ? null : lineCents;
  return {
    ...planWrite(world, month, categoryId, cents, label),
    undo: (_, now) => planWrite(now, month, categoryId, before, null),
  };
};

const pagePlan = ({ world, today }: Making, input: Input): Change => {
  const month = text(input, "month");
  const { bill, current } = billPage({ snapshot: world.snapshot, today }, input);
  if (!bill || bill.marked || month < current) throw new Error("No plan to change here");
  const typed = centsOf(text(input, "text"));
  const change = planChange(bill.editPlanCents, typed);
  if (change === "none") return nothing();
  const { categoryId, name } = bill;
  const line = monthLines(world.snapshot.budget, month).find((l) => l.categoryId === categoryId);
  const label = change === "cleared" ? `${name} plan cleared` : "Plan saved";
  return {
    ...planWrite(world, month, categoryId, typed, label),
    undo: (_, now) => planWrite(now, month, categoryId, line?.plannedCents ?? null, null),
  };
};

type Update = (settings: BudgetSettings) => BudgetSettings;

const settingsWrite = (world: World, label: string | null, update: Update): Change => ({
  label,
  apply: (s) => ({ ...s, budgetSettings: update(s.budgetSettings ?? EMPTY_SETTINGS) }),
  requests: [
    request("PUT", "api/budget-settings", update(world.snapshot.budgetSettings ?? EMPTY_SETTINGS)),
  ],
  reread: editNeedsReread(world.snapshot),
});

const settingsChange = (world: World, label: string, update: Update, back: Update): Change => ({
  ...settingsWrite(world, label, update),
  undo: (_, now) => settingsWrite(now, null, back),
});

const nameOf = (world: World, id: string): string => {
  const found = world.snapshot.categories.find((c) => c.id === id);
  if (!found) throw new Error("Category not found");
  return found.name;
};

const offTo =
  (id: string, off: boolean): Update =>
  (s) =>
    s.offCategoryIds.includes(id) === off ? s : toggleOff(s, id);

const off = ({ world }: Making, input: Input): Change => {
  const id = text(input, "id");
  const name = nameOf(world, id);
  const wanted = !world.snapshot.budgetSettings?.offCategoryIds.includes(id);
  const label = `Turned ${wanted ? "off" : "on"} ${name}`;
  return settingsChange(world, label, offTo(id, wanted), offTo(id, !wanted));
};

const fund = ({ world, today }: Making, input: Input): Change => {
  const id = text(input, "id");
  const name = nameOf(world, id);
  const found = world.snapshot.budgetSettings?.sinkingFunds.find((f) => f.categoryId === id);
  const gone: Update = (s) => removeFund(s, id);
  if (input.remove === true) {
    if (!found) throw new Error("No fund to remove");
    return settingsChange(world, `Removed ${name}`, gone, (s) => upsertFund(s, found));
  }
  const due = input.due === undefined ? undefined : isoDate(input, "due");
  const target = input.target === undefined ? undefined : centsOf(text(input, "target"));
  const next = {
    categoryId: id,
    targetCents: target ?? found?.targetCents ?? 0,
    dueDate: due ?? found?.dueDate ?? addDays(today, FUND_DEFAULT_DAYS),
  };
  if (found && found.targetCents === next.targetCents && found.dueDate === next.dueDate)
    return nothing();
  return settingsChange(
    world,
    `${found ? "Saved" : "Added"} ${name}`,
    (s) => upsertFund(s, next),
    found ? (s) => upsertFund(s, found) : gone,
  );
};

const suggested = ({ world, today }: Making, input: Input): Change => {
  const context = { snapshot: world.snapshot, today };
  const { month, typed, lines, errors } = suggestedLines(context, input);
  const [error] = errors.values();
  if (error) throw new Error(error);
  if (month < monthOf(today)) throw new Error("That month is closed");
  const written = [...typed, ...lines.map((l) => ({ ...l, month }))];
  if (!written.length) return nothing();
  const path = `api/budget/${month}`;
  const bare = ({ categoryId, plannedCents }: (typeof written)[number]) => ({
    categoryId,
    plannedCents,
  });
  const setMonth =
    (next: typeof written): Change["apply"] =>
    (s) => ({ ...s, budget: [...s.budget.filter((l) => l.month !== month), ...next] });
  const held = new Set(typed.map((l) => l.categoryId));
  const added = written.filter((l) => !held.has(l.categoryId));
  const reread = editNeedsReread(world.snapshot);
  return {
    label: "Budget saved",
    apply: setMonth(written),
    requests: [request("PUT", path, { lines: written.map(bare) })],
    reread,
    undo: () => ({
      label: null,
      apply: setMonth(typed),
      requests: [
        request("PUT", path, {
          lines: [
            ...typed.map(bare),
            ...added.map(({ categoryId }) => ({ categoryId, plannedCents: null })),
          ],
        }),
      ],
      reread,
    }),
  };
};

const compare = (_: Making, input: Input): Change => {
  const value = text(input, "value");
  if (value !== "avg" && value !== "plan") throw new Error("value must be avg or plan");
  return {
    label: null,
    apply: (s) => ({
      ...s,
      preferences: { ...withDefaults(s.preferences ?? {}), planCompare: value },
    }),
    requests: [request("PATCH", "api/preferences", { planCompare: value })],
  };
};

const markWrite = (id: string, isBill: boolean, label: string | null): Change => ({
  label,
  apply: (s) => withEntries(s, billMarks(s.schedule ?? [], { billId: id }, isBill)),
  requests: [request("POST", "api/recurring/bills", { billId: id, isBill })],
  reread: true,
});

const mark = ({ world, today }: Making, input: Input): Change => {
  const id = text(input, "id");
  const isBill = flag(input, "isBill");
  const marks = billMarks(world.snapshot.schedule ?? [], { billId: id }, isBill);
  const [first] = marks;
  if (!first) throw new Error("Bill not found");
  const context = { snapshot: world.snapshot, today };
  const name = billPage(context, input).bill?.name ?? first.name;
  return {
    ...markWrite(id, isBill, isBill ? `${name} is a bill` : `${name} is not a bill`),
    undo: () => markWrite(id, !isBill, null),
  };
};

export const budgetMakers = {
  budgetPlan: plan,
  billPlan: pagePlan,
  budgetOff: off,
  budgetFund: fund,
  budgetSuggested: suggested,
  budgetCompare: compare,
  billMark: mark,
};
