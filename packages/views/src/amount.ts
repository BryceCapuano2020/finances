import { parseMoneyInput } from "@finances/core";
import { type Params, text, type View } from "./context.ts";

export const amount: View = (_, params: Params = {}) => {
  const parsed = parseMoneyInput(text(params, "text") ?? "");
  return { cents: parsed.ok ? parsed.cents : null };
};
