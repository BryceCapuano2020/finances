import type { ActionPoint } from "@finances/core";
import { type Interaction, splitInteraction } from "./interactions.ts";
import type { ServerCost } from "./requests.ts";

const tenth = (ms: number): number => Math.round(ms * 10) / 10;

export const buildActionPoint = (interaction: Interaction, cost: ServerCost): ActionPoint => {
  const split = splitInteraction(interaction);
  return {
    kind: "action",
    action: interaction.action,
    durationMs: tenth(split.durationMs),
    inputDelayMs: tenth(split.inputDelayMs),
    processingMs: tenth(split.processingMs),
    presentationMs: tenth(split.presentationMs),
    requests: cost.requests,
    serverMs: tenth(cost.serverMs),
    settledMs: tenth(
      cost.requests > 0
        ? Math.max(split.durationMs, cost.settledAt - interaction.startTime)
        : split.durationMs,
    ),
  };
};
