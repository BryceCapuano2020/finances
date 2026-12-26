import { type Arg, type Args, validateArgs } from "../objects/args.ts";
import { camelKeys } from "../objects/rule.ts";
import { type Created, created, existence, optionalId, upsert } from "./save-items.ts";
import { type Command, refused } from "./types.ts";

const queryFields = {
  text: { kind: "text", maxLength: 200, optional: true },
  from: { kind: "date", optional: true },
  to: { kind: "date", optional: true },
  min_cents: { kind: "cents", optional: true },
  max_cents: { kind: "cents", optional: true },
  reviewed: { kind: "boolean", optional: true },
  direction: { kind: "enum", values: ["in", "out"], optional: true },
  unmatched: { kind: "boolean", optional: true },
} as const satisfies Args;

const refList = {
  kind: "list",
  of: { kind: "text", maxLength: 200 },
  maxItems: 50,
  optional: true,
} as const satisfies Arg;
const idList = {
  kind: "list",
  of: { kind: "id" },
  maxItems: 50,
  optional: true,
} as const satisfies Arg;

export const saveSavedFilterArgs: Args = {
  ...optionalId,
  name: { kind: "text", maxLength: 100, optional: true },
  query: {
    kind: "object",
    optional: true,
    description: "Replaces the whole query. Account, category and tag take ids or names",
    fields: {
      ...queryFields,
      account: refList,
      category: refList,
      tag: refList,
      merchants: refList,
      except_account: refList,
      except_category: refList,
      except_tag: refList,
      except_merchants: refList,
    },
  },
};

export interface FilterSave extends Created {
  name?: string;
  query?: Record<string, unknown>;
}

const filterArgs: Args = {
  ...created,
  name: saveSavedFilterArgs.name as Args[string],
  query: {
    kind: "object",
    optional: true,
    fields: {
      ...queryFields,
      account_ids: idList,
      category_ids: refList,
      tag_ids: idList,
      merchants: refList,
      except_account_ids: idList,
      except_category_ids: refList,
      except_tag_ids: idList,
      except_merchants: refList,
    },
  },
};

export const saveSavedFilter: Command<FilterSave> = {
  name: "save_saved_filter",
  object: "saved_filter",
  destructive: false,
  parse: (raw) => validateArgs<FilterSave>(filterArgs, raw),
  reads: ({ id }) => [{ table: "saved_filters", key: { id } }],
  plan([current = null], input) {
    const refusal = existence(current, input, "saved filter");
    if (refusal) return refusal;
    if (!current && (!input.name?.trim() || !input.query))
      return refused("invalid_input", "name and query are required");
    return upsert("saved_filters", input.id, {
      name: input.name?.trim() ?? current?.name ?? "",
      query_json: input.query
        ? JSON.stringify(camelKeys(input.query))
        : (current?.query_json ?? "{}"),
    });
  },
};
