import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import type { Case } from "../case.ts";

export const cases: Case[] = [
  { name: "core.formatSigned", args: [-123_456] },
  { name: "core.roomFigures", args: [demoSnapshot(), DEMO_TODAY] },
  { name: "core.unplannedFixedIds", args: [demoSnapshot(), DEMO_TODAY.slice(0, 7)] },
];
