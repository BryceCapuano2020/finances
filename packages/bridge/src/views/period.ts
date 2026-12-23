import { periodLimits as limitsOf, type Period } from "@finances/core";
import { type Input, isoDate, object } from "../input.ts";
import { presented, type View } from "./context.ts";

export const period = (params: Input): Period => {
  const value = object(params, "period");
  isoDate(value, "start");
  isoDate(value, "end");
  return value as unknown as Period;
};

export const periodLimits: View = (context) => limitsOf(presented(context), context.today);
