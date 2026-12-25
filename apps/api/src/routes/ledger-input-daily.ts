import {
  normalizeTagName,
  type SavedFilter,
  type SinkingFund,
  type TransactionQuery,
  tagNameProblem,
} from "@finances/core";
import type { BudgetSettingsInput, ViewSettings } from "../db/ledger-rows.ts";
import {
  type Fields,
  isBoolean,
  isCents,
  isDate,
  isName,
  isSignedCents,
  isString,
  listOf,
  nonEmpty,
  nullable,
  oneOf,
  parseFields,
  partial,
  shaped,
} from "./ledger-guards.ts";

const MAX_PICKS = 300;
const picks = listOf(isString, MAX_PICKS);

const queryFields: Fields<TransactionQuery> = {
  text: isString,
  accountIds: picks,
  categoryIds: picks,
  tagIds: picks,
  merchants: picks,
  exceptAccountIds: picks,
  exceptCategoryIds: picks,
  exceptTagIds: picks,
  exceptMerchants: picks,
  minCents: isSignedCents,
  maxCents: isSignedCents,
  from: isDate,
  to: isDate,
  reviewed: isBoolean,
  direction: oneOf("in", "out"),
  unmatched: isBoolean,
};

const filterFields: Fields<Omit<SavedFilter, "id">> = {
  name: isName,
  query: partial(queryFields),
};

const settingsFields: Fields<BudgetSettingsInput> = {
  savingsTargetCents: isCents,
  offCategoryIds: listOf(isString),
  bufferTargetCents: nullable(isCents),
  sinkingFunds: listOf(
    shaped<SinkingFund>({ categoryId: isString, targetCents: isCents, dueDate: isDate }),
  ),
};

const viewFields: Fields<ViewSettings> = {
  spendingChart: oneOf("flexible", "difference"),
  compareTo: oneOf("usual", "previous", "lastYear"),
};

export const parseViewSettings = (body: unknown) =>
  parseFields(body, viewFields, ["spendingChart", "compareTo"]) as ViewSettings | null;

export const parseTransferPair = (body: unknown) => {
  const pair = parseFields<{ outId: string; inId: string }>(body, { outId: isName, inId: isName }, [
    "outId",
    "inId",
  ]);
  return pair?.outId && pair.inId && pair.outId !== pair.inId
    ? { outId: pair.outId, inId: pair.inId }
    : null;
};

export const parseTagName = (body: unknown) => {
  const name = normalizeTagName(
    parseFields<{ name: string }>(body, { name: isName }, ["name"])?.name ?? "",
  );
  if (!name) return { error: "body needs a name" };
  const problem = tagNameProblem(name);
  return problem ? { error: problem } : { name };
};

export const parseTagIds = (body: unknown) =>
  parseFields<{ tagIds: string[] }>(body, { tagIds: listOf(isString) }, ["tagIds"])?.tagIds ?? null;

export const parseNewSavedFilter = (body: unknown) =>
  parseFields(body, filterFields, ["name", "query"]) as Omit<SavedFilter, "id"> | null;

export const parseSavedFilterPatch = (body: unknown) =>
  nonEmpty(parseFields(body, filterFields, []));

export const parseBudgetSettings = (body: unknown) =>
  parseFields(body, settingsFields, [
    "savingsTargetCents",
    "offCategoryIds",
    "sinkingFunds",
  ]) as BudgetSettingsInput | null;

const present = <T>(value: T | null | undefined | T[]) =>
  Array.isArray(value) && value.length === 0 ? undefined : (value ?? undefined);

const toNumber = (value: string | null) =>
  value === null ? undefined : value.trim() === "" ? Number.NaN : Number(value);

const toBoolean = (value: string | null) =>
  value === null ? undefined : value === "true" ? true : value === "false" ? false : value;

const PICK_PARAMS = [
  "accountId",
  "categoryId",
  "tagId",
  "merchant",
  "exceptAccountId",
  "exceptCategoryId",
  "exceptTagId",
  "exceptMerchant",
];

export const searchRefusal = (params: URLSearchParams): string =>
  PICK_PARAMS.some((key) => params.getAll(key).length > MAX_PICKS)
    ? `Choose ${MAX_PICKS} or fewer accounts, categories, tags or merchants in one filter`
    : "invalid search filters: dates need both from and to, amounts are integers";

export const parseSearchParams = (params: URLSearchParams): TransactionQuery | null => {
  const candidate = {
    text: params.get("text"),
    accountIds: params.getAll("accountId"),
    categoryIds: params.getAll("categoryId"),
    tagIds: params.getAll("tagId"),
    merchants: params.getAll("merchant"),
    exceptAccountIds: params.getAll("exceptAccountId"),
    exceptCategoryIds: params.getAll("exceptCategoryId"),
    exceptTagIds: params.getAll("exceptTagId"),
    exceptMerchants: params.getAll("exceptMerchant"),
    minCents: toNumber(params.get("minCents")),
    maxCents: toNumber(params.get("maxCents")),
    from: params.get("from"),
    to: params.get("to"),
    reviewed: toBoolean(params.get("reviewed")),
    direction: params.get("direction"),
    unmatched: toBoolean(params.get("unmatched")),
  };
  const defined = Object.fromEntries(
    Object.entries(candidate).flatMap(([key, value]) => {
      const kept = present(value);
      return kept === undefined ? [] : [[key, kept]];
    }),
  );
  const query = parseFields(defined, queryFields, []);
  if (!query || Boolean(query.from) !== Boolean(query.to)) return null;
  return query.from && query.to && query.from > query.to ? null : query;
};

export const parseStreamKey = (key: string) => (isName(key) ? key : null);

export const parseDecision = (body: unknown) =>
  parseFields<{ decision: "confirmed" | "rejected" }>(
    body,
    { decision: oneOf("confirmed", "rejected") },
    ["decision"],
  )?.decision ?? null;

export const parsePaybackLink = (body: unknown) => {
  const link = parseFields<{ chargeId: string; paybackId: string }>(
    body,
    { chargeId: isName, paybackId: isName },
    ["chargeId", "paybackId"],
  );
  return link?.chargeId && link.paybackId && link.chargeId !== link.paybackId
    ? { chargeId: link.chargeId, paybackId: link.paybackId }
    : null;
};
