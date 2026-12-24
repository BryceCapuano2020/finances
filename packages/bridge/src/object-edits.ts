import {
  type Category,
  categoryPace,
  changePlan,
  editWithEvidence,
  matchesRule,
  monthOf,
  planChange,
  type Transaction,
} from "@finances/core";
import { mergeCategoryInto } from "@finances/views/categories/merge";
import { duplicateOf, settleDraft } from "@finances/views/category-page";
import { ruleFromTransaction } from "@finances/views/review/rule";
import { type Change, request, serverId } from "./change.ts";
import { type Input, isoDate, num, text } from "./input.ts";
import { needsReread, titleOf } from "./patch.ts";
import { type Apply, findRow, mapRows, type World } from "./world.ts";

const sourceOf = (t: Transaction): string => t.sourceMerchant ?? t.merchant;

const renamed = (ids: Set<string>, nameOf: (t: Transaction) => string): Apply =>
  mapRows((t) => {
    if (!ids.has(t.id)) return t;
    const source = sourceOf(t);
    const merchant = nameOf(t);
    const { sourceMerchant: _, ...rest } = t;
    return { ...rest, merchant, ...(merchant === source ? {} : { sourceMerchant: source }) };
  });

const renameMerchant = (world: World, input: Input): Change => {
  const from = text(input, "merchant");
  const to = text(input, "to").trim().slice(0, 100);
  if (!to) throw new Error("A merchant needs a name");
  const held = [...world.snapshot.transactions, ...world.older];
  const known = new Set(held.map((t) => t.id));
  const pages = Array.isArray(input.pages) ? (input.pages as string[]) : [];
  const fetched = pages.flatMap((page) => JSON.parse(page) as Transaction[]);
  const mine = [...held, ...fetched.filter((t) => !known.has(t.id))].filter(
    (t) => sourceOf(t) === from && t.merchant !== to,
  );
  if (!mine.length) throw new Error("Nothing to rename");
  const ids = mine.map((t) => t.id);
  const befores = new Map(mine.map((t) => [t.id, t.merchant]));
  const back = renamed(new Set(ids), (t) => befores.get(t.id) ?? t.merchant);
  return {
    label: "Merchant renamed",
    apply: renamed(new Set(ids), () => to),
    requests: [request("PATCH", "api/transactions", { ids, set: { merchant: to } })],
    reread: needsReread(
      world,
      ids.filter((id) => known.has(id)),
      { merchant: to },
    ),
    undo: ([reply]) => ({
      label: null,
      apply: back,
      requests: reply?.changeId ? [request("POST", `api/changes/${reply.changeId}/undo`)] : [],
      reread: true,
    }),
  };
};

const alwaysCategorize = (world: World, id: string, localId: string): Change => {
  const tx = findRow(world, id);
  const { categoryId } = tx;
  if (!categoryId) throw new Error("Pick a category first");
  if (
    world.snapshot.rules.some((r) => r.actions.setCategoryId === categoryId && matchesRule(r, tx))
  )
    throw new Error("A rule already covers this");
  const body = ruleFromTransaction(tx, categoryId);
  if (!body) throw new Error("No rule for money from a person");
  const save =
    (ruleId: string): Apply =>
    (s) => ({
      ...s,
      rules: [{ id: ruleId, ...body }, ...s.rules.filter((r) => r.id !== ruleId)],
    });
  return {
    label: `Rule saved for ${titleOf(world, tx)}`,
    apply: save(localId),
    requests: [request("POST", "api/rules", body)],
    reread: true,
    settle: ([reply]) => save(serverId(reply, localId)),
    undo: ([reply]) => {
      const ruleId = serverId(reply, localId);
      return {
        label: null,
        apply: (s) => ({ ...s, rules: s.rules.filter((r) => r.id !== ruleId) }),
        requests: [request("DELETE", `api/rules/${ruleId}`)],
        reread: true,
      };
    },
  };
};

const found = (world: World, id: string): Category => {
  const category = world.snapshot.categories.find((c) => c.id === id);
  if (!category) throw new Error("Category not found");
  return category;
};

const putCategory = (category: Category, label: string | null): Change => {
  const { id, ...body } = category;
  return {
    label,
    apply: (s) => ({ ...s, categories: s.categories.map((c) => (c.id === id ? category : c)) }),
    requests: [request("PATCH", `api/categories/${id}`, body)],
    reread: true,
  };
};

const categorySave = (world: World, input: Input): Change => {
  const draft = input.draft as Category | undefined;
  if (!draft?.name?.trim() || !draft.group?.trim()) throw new Error("A category needs a name");
  const before = found(world, draft.id);
  if (duplicateOf(draft, world.snapshot.categories) !== null) throw new Error("That name is taken");
  const category = settleDraft(
    { ...draft, variability: draft.variability ?? null },
    world.snapshot.categories,
  );
  return {
    ...putCategory(category, `Saved ${category.name}`),
    undo: () => putCategory(before, null),
  };
};

const categoryMerge = (world: World, input: Input): Change => {
  const from = found(world, text(input, "id"));
  const into = found(world, text(input, "intoId"));
  if (from.id === into.id || from.kind !== into.kind) throw new Error("Pick another category");
  return {
    label:
      input.verb === "Deleted" ? `Deleted ${from.name}` : `Merged ${from.name} into ${into.name}`,
    apply: (s) => editWithEvidence(s, (all) => mergeCategoryInto(all, from.id, into.id)),
    requests: [request("POST", `api/categories/${from.id}/merge`, { intoId: into.id })],
    reread: true,
  };
};

const planOf = (month: string, categoryId: string, cents: number | null): Change => {
  const path = `api/budget/${month}/${categoryId}`;
  return {
    label: cents === null ? null : "Plan saved",
    apply: (s) => ({
      ...s,
      budget: changePlan(s.budget, month, [{ categoryId, plannedCents: cents }], monthOf(s.asOf)),
    }),
    requests: [
      cents === null ? request("DELETE", path) : request("PUT", path, { plannedCents: cents }),
    ],
  };
};

const categoryPlan = (world: World, today: string, input: Input): Change => {
  const { id } = found(world, text(input, "id"));
  const month = text(input, "month");
  const cents = num(input, "cents");
  isoDate({ month: `${month}-01` }, "month");
  if (month < monthOf(today)) throw new Error("Past plans are fixed");
  const { plannedCents } = categoryPace(world.snapshot, id, month, today);
  if (planChange(plannedCents, cents) === "none")
    return { label: null, apply: (s) => s, requests: [] };
  const before = world.snapshot.budget.find((l) => l.categoryId === id && l.month === month);
  return {
    ...planOf(month, id, cents),
    undo: () => ({ ...planOf(month, id, before?.plannedCents ?? null), label: null }),
  };
};

export const objectMakers = {
  renameMerchant: ({ world }: { world: World }, input: Input) => renameMerchant(world, input),
  alwaysCategorize: ({ world, localId }: { world: World; localId: string }, input: Input) =>
    alwaysCategorize(world, text(input, "id"), localId),
  categorySave: ({ world }: { world: World }, input: Input) => categorySave(world, input),
  categoryMerge: ({ world }: { world: World }, input: Input) => categoryMerge(world, input),
  categoryPlan: ({ world, today }: { world: World; today: string }, input: Input) =>
    categoryPlan(world, today, input),
};
