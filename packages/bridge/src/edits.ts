import type { TransactionQuery } from "@finances/core";
import { accountMakers } from "./account-edits.ts";
import { activityMakers } from "./activity-edits.ts";
import { entryMakers } from "./add-entry.ts";
import { addBillChange, recurringChange } from "./bills.ts";
import { budgetMakers } from "./budget-edits.ts";
import { categoryMakers } from "./category-edits.ts";
import type { Change } from "./change.ts";
import { connectionMakers } from "./connection-edits.ts";
import { deleteChange } from "./delete.ts";
import { displayMakers } from "./display-edits.ts";
import { flag, type Input, num, text } from "./input.ts";
import { linkChange } from "./link.ts";
import { deleteFilterChange, dismissInsightChange, saveFilterChange } from "./lists.ts";
import { objectMakers } from "./object-edits.ts";
import { patchChange, type TxPatch, type Verb } from "./patch.ts";
import { preferencesChange } from "./preference-changes.ts";
import { paybackChange, ruleChange, type Visit } from "./review-changes.ts";
import { rowsChange } from "./rows.ts";
import { ruleMakers } from "./rule-edits.ts";
import { sampleChange } from "./sample.ts";
import { scheduleMakers } from "./schedule-edits.ts";
import { settingsMakers } from "./settings-edits.ts";
import { splitChange } from "./split.ts";
import { addTag, tagRows, tagsChange } from "./tags.ts";
import type { World } from "./world.ts";

export interface Making {
  world: World;
  today: string;
  localId: string;
  undo: (token: number) => Change;
}

const list = <T>(input: Input, key: string): T[] => {
  const value = input[key];
  if (!Array.isArray(value)) throw new Error(`${key} must be a list`);
  return value as T[];
};

const patch = ({ world, today }: Making, input: Input): Change => {
  const set = input.set as TxPatch | undefined;
  if (!set) throw new Error("set must be an object");
  if (set.date !== undefined && set.date > today) throw new Error("date cannot be after today");
  return patchChange(world, list<string>(input, "ids"), set, input.verb as Verb | undefined);
};

export type Makers = Record<string, (making: Making, input: Input) => Change>;

export const makers: Makers = {
  ...budgetMakers,
  ...scheduleMakers,
  ...accountMakers,
  ...objectMakers,
  patch,
  delete: ({ world }, input) => deleteChange(world, text(input, "id")),
  review: ({ world }, input) =>
    patchChange(world, [text(input, "id")], { reviewed: flag(input, "reviewed") }),
  tags: ({ world }, input) => tagsChange(world, text(input, "id"), list(input, "tagIds")),
  addTag: ({ world, localId }, input) => addTag(world, text(input, "name"), localId),
  patchRows: ({ world }, input) => {
    if (!input.set) throw new Error("set must be an object");
    return rowsChange(world, list<string>(input, "ids"), input.set as TxPatch);
  },
  tagRows: ({ world }, input) => tagRows(world, list(input, "ids"), text(input, "tagId")),
  split: ({ world }, input) => splitChange(world, text(input, "id"), list(input, "lines")),
  saveFilter: ({ localId }, input) =>
    saveFilterChange(text(input, "name"), input.query as TransactionQuery, localId),
  deleteFilter: ({ world, localId }, input) =>
    deleteFilterChange(world, text(input, "id"), localId),
  dismissInsight: ({ world }, input) => dismissInsightChange(world, text(input, "key")),
  addBill: ({ world }, input) => addBillChange(world, text(input, "id")),
  recurring: ({ world }, input) => recurringChange(world, text(input, "id"), flag(input, "on")),
  link: ({ world, localId }, input) =>
    linkChange(
      world,
      text(input, "id"),
      input.chargeId == null ? null : text(input, "chargeId"),
      localId,
    ),
  payback: ({ world, localId }, input) =>
    paybackChange(
      world,
      text(input, "id"),
      text(input, "chargeId"),
      text(input, "paybackId"),
      localId,
    ),
  rule: ({ world, localId }, input) =>
    ruleChange(world, text(input, "id"), list<Visit>(input, "visit"), localId),
  preferences: (_, input) => {
    if (!input.set) throw new Error("set must be an object");
    return preferencesChange(input.set as Parameters<typeof preferencesChange>[0]);
  },
  sample: ({ world }) => sampleChange(world),
  undo: ({ undo }, input) => undo(num(input, "token")),
  ...activityMakers,
  ...entryMakers,
  ...ruleMakers,
  ...categoryMakers,
  ...connectionMakers,
  ...displayMakers,
  ...settingsMakers,
};
