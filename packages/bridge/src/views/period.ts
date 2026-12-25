import { historyLimits, periodLimits as loadedLimits } from "@finances/core";
import { presented, type View } from "./context.ts";

export const periodLimits: View = (context, params) => {
  const limits = params.history === true ? historyLimits : loadedLimits;
  return limits(presented(context), context.today);
};
