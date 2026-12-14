import type { Command, CommandError } from "@finances/core";
import type { CommandRunner, RunOptions } from "./run.ts";

const CHUNK_SIZE = 200;

interface ChunkOptions extends RunOptions {
  size?: number;
}

type ChunksOutcome =
  | { ok: true; changeIds: string[]; count: number }
  | ({ ok: false; changeIds: string[] } & CommandError);

export interface ChunkRunner {
  runChunks<Item, Input>(
    command: Command<Input>,
    items: Item[],
    toInput: (chunk: Item[]) => unknown,
    options?: ChunkOptions,
  ): Promise<ChunksOutcome>;
}

export const chunked = <T>(items: T[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );

export const chunkRunner = (commands: CommandRunner): ChunkRunner => ({
  async runChunks(command, items, toInput, { size = CHUNK_SIZE, ...options } = {}) {
    const changeIds: string[] = [];
    let count = 0;
    for (const chunk of chunked(items, size)) {
      const outcome = await commands.run(command, toInput(chunk), options);
      if (!outcome.ok) return { ...outcome, changeIds };
      count += outcome.plan.count;
      if (outcome.plan.changeId) changeIds.push(outcome.plan.changeId);
    }
    return { ok: true, changeIds, count };
  },
});
