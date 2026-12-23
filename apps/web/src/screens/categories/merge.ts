import {
  mergeCategoryInto as merge,
  unmergeCategory as unmerge,
} from "@finances/views/categories/merge";
import type { Snapshot } from "../../lib/merchant.ts";

export const mergeCategoryInto = merge as unknown as (
  s: Snapshot,
  from: string,
  into: string,
) => Snapshot;

export const unmergeCategory = unmerge as unknown as (
  current: Snapshot,
  before: Snapshot,
  from: string,
  into: string,
) => Snapshot;
