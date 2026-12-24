import type { Snapshot as CoreSnapshot } from "@finances/core";
import * as shared from "@finances/views/categories/merge";
import { brandSnapshot, coreSnapshot, type Snapshot } from "../../lib/merchant.ts";

export const mergeCategoryInto = (s: Snapshot, from: string, into: string): Snapshot =>
  brandSnapshot(shared.mergeCategoryInto(coreSnapshot(s), from, into) as CoreSnapshot);
