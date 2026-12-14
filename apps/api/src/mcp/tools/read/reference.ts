import {
  categoryObject,
  describePreferences,
  goalObject,
  type PreferenceInfo,
  type Snapshot,
  arg as s,
  snakeKeys,
} from "@finances/core";
import { loadReference } from "./load.ts";
import { CURRENCY, FORMAT, readTool, THIRD_PARTY_TEXT } from "./tool.ts";

const SECTIONS = ["categories", "tags", "rules", "goals", "saved_filters", "preferences"] as const;

const category = s.obj({
  ...s.pick(categoryObject, {
    id: "id",
    name: "name",
    group: "group",
    kind: "kind",
    disabled: "disabled",
  }),
  variability: s.opt(s.nullable(s.str())),
  rollover: s.opt(s.bool()),
  emoji: s.opt(s.str()),
});

const goal = s.obj(
  s.pick(goalObject, {
    id: "id",
    name: "name",
    target_cents: "targetCents",
    current_cents: "currentCents",
    monthly_planned_cents: "monthlyPlannedCents",
    account_ids: "accountIds",
    target_month: "targetMonth",
  }),
);

const preference = s.obj({
  key: s.str(),
  value: s.json(),
  label: s.str(),
  description: s.str(),
  type: s.oneOf(["boolean", "enum", "number"]),
  default: s.json(),
  values: s.opt(s.arr(s.str())),
  min: s.opt(s.num()),
  max: s.opt(s.num()),
});

const output = s.obj({
  currency: s.str(),
  categories: s.opt(s.arr(category)),
  tags: s.opt(s.arr(s.obj({ id: s.str(), name: s.str() }))),
  rules: s.opt(
    s.arr(
      s.obj({
        id: s.str(),
        position: s.int(0),
        criteria: s.describe(s.json(), "The save_rule criteria shape"),
        actions: s.describe(s.json(), "The save_rule actions shape"),
      }),
    ),
  ),
  goals: s.opt(s.arr(goal)),
  saved_filters: s.opt(s.arr(s.obj({ id: s.str(), name: s.str(), query: s.json() }))),
  preferences: s.opt(s.arr(preference)),
});

const describedPreference = (p: PreferenceInfo) => ({
  key: p.key,
  value: p.value as never,
  label: p.label,
  description: p.description,
  type: p.type,
  default: p.default,
  ...(p.type === "enum" ? { values: [...p.values] } : {}),
  ...(p.type === "number" ? { min: p.min, max: p.max } : {}),
});

const goalRow = (g: Snapshot["goals"][number]) => ({
  id: g.id,
  name: g.name,
  target_cents: g.targetCents,
  current_cents: g.currentCents,
  monthly_planned_cents: g.monthlyPlannedCents,
  account_ids: g.accountIds ?? [],
  target_month: g.targetMonth ?? null,
});

export const getReference = readTool({
  name: "get_reference",
  title: "Categories, tags, rules, goals, filters and preferences",
  description: `Lists categories, tags, rules, goals, saved filters and preferences with their ids. Pass the ids to other tools, or pass names and they are matched loosely. ${THIRD_PARTY_TEXT}`,
  input: s.obj({ sections: s.opt(s.arr(s.oneOf(SECTIONS))), response_format: FORMAT }),
  output,
  async run(input, ctx) {
    const wanted = new Set(input.sections ?? SECTIONS);
    const detailed = input.response_format === "detailed";
    const snapshot = await loadReference(ctx);
    const [rules, filters, preferences] = await Promise.all([
      wanted.has("rules") ? ctx.ledger.rules() : [],
      wanted.has("saved_filters") ? ctx.ledger.savedFilters() : [],
      wanted.has("preferences") ? ctx.ledger.preferences() : null,
    ]);
    return {
      currency: CURRENCY,
      ...(wanted.has("categories")
        ? {
            categories: snapshot.categories.map((c) => ({
              id: c.id,
              name: c.name,
              group: c.group,
              kind: c.kind,
              disabled: c.disabled,
              ...(detailed
                ? { variability: c.variability, rollover: c.rollover, emoji: c.emoji }
                : {}),
            })),
          }
        : {}),
      ...(wanted.has("tags")
        ? { tags: (snapshot.tags ?? []).map((t) => ({ id: t.id, name: t.name })) }
        : {}),
      ...(wanted.has("rules")
        ? {
            rules: rules.map((r, position) => ({
              id: r.id,
              position,
              criteria: snakeKeys(r.criteria) as never,
              actions: snakeKeys(r.actions) as never,
            })),
          }
        : {}),
      ...(wanted.has("goals") ? { goals: snapshot.goals.map(goalRow) } : {}),
      ...(wanted.has("saved_filters")
        ? {
            saved_filters: filters.map((f) => ({
              id: f.id,
              name: f.name,
              query: f.query as never,
            })),
          }
        : {}),
      ...(preferences
        ? { preferences: describePreferences(preferences).map(describedPreference) }
        : {}),
    };
  },
});
