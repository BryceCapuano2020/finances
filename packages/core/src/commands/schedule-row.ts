import type { ChangeRecord } from "../changes/types.ts";
import type { ScheduleEntry } from "../schedule/index.ts";

/** A `schedule_entries` row. */
export const scheduleRecord = (entry: ScheduleEntry, now: string): ChangeRecord => ({
  id: entry.id,
  kind: entry.kind,
  name: entry.name,
  payees_json: JSON.stringify(entry.payees),
  category_id: entry.categoryId,
  account_id: entry.accountId,
  amount_cents: entry.amountCents,
  amount_varies: Number(entry.amountVaries),
  amount_from: entry.amountFrom,
  cadence_json: JSON.stringify(entry.cadence),
  anchor: entry.anchor,
  counts_from: entry.countsFrom ?? null,
  ends_on: entry.endsOn,
  state: entry.state,
  strength: entry.strength,
  dismissed_edits_json: JSON.stringify(entry.dismissedEdits),
  updated_at: now,
});

export const scheduleEntryOf = (row: ChangeRecord): ScheduleEntry => ({
  id: row.id as string,
  kind: row.kind as ScheduleEntry["kind"],
  name: row.name as string,
  payees: JSON.parse(row.payees_json as string),
  categoryId: row.category_id as string | null,
  accountId: row.account_id as string | null,
  amountCents: row.amount_cents as number,
  amountVaries: Boolean(row.amount_varies),
  amountFrom: (row.amount_from ?? null) as string | null,
  cadence: JSON.parse(row.cadence_json as string),
  anchor: row.anchor as string,
  ...(row.counts_from ? { countsFrom: row.counts_from as string } : {}),
  endsOn: row.ends_on as string | null,
  state: row.state as ScheduleEntry["state"],
  strength: row.strength as ScheduleEntry["strength"],
  dismissedEdits: JSON.parse(row.dismissed_edits_json as string),
});
