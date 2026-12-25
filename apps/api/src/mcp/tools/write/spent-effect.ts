import {
  currentRowId,
  headlineSpentCents,
  monthOf,
  type PaybackLink,
  type Snapshot,
  type TransactionsEdit,
  withEdits,
} from "@finances/core";
import type { ToolContext } from "../../contract.ts";
import { loadHistory, loadSnapshot } from "../read/load.ts";

const effect = async (ctx: ToolContext, ids: string[], edited: (s: Snapshot) => Snapshot) => {
  const app = await loadSnapshot(ctx);
  const loaded = new Set(app.transactions.map((t) => t.id));
  const snapshot = ids.every((id) => loaded.has(id)) ? app : await loadHistory(ctx);
  const from = headlineSpentCents(snapshot, ctx.today);
  const to = headlineSpentCents(edited(snapshot), ctx.today);
  return from === to
    ? []
    : [{ figure: "spent", month: monthOf(ctx.today), from_cents: from, to_cents: to }];
};

const patchOf = ({ countAsSpending, ...set }: TransactionsEdit["set"]) => ({
  ...set,
  ...(countAsSpending === undefined ? {} : { countAsSpending: countAsSpending ?? undefined }),
});

export const editEffect = (input: TransactionsEdit, ctx: ToolContext) => {
  const rows =
    input.updates ?? input.ids.map((id) => ({ id, set: input.set, account: input.account }));
  const patches = new Map(
    rows.map((r) => [r.id, { ...patchOf(r.set), ...(r.account ? { accountId: r.account } : {}) }]),
  );
  return effect(ctx, input.ids, (s) => withEdits(s, patches));
};

interface Link {
  kind: "payback" | "transfer";
  action: "link" | "unlink";
  charge_id?: string;
  payback_id?: string;
}

export const linkEffect = async (
  { kind, action, charge_id: chargeId, payback_id: paybackId }: Link,
  ctx: ToolContext,
) => {
  if (kind !== "payback" || !chargeId || !paybackId) return [];
  return effect(ctx, [chargeId, paybackId], (s) => {
    const payback = currentRowId(s, paybackId);
    const charge = currentRowId(s, chargeId);
    const added: PaybackLink = {
      id: "preview",
      chargeId: charge,
      paybackId: payback,
      confirmed: true,
    };
    const others = (s.paybackLinks ?? []).filter((l) => l.paybackId !== payback);
    return withEdits(s, new Map(), action === "link" ? [...others, added] : others);
  });
};
