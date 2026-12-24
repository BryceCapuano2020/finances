import { analyzeRules, type Rule } from "@finances/core";
import { restoreBody } from "@finances/views/rules/describe";
import { type RuleDraft, ruleFromDraft } from "@finances/views/rules/draft";
import { moveRuleTo, reinsertRules } from "@finances/views/rules/order";
import { applyStates, ruleChanges, type TxState } from "@finances/views/rules/states";
import { type Change, type Request, request } from "./change.ts";
import type { Makers } from "./edits.ts";
import { num, object, text } from "./input.ts";
import type { Apply, World } from "./world.ts";

type Body = Omit<Rule, "id">;

const newId = (index: number) => `{reply:${index}}`;

const orderRequest = (ids: string[]) => request("PUT", "api/rules/order", { ids });

const withRules =
  (change: (rules: Rule[]) => Rule[]): Apply =>
  (s) => ({ ...s, rules: change(s.rules) });

const without = (ids: Set<string>) => withRules((rules) => rules.filter((r) => !ids.has(r.id)));

const found = (world: World, id: string): Rule => {
  const rule = world.snapshot.rules.find((r) => r.id === id);
  if (!rule) throw new Error("Rule not found");
  return rule;
};

const create = (world: World, body: Body, localId: string): Change => {
  const add = (id: string) =>
    withRules((rules) => [
      { id, ...body },
      ...rules.filter((r) => r.id !== id && r.id !== localId),
    ]);
  return {
    label: null,
    id: localId,
    apply: add(localId),
    requests: [
      request("POST", "api/rules", body),
      orderRequest([newId(0), ...world.snapshot.rules.map((r) => r.id)]),
    ],
    settle: ([reply]) => add(reply?.id ?? localId),
  };
};

const update = (world: World, id: string, body: Body): Change => {
  found(world, id);
  return {
    label: null,
    id,
    apply: withRules((rules) => rules.map((r) => (r.id === id ? { id, ...body } : r))),
    requests: [request("PATCH", `api/rules/${id}`, body)],
  };
};

interface Applied {
  before?: TxState[];
  after?: TxState[];
}

const reverting = (id: string, previous: Body | null) =>
  previous
    ? {
        apply: withRules((rules) => rules.map((r) => (r.id === id ? { id, ...previous } : r))),
        request: request("PATCH", `api/rules/${id}`, previous),
      }
    : { apply: without(new Set([id])), request: request("DELETE", `api/rules/${id}`) };

const states =
  (rows: TxState[]): Apply =>
  (s) =>
    applyStates(s, rows);

const applyToExisting = (
  world: World,
  today: string,
  id: string,
  previous: Body | null,
): Change => {
  const local = ruleChanges(world.snapshot, world.snapshot.rules, found(world, id));
  const count = local.after.length;
  return {
    label: count ? `Rule saved, ${count} updated` : "Rule saved",
    apply: states(local.after),
    requests: [request("POST", "api/rules/apply", { today, ruleId: id })],
    reread: true,
    settle: ([reply]) => states((reply as Applied | undefined)?.after ?? local.after),
    undo: ([reply]) => {
      const before = (reply as Applied | undefined)?.before ?? local.before;
      const rule = reverting(id, previous);
      const restore: Request[] = before.length
        ? [request("POST", "api/rules/restore", { rows: before })]
        : [];
      return {
        label: null,
        apply: (s) => states(before)(rule.apply(s)),
        requests: [rule.request, ...restore],
        reread: before.length > 0,
      };
    },
  };
};

const remove = (world: World, gone: Rule[], label: string): Change => {
  const order = world.snapshot.rules.map((r) => r.id);
  const ids = new Set(gone.map((r) => r.id));
  return {
    label,
    apply: without(ids),
    requests: gone.map((r) => request("DELETE", `api/rules/${r.id}`)),
    undo: () => {
      const back = (names: string[]) =>
        withRules((rules) =>
          reinsertRules(
            rules.filter((r) => !ids.has(r.id) && !names.includes(r.id)),
            gone.map((r, i) => ({ ...r, id: names[i] ?? r.id })),
            order.map((id) => names[gone.findIndex((r) => r.id === id)] ?? id),
          ),
        );
      const asked = order.map((id) => {
        const at = gone.findIndex((r) => r.id === id);
        return at < 0 ? id : newId(at);
      });
      return {
        label: null,
        apply: back(gone.map((r) => r.id)),
        requests: [
          ...gone.map((r) => request("POST", "api/rules", restoreBody(r))),
          orderRequest(asked),
        ],
        settle: (replies) => back(gone.map((r, i) => replies[i]?.id ?? r.id)),
      };
    },
  };
};

const move = (world: World, id: string, to: number): Change => {
  const from = world.snapshot.rules.findIndex((r) => r.id === id);
  if (from < 0) throw new Error("Rule not found");
  const at = (index: number) => {
    const ids = moveRuleTo(world.snapshot, id, index).rules.map((r) => r.id);
    return {
      apply: withRules((rules) => reinsertRules(rules, [], ids)),
      requests: [orderRequest(ids)],
    };
  };
  if (from === to) return { label: null, apply: (s) => s, requests: [] };
  return { label: `Moved to ${to + 1}`, ...at(to), undo: () => ({ label: null, ...at(from) }) };
};

export const ruleMakers: Makers = {
  ruleSave: ({ world, localId }, input) => {
    const body = ruleFromDraft(object(input, "draft") as unknown as RuleDraft);
    if (!body) throw new Error("Add a condition and an action");
    return typeof input.id === "string"
      ? update(world, input.id, body)
      : create(world, body, localId);
  },
  ruleApply: ({ world, today }, input) => {
    const previous =
      typeof input.previous === "string" ? (JSON.parse(input.previous) as Body) : null;
    return applyToExisting(world, today, text(input, "id"), previous);
  },
  ruleDelete: ({ world }, input) =>
    remove(world, [found(world, text(input, "id"))], "Rule deleted"),
  ruleCleanUp: ({ world }) => {
    const stats = analyzeRules(world.snapshot.rules, world.snapshot.transactions);
    const unused = new Set(stats.filter((s) => s.unused).map((s) => s.id));
    const gone = world.snapshot.rules.filter((r) => unused.has(r.id));
    if (!gone.length) throw new Error("No unused rules");
    const count = `${gone.length} unused ${gone.length === 1 ? "rule" : "rules"}`;
    return remove(world, gone, `Removed ${count}`);
  },
  ruleMove: ({ world }, input) => move(world, text(input, "id"), num(input, "to")),
};
