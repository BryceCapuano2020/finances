import type { IsoDate, ProposedEdit, ScheduleRow } from "@finances/core";
import * as shared from "@finances/views/schedule-text";
import { formatDollars, formatNet } from "./format.ts";

export { dateText, endedText, problemText } from "@finances/views/schedule-text";

const money = { formatDollars, formatNet };

export const amountText = (row: ScheduleRow): string => shared.amountText(money, row);

export const cadenceText = (row: ScheduleRow, today: IsoDate): string =>
  shared.cadenceText(money, row, today);

export const editText = (edit: ProposedEdit, today: IsoDate): string =>
  shared.editText(money, edit, today);
