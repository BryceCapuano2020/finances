import type { ChangeBatch, ChangeGroup, ChangeRow, NameOf } from "@finances/core";
import * as log from "@finances/views/activity/log";
import { shownFormat } from "./format.ts";

export {
  actorView,
  applyGroupUndo,
  applyUndo,
  dayLabel,
  dayOf,
  demoUndo,
  entriesByDay,
  feedTitle,
  groupCount,
  groupId,
  groupUndoBatch,
  isRunBatch,
  type Money,
  markUndone,
  nameLookup,
  PREVIEW_ROWS,
  sessionKey,
  sessionPending,
  shownBatches,
  skippedLabel,
  timeLabel,
  type UndoResult,
  undoneAt,
  undoRefusal,
} from "@finances/views/activity/log";

export const batchMoney = (batch: ChangeBatch) => log.batchMoney(batch, shownFormat());

export const batchSummary = (batch: ChangeBatch, nameOf: NameOf) =>
  log.batchSummary(batch, nameOf, shownFormat());

export const historySummary = (batch: ChangeBatch, nameOf: NameOf) =>
  log.historySummary(batch, nameOf, shownFormat());

export const detailViews = (rows: ChangeRow[], nameOf: NameOf) =>
  log.detailViews(rows, nameOf, shownFormat());

export const groupSummary = (group: ChangeGroup, nameOf: NameOf) =>
  log.groupSummary(group, nameOf, shownFormat());

export const createdValue = (group: ChangeGroup, nameOf: NameOf) =>
  log.createdValue(group, nameOf, shownFormat());

export const laterBlocker = (undone: ChangeBatch[], batches: ChangeBatch[], nameOf: NameOf) =>
  log.laterBlocker(undone, batches, nameOf, shownFormat());
