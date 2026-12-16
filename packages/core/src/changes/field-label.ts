const FIELD_LABELS: Record<string, string> = {
  category_id: "Category",
  into_id: "Merged into",
  from_id: "Merged from",
  grp: "Group",
  user_name: "Name",
  planned_cents: "Planned",
  rollover_cents: "Rollover",
  count_as_spending: "Counts as spending",
  tag_ids: "Tags",
  criteria_json: "Match",
  actions_json: "Actions",
};

const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export const fieldLabel = (field: string): string =>
  FIELD_LABELS[field] ??
  sentence(
    field
      .replace(/_json$/, "")
      .replace(/_cents$/, "")
      .replaceAll("_", " "),
  );
