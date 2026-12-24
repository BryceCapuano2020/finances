import { matchesRule, type Rule } from "@finances/core";
import { isDone } from "@finances/views/review/queue";
import { ruleFromTransaction } from "@finances/views/review/rule";
import { type Change, request, serverId } from "./change.ts";
import { applyRows, inverse, needsReread, rowRequest, type TxPatch, titleOf } from "./patch.ts";
import { type Apply, findRow, type World } from "./world.ts";

export interface Visit {
  id: string;
  kind: "review" | "payback" | "refund";
}

const then =
  (first: Apply, second: Apply): Apply =>
  (s) =>
    second(first(s));

export const paybackChange = (
  world: World,
  id: string,
  chargeId: string,
  paybackId: string,
  localId: string,
): Change => {
  const tx = findRow(world, id);
  const charge = findRow(world, chargeId);
  const set = { reviewed: true };
  const link =
    (linkId: string): Apply =>
    (s) => ({
      ...s,
      paybackLinks: [
        ...(s.paybackLinks ?? []).filter((l) => l.paybackId !== paybackId),
        { id: linkId, chargeId, paybackId, confirmed: true },
      ],
    });
  const review = applyRows([{ id, set }]);
  const before = inverse(tx, set);
  return {
    row: id,
    label: `${titleOf(world, tx)} paid back ${titleOf(world, charge)}`,
    apply: then(link(localId), review),
    requests: [request("POST", "api/payback-links", { chargeId, paybackId }), rowRequest(id, set)],
    reread: needsReread(world, [id], set),
    settle: ([reply]) => then(link(serverId(reply, localId)), review),
    undo: ([reply], now) => {
      const linkId = serverId(reply, localId);
      return {
        label: null,
        row: id,
        apply: then(applyRows([{ id, set: before }]), (s) => ({
          ...s,
          paybackLinks: (s.paybackLinks ?? []).filter((l) => l.id !== linkId),
        })),
        requests: [rowRequest(id, before), request("DELETE", `api/payback-links/${linkId}`)],
        reread: needsReread(now, [id], before),
      };
    },
  };
};

export const ruleChange = (world: World, id: string, visit: Visit[], localId: string): Change => {
  const target = findRow(world, id);
  const { categoryId } = target;
  if (!categoryId) throw new Error("Pick a category first");
  const covering = world.snapshot.rules.find(
    (r) => r.actions.setCategoryId === categoryId && matchesRule(r, target),
  );
  const body = covering ? null : ruleFromTransaction(target, categoryId);
  const matcher: Rule | undefined = covering ?? (body ? { id: localId, ...body } : undefined);
  const also = visit.flatMap(({ id: other, kind }) => {
    const tx = world.snapshot.transactions.find((t) => t.id === other);
    const open = tx && other !== id && kind !== "refund" && !isDone({ kind }, tx);
    return open && matcher && matchesRule(matcher, tx) ? [tx] : [];
  });
  const set: TxPatch = { categoryId, reviewed: true };
  const rows = [target, ...also];
  const ids = rows.map((t) => t.id);
  const befores = rows.map((t) => ({ id: t.id, set: inverse(t, set) }));
  const save =
    (ruleId: string): Apply =>
    (s) =>
      body
        ? { ...s, rules: [...s.rules.filter((r) => r.id !== ruleId), { id: ruleId, ...body }] }
        : s;
  const review = applyRows(ids.map((other) => ({ id: other, set })));
  const name = titleOf(world, target);
  const updated = also.length ? `. ${also.length} updated` : "";
  return {
    row: id,
    label: `${body ? `Rule saved for ${name}` : `Confirmed ${name}`}${updated}`,
    apply: then(save(localId), review),
    requests: [
      ...(body ? [request("POST", "api/rules", body)] : []),
      ...ids.map((other) => rowRequest(other, set)),
    ],
    reread: needsReread(world, ids, set),
    settle: ([reply]) => then(save(serverId(reply, localId)), review),
    undo: ([reply], now) => {
      const ruleId = serverId(reply, localId);
      const restore = applyRows(befores);
      return {
        label: null,
        row: id,
        apply: body
          ? then(restore, (s) => ({ ...s, rules: s.rules.filter((r) => r.id !== ruleId) }))
          : restore,
        requests: [
          ...befores.map((b) => rowRequest(b.id, b.set)),
          ...(body ? [request("DELETE", `api/rules/${ruleId}`)] : []),
        ],
        reread: befores.some((b) => needsReread(now, [b.id], b.set)),
      };
    },
  };
};
