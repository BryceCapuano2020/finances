import type { Snapshot as CoreSnapshot } from "@finances/core";
import * as shared from "@finances/views/category-page-merge";
import { brandSnapshot, coreSnapshot, type Snapshot } from "../../lib/merchant.ts";

export const mergeCategoryInto = (s: Snapshot, from: string, into: string): Snapshot =>
  brandSnapshot(shared.mergeCategoryInto(coreSnapshot(s), from, into) as CoreSnapshot);

export const unmergeCategory = (
  current: Snapshot,
  before: Snapshot,
  from: string,
  into: string,
): Snapshot =>
  brandSnapshot(
    shared.unmergeCategory(coreSnapshot(current), coreSnapshot(before), from, into) as CoreSnapshot,
  );
