import { closableByHand, closingWorth, differenceCents } from "@finances/core";
import { type Params, prepare, text, type View } from "./context.ts";

export const accountClose: View = (context, params: Params = {}) => {
  const { accounts, money } = prepare(context, params);
  const id = text(params, "id") ?? "";
  if (!closableByHand(accounts, id)) return { closing: null };
  const { now, after } = closingWorth(accounts, id);
  const change = differenceCents(after, now, money.whole);
  const signed = change ? `${change > 0 ? "+" : "-"}${money.formatDollars(change)}` : null;
  const figure = (label: string, value: string, tone: "in" | "caution" | null = null) => ({
    label,
    value,
    tone,
  });
  return {
    closing: {
      figures: [
        figure("Now", money.formatBalance(now)),
        figure("After", money.formatBalance(after)),
        ...(signed ? [figure("Change", signed, change > 0 ? "in" : "caution")] : []),
      ],
      confirm: signed ? `Confirm close ${signed}` : "Confirm close",
    },
  };
};
