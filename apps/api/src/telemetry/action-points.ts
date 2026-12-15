import { type ActionPoint, isActionName } from "@finances/core";
import { boundedNumber } from "../parse.ts";

export const MAX_POINTS = 50;

const milliseconds = boundedNumber({ min: 0, max: 60_000 });

const NUMBER_FIELDS = [
  "durationMs",
  "inputDelayMs",
  "processingMs",
  "presentationMs",
  "requests",
  "serverMs",
] as const;

const parseActionPoint = (raw: unknown): ActionPoint | null => {
  if (typeof raw !== "object" || raw === null) return null;
  const input = raw as Record<string, unknown>;
  if (typeof input.action !== "string" || !isActionName(input.action)) return null;
  const numbers = NUMBER_FIELDS.map((field) => milliseconds(input[field]));
  const settled = input.settledMs === undefined ? numbers[0] : milliseconds(input.settledMs);
  const background =
    input.backgroundRequests === undefined ? 0 : milliseconds(input.backgroundRequests);
  if (numbers.includes(null) || settled === null || background === null) return null;
  const [durationMs, inputDelayMs, processingMs, presentationMs, requests, serverMs] =
    numbers as number[];
  return {
    kind: "action",
    action: input.action,
    durationMs,
    inputDelayMs,
    processingMs,
    presentationMs,
    requests,
    serverMs,
    settledMs: settled,
    ...(background > 0 && { backgroundRequests: background }),
  } as ActionPoint;
};

export const parseActionPoints = (body: unknown): ActionPoint[] =>
  Array.isArray(body)
    ? body
        .slice(0, MAX_POINTS)
        .map(parseActionPoint)
        .filter((p): p is ActionPoint => p !== null)
    : [];
