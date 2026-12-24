import { DEMO_TODAY, demoSnapshot, todayIso } from "@finances/core";
import { demoInsights, demoSavedFilters } from "@finances/views/demo-lists";
import { version } from "../package.json";
import { type Input, text } from "./input.ts";

export const methods: Record<string, (input: Input) => object> = {
  version: () => ({ version }),
  today: (input) => ({ today: todayIso(new Date(), text(input, "timeZone")) }),
  demo: () => ({
    text: JSON.stringify({
      ...demoSnapshot(),
      savedFilters: demoSavedFilters(),
      insights: demoInsights(),
    }),
    today: DEMO_TODAY,
  }),
};
