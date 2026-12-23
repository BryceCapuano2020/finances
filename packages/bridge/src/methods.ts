import { DEMO_TODAY, demoSnapshot, todayIso } from "@finances/core";
import { version } from "../package.json";
import { type Input, text } from "./input.ts";

export const methods: Record<string, (input: Input) => object> = {
  version: () => ({ version }),
  today: (input) => ({ today: todayIso(new Date(), text(input, "timeZone")) }),
  demo: () => ({ text: JSON.stringify(demoSnapshot()), today: DEMO_TODAY }),
};
