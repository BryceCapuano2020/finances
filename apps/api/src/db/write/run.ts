import type { ChangeActor, Command, CommandError, Plan } from "@finances/core";
import type { ChangeLog } from "../changes/capture.ts";
import { opCapture, opStatement, readRow } from "./sql.ts";

type CommandOutcome = { ok: true; plan: Plan } | ({ ok: false } & CommandError);

interface RunOptions {
  dryRun?: boolean;
  actor?: ChangeActor;
}

export interface CommandRunner {
  run<Input>(command: Command<Input>, raw: unknown, options?: RunOptions): Promise<CommandOutcome>;
}

export const commandRunner = (
  db: D1Database,
  log: ChangeLog,
  now: () => string,
): CommandRunner => ({
  async run(command, raw, options = {}) {
    const parsed = command.parse(raw);
    if (!parsed.ok) return { ok: false, code: "invalid_input", message: parsed.error };
    const rows = await Promise.all(command.reads(parsed.value).map((ref) => readRow(db, ref)));
    const planned = command.plan(rows, parsed.value, now());
    if (!planned.ok || options.dryRun) return planned;
    const { ops } = planned.plan;
    await log.write(
      ops.map(opCapture),
      ops.map((op) => opStatement(db, op)),
      options.actor ? { actor: options.actor } : {},
    );
    return planned;
  },
});
