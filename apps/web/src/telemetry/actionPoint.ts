import type { ActionPoint } from "@finances/core";
import { type Interaction, splitInteraction } from "./interactions.ts";
import type { ServerCost } from "./requests.ts";

const tenth = (ms: number): number => Math.round(ms * 10) / 10;

const blockingEnd = (interaction: Interaction, cost: ServerCost): number =>
  cost.settledAt > 0 ? cost.settledAt - interaction.startTime : 0;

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
    settledMs: tenth(Math.max(split.durationMs, blockingEnd(interaction, cost))),
    ...(cost.backgroundRequests > 0 && { backgroundRequests: cost.backgroundRequests }),
  };
};
