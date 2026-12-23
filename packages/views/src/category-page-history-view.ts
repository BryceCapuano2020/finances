import { type ChangeBatch, type ObjectRef, objectRows } from "@finances/core";
import { actorView, batchSummaryWith, nameLookup } from "./category-page-history.ts";
import { type Params, prepare, text, type View } from "./context.ts";
import { localDay, shortDate } from "./dates.ts";

const batchesOf = (params: Params): ChangeBatch[] => {
  const page = text(params, "page");
  if (!page) return [];
  const read = JSON.parse(page) as { batches?: ChangeBatch[] };
  return read.batches ?? [];
};

export const objectHistory: View = (context, params: Params = {}) => {
  const view = prepare(context, params);
  const { snapshot, money } = view;
  const object = { kind: params.kind, id: params.id } as ObjectRef;
  const nameOf = nameLookup(snapshot.categories, snapshot.tags);
  const batches = batchesOf(params).filter(
    (b) => b.counts !== undefined || objectRows(b, object).length > 0,
  );
  return {
    empty: batches.length === 0 ? "No changes yet" : null,
    rows: batches.map((b) => {
      const { what, field, from, to } = batchSummaryWith(b, nameOf, { cents: !money.whole });
      const actor = actorView(b.actor);
      return {
        id: b.id,
        date: shortDate(localDay(b.at)),
        field: field ?? null,
        from: from ?? null,
        to: to ?? null,
        what,
        actor: actor.kind === "rule" ? "Rule" : actor.name,
        state: b.undoneBy ? "Undone" : null,
        undo: !b.undoneBy && !b.counts,
      };
    }),
  };
};
