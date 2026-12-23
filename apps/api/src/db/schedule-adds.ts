import { asAdded, saveScheduleEntry } from "@finances/core";
import type { LedgerReads } from "./ledger-read.ts";
import type { ScheduleReads } from "./ledger-schedule.ts";
import type { CommandRunner } from "./write/run.ts";

const FIRST_DAY = "1970-01-01";

const addsAnEntry = (raw: unknown) => {
  const parsed = saveScheduleEntry.parse(raw);
  return parsed.ok && parsed.value.entries.some((e) => e.create) ? parsed.value.today : undefined;
};

export const scheduleAdds = (
  commands: CommandRunner,
  reads: Pick<LedgerReads, "snapshot">,
  entries: ScheduleReads["scheduleEntries"],
): CommandRunner => ({
  async run(command, raw, options) {
    const today = command.name === saveScheduleEntry.name ? addsAnEntry(raw) : undefined;
    if (!today) return commands.run(command, raw, options);
    const { transactions } = await reads.snapshot(FIRST_DAY, today);
    const added = asAdded(raw, await entries(), transactions);
    return commands.run(command, added, options);
  },
});
