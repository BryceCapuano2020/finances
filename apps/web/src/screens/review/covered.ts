import type { Rule } from "@finances/core";
import { coveringRule as coveringRuleFor } from "../../lib/rules.ts";
import type { ReviewTransaction } from "./contract.ts";

export const coveringRule = (
  rules: Rule[],
  tx: ReviewTransaction,
  categoryId: string,
): Rule | undefined => coveringRuleFor(rules, tx, categoryId);
