import { periodLimits as limitsOf } from "@finances/core";
import { presented, type View } from "./context.ts";

export const periodLimits: View = (context) => limitsOf(presented(context), context.today);
