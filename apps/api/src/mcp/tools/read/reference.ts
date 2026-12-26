import {
  camelKeys,
  categoryObject,
  countTransactions,
  describePreferences,
  type PreferenceInfo,
  ruleActionsArgs,
  ruleStats,
  arg as s,
  snakeKeys,
  type TransactionQuery,
} from "@finances/core";
import { visibleFilters, visibleRules } from "../../limited.ts";
import { loadReference, loadSnapshot } from "./load.ts";
import { rulePage, rulePageOf } from "./pages.ts";
import { previewOf } from "./preview.ts";
import { CURRENCY, FORMAT, readTool, THIRD_PARTY_TEXT } from "./tool.ts";

const KNOWN_ACTIONS = Object.keys(camelKeys(ruleActionsArgs));

const known = (actions: object) =>
  Object.fromEntries(Object.entries(actions).filter(([key]) => KNOWN_ACTIONS.includes(key)));

const SECTIONS = ["categories", "tags", "rules", "saved_filters", "preferences"] as const;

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
  transaction_count: s.opt(s.int(0)),
});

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
        matches: s.opt(s.int(0)),
        unused: s.opt(s.bool()),
        duplicate_of: s.opt(s.str()),
        blocked_by: s.opt(s.str()),
      }),
    ),
  ),
  saved_filters: s.opt(s.arr(s.obj({ id: s.str(), name: s.str(), query: s.json() }))),
  preferences: s.opt(s.arr(preference)),
  rule_page: s.opt(rulePage),
  preview: s.opt(s.obj({ matches: s.int(0), transaction_ids: s.arr(s.str()) })),
});

const asSavedArgs = ({
  accountIds: account,
  categoryIds: category,
  tagIds: tag,
  exceptAccountIds: except_account,
  exceptCategoryIds: except_category,
  exceptTagIds: except_tag,
  exceptMerchants: except_merchants,
  minCents: min_cents,
  maxCents: max_cents,
  ...rest
}: TransactionQuery) =>
  Object.fromEntries(
    Object.entries({
      ...rest,
      min_cents,
      max_cents,
      account,
      category,
      tag,
      except_account,
      except_category,
      except_tag,
      except_merchants,
    }).filter(([, v]) => v !== undefined),
  );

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

export const getReference = readTool({
  name: "get_reference",
  title: "Categories, tags, rules, filters and preferences",
  description: `Categories, tags, rules, saved filters and preferences with ids. Other tools take the ids, or names matched loosely. ${THIRD_PARTY_TEXT}`,
  input: s.obj({
    sections: s.opt(s.arr(s.oneOf(SECTIONS))),
    preview_rule: s.describe(
      s.opt(s.obj({ id: s.opt(s.str()), criteria: s.json(), actions: s.opt(s.json()) })),
      "What an unsaved save_rule would match, sections off unless asked. id: rule being edited",
    ),
    rule: s.describe(s.opt(s.str()), "A rule's page by id, sections off unless asked"),
    response_format: FORMAT,
  }),
  output,
  async run(input, ctx) {
    const wanted = new Set(input.sections ?? (input.preview_rule || input.rule ? [] : SECTIONS));
    const detailed = input.response_format === "detailed";
    const snapshot = await loadReference(ctx);
    const [rules, filters, preferences] = await Promise.all([
      wanted.has("rules") ? ctx.ledger.rules().then((r) => visibleRules(ctx, r)) : [],
      wanted.has("saved_filters")
        ? ctx.ledger.savedFilters().then((f) => visibleFilters(ctx, f))
        : [],
      wanted.has("preferences") ? ctx.ledger.preferences() : null,
    ]);
    const used =
      detailed && rules.length && ctx.connection.accountIds === "all"
        ? new Map(
            ruleStats(await loadSnapshot(ctx), rules).map((u) => [
              u.id,
              {
                matches: u.matchIds.length,
                unused: u.unused,
                ...(u.duplicateOf ? { duplicate_of: u.duplicateOf } : {}),
                ...(u.blockedBy ? { blocked_by: u.blockedBy } : {}),
              },
            ]),
          )
        : null;
    const counts =
      detailed && wanted.has("categories")
        ? countTransactions((await loadSnapshot(ctx)).transactions)
        : null;
    const preview = input.preview_rule
      ? await previewOf(ctx, await loadSnapshot(ctx), input.preview_rule)
      : null;
    return {
      currency: CURRENCY,
      ...(preview ? { preview } : {}),
      ...(input.rule === undefined ? {} : { rule_page: await rulePageOf(ctx, input.rule) }),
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
              ...(counts ? { transaction_count: counts.get(c.id) ?? 0 } : {}),
            })),
          }
        : {}),
      ...(wanted.has("tags")
        ? { tags: (snapshot.tags ?? []).map((t) => ({ id: t.id, name: t.name })) }
        : {}),
      ...(wanted.has("rules")
        ? {
            rules: rules.map((r, position) => ({
              ...used?.get(r.id),
              id: r.id,
              position,
              criteria: snakeKeys(r.criteria) as never,
              actions: snakeKeys(known(r.actions)) as never,
            })),
          }
        : {}),
      ...(wanted.has("saved_filters")
        ? {
            saved_filters: filters.map((f) => ({
              id: f.id,
              name: f.name,
              query: asSavedArgs(f.query) as never,
            })),
          }
        : {}),
      ...(preferences
        ? { preferences: describePreferences(preferences).map(describedPreference) }
        : {}),
    };
  },
});
