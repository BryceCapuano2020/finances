import {
  type Category,
  type ChangeActor,
  type ChangeBatch,
  type ChangeSummary,
  changeSummary,
  type NameOf,
  type Tag,
} from "@finances/core";

type ActorKind = ChangeActor["kind"];

export interface ActorView {
  kind: ActorKind;
  name: string;
}

const CATEGORY_FIELDS = new Set(["category_id", "into_id", "from_id"]);
const FLAG_FIELDS = new Set([
  "reviewed",
  "hidden",
  "disabled",
  "rollover",
  "confirmed",
  "dismissed",
  "count_as_spending",
  "category_override",
  "kind_from_user",
]);
const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export const nameLookup =
  (categories: Category[], tags: Tag[] = []): NameOf =>
  (field, value) => {
    if (CATEGORY_FIELDS.has(field)) {
      if (value === null) return "Uncategorized";
      return categories.find((c) => c.id === value)?.name ?? "Deleted category";
    }
    if (field === "tag_ids") {
      if (Array.isArray(value)) return value.length === 0 ? "None" : undefined;
      return tags.find((t) => t.id === value)?.name ?? "Deleted tag";
    }
    if (field === "value_json" && (value === "true" || value === "false"))
      return value === "true" ? "Yes" : "No";
    if (FLAG_FIELDS.has(field) && (value === 0 || value === 1 || typeof value === "boolean"))
      return value ? "Yes" : "No";
    return undefined;
  };

export const actorView = (actor: ChangeActor): ActorView => {
  if (actor.kind === "user") return { kind: "user", name: "You" };
  if (actor.kind === "rule") return { kind: "rule", name: actor.name };
  if (actor.kind === "agent") return { kind: "agent", name: actor.name };
  return { kind: "sync", name: actor.source === "plaid" ? "Plaid sync" : sentence(actor.source) };
};

export const batchSummaryWith = (
  batch: ChangeBatch,
  nameOf: NameOf,
  options: Parameters<typeof changeSummary>[2],
): ChangeSummary => {
  const summary = changeSummary(batch, nameOf, options);
  if (!batch.undoes) return summary;
  if (summary.to === "Created") return { ...summary, to: "Restored" };
  return { ...summary, what: `Undo ${summary.what}` };
};
