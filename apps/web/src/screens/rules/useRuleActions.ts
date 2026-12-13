import type { Rule } from "@finances/core";
import { useRef } from "react";
import { deleteJson, patchJson, postJson, putJson } from "../../api.ts";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { useAction } from "../../hooks/useAction.ts";
import { moveRuleTo, reinsertRules, saveRule, setRules } from "../../lib/edits.ts";

type Body = Omit<Rule, "id">;

const bodyOf = ({ id: _id, ...body }: Rule): Body => body;
const plural = (n: number) => `${n} unused ${n === 1 ? "rule" : "rules"}`;

export const useRuleActions = () => {
  const { snapshot, demo, editSnapshot } = useData();
  const toast = useToast();
  const [error, run] = useAction();
  const latest = useRef(snapshot.rules);
  latest.current = snapshot.rules;

  const sendOrder = (ids: string[]) =>
    demo ? Promise.resolve() : putJson("/api/rules/order", { ids });

  const move = (id: string, to: number) => {
    const from = latest.current.findIndex((r) => r.id === id);
    if (from < 0 || from === to) return;
    const apply = (index: number) => {
      const next = moveRuleTo({ ...snapshot, rules: latest.current }, id, index).rules;
      return run(() =>
        editSnapshot(
          (s) => moveRuleTo(s, id, index),
          () => sendOrder(next.map((r) => r.id)),
        ),
      );
    };
    apply(to);
    toast.show(`Moved to ${to + 1}`, { label: "Undo", run: () => apply(from) });
  };

  const restore = (removed: Rule[], order: string[]) =>
    run(async () => {
      const renamed = new Map<string, string>();
      const restored: Rule[] = [];
      for (const rule of removed) {
        const made = demo ? rule : await postJson<Rule>("/api/rules", bodyOf(rule));
        renamed.set(rule.id, made.id);
        restored.push(made);
      }
      const wanted = order.map((id) => renamed.get(id) ?? id);
      const next = reinsertRules(latest.current, restored, wanted);
      await editSnapshot(
        (s) => setRules(s, reinsertRules(s.rules, restored, wanted)),
        () => sendOrder(next.map((r) => r.id)),
      );
    });

  const remove = (removed: Rule[], message: string) => {
    const order = latest.current.map((r) => r.id);
    const gone = new Set(removed.map((r) => r.id));
    run(() =>
      editSnapshot(
        (s) =>
          setRules(
            s,
            s.rules.filter((r) => !gone.has(r.id)),
          ),
        () => Promise.all(removed.map((r) => deleteJson(`/api/rules/${r.id}`))),
      ),
    );
    toast.show(message, { label: "Undo", run: () => restore(removed, order) });
  };

  const removeOne = (rule: Rule) => remove([rule], "Rule deleted");
  const cleanUp = (unused: Rule[]) => remove(unused, `Removed ${plural(unused.length)}`);

  const create = (body: Body) =>
    run(async () => {
      const made = demo
        ? { id: `local-${Date.now()}`, ...body }
        : await postJson<Rule>("/api/rules", body);
      const order = [made.id, ...latest.current.map((r) => r.id)];
      await editSnapshot(
        (s) => setRules(s, [made, ...s.rules]),
        () => sendOrder(order),
      );
      toast.show("Rule saved");
    });

  const update = (id: string, body: Body) =>
    run(async () => {
      await editSnapshot(
        (s) => saveRule(s, { id, ...body }),
        () => patchJson(`/api/rules/${id}`, body),
      );
      toast.show("Rule saved");
    });

  return { error, move, removeOne, cleanUp, create, update };
};
