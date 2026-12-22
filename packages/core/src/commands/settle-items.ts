import type { ChangeRecord } from "../changes/types.ts";
import { type Args, argOf, validateArgs } from "../objects/args.ts";
import type { Property } from "../objects/define.ts";
import { preferencesObject } from "../objects/preferences.ts";
import { type Preferences, parsePreferencePatch } from "../preferences/registry.ts";
import { type Command, type Op, type RowRef, refused } from "./types.ts";

interface Decision {
  recurring?: { stream_key: string; decision: "confirmed" | "rejected" };
  insight?: { key: string };
}

export const decideArgs: Args = {
  recurring: {
    kind: "object",
    optional: true,
    fields: {
      stream_key: { kind: "id" },
      decision: { kind: "enum", values: ["confirmed", "rejected"] },
    },
  },
  insight: { kind: "object", optional: true, fields: { key: { kind: "id" } } },
};

const recurringOp = (
  entry: ChangeRecord | null,
  { stream_key, decision }: NonNullable<Decision["recurring"]>,
  now: string,
): Op =>
  entry
    ? {
        kind: "update",
        table: "schedule_entries",
        key: { id: stream_key },
        values: {
          state: decision === "confirmed" ? "confirmed" : "dismissed",
          strength: null,
          ...(decision === "confirmed" ? { ends_on: null } : {}),
          updated_at: now,
        },
      }
    : {
        kind: "upsert",
        table: "recurring_decisions",
        key: { stream_key },
        values: { decision, decided_at: now },
      };

export const decide: Command<Decision> = {
  name: "decide",
  object: "decision",
  destructive: false,
  parse: (raw) => validateArgs<Decision>(decideArgs, raw),
  reads: ({ recurring, insight }) => [
    ...(recurring
      ? [
          { table: "recurring_decisions", key: { stream_key: recurring.stream_key } },
          { table: "schedule_entries", key: { id: recurring.stream_key } },
        ]
      : []),
    ...(insight ? [{ table: "insights", key: { key: insight.key } }] : []),
  ],
  plan(rows, { recurring, insight }, now) {
    if (!recurring && !insight) return refused("invalid_input", "give recurring or insight");
    if (insight && !rows.at(-1)) return refused("not_found", "insight not found");
    const ops: Op[] = [
      ...(recurring ? [recurringOp(rows[1] ?? null, recurring, now)] : []),
      ...(insight
        ? [
            {
              kind: "update" as const,
              table: "insights",
              key: { key: insight.key },
              values: { dismissed_at: now },
            },
          ]
        : []),
    ];
    return { ok: true, plan: { ops } };
  },
};

const DELETABLE = {
  rule: "rules",
  tag: "tags",
  saved_filter: "saved_filters",
} as const;

interface Deletion {
  kind: keyof typeof DELETABLE;
  id: string;
  tagged?: string[];
}

export const deleteItemArgs: Args = {
  kind: { kind: "enum", values: Object.keys(DELETABLE) },
  id: { kind: "id" },
};

export const deleteItem: Command<Deletion> = {
  name: "delete_item",
  object: "rule",
  destructive: true,
  parse: (raw) =>
    validateArgs<Deletion>({ ...deleteItemArgs, tagged: { kind: "refs", optional: true } }, raw),
  reads: ({ kind, id, tagged = [] }): RowRef[] => [
    { table: DELETABLE[kind], key: { id } },
    ...tagged.map((t) => ({ table: "transaction_tags", key: { transaction_id: t } })),
  ],
  plan([current, ...tags], { kind, id, tagged = [] }) {
    if (!current) return refused("not_found", `${kind.replace("_", " ")} not found`);
    const untag = tagged.map(
      (t, i): Op => ({
        kind: "upsert",
        table: "transaction_tags",
        key: { transaction_id: t },
        values: { tag_ids: ((tags[i]?.tag_ids ?? []) as string[]).filter((x) => x !== id) },
      }),
    );
    return {
      ok: true,
      plan: { ops: [...untag, { kind: "delete", table: DELETABLE[kind], key: { id } }] },
    };
  },
};

interface PreferenceEdit {
  values: Partial<Preferences>;
}

export const setPreferencesArgs: Args = {
  values: {
    kind: "object",
    fields: Object.fromEntries(
      Object.keys(preferencesObject.properties).map((k) => [
        k,
        argOf(preferencesObject.properties[k] as Property, { optional: true }),
      ]),
    ),
  },
};

export const setPreferences: Command<PreferenceEdit> = {
  name: "set_preferences",
  object: "preferences",
  destructive: false,
  parse(raw) {
    const parsed = validateArgs<{ values: unknown }>(setPreferencesArgs, raw);
    if (!parsed.ok) return parsed;
    const patch = parsePreferencePatch(parsed.value.values);
    return patch.ok ? { ok: true, value: { values: patch.patch } } : patch;
  },
  reads: ({ values }) => Object.keys(values).map((key) => ({ table: "preferences", key: { key } })),
  plan: (_, { values }) => ({
    ok: true,
    plan: {
      ops: Object.entries(values).map(([key, value]) => ({
        kind: "upsert",
        table: "preferences",
        key: { key },
        values: { value_json: JSON.stringify(value) },
      })),
    },
  }),
};
