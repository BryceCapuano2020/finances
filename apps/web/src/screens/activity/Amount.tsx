import type { Money } from "../../lib/activity.ts";

export const Amount = ({ money }: { money: Money | null }) =>
  money ? <span className={`act-amt${money.inflow ? " pos" : ""}`}>{money.text}</span> : null;
