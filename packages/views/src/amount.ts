import { centsToInput, parseMoneyInput } from "@finances/core";
import { type Params, text, type View } from "./context.ts";

const read = (typed: string): number | null => {
  const parsed = parseMoneyInput(typed);
  return parsed.ok ? parsed.cents : null;
};

export const amount: View = (_, params: Params = {}) => {
  const cents = typeof params.cents === "number" ? params.cents : read(text(params, "text") ?? "");
  return { cents, text: cents === null ? "" : centsToInput(cents) };
};
