import type { Rule } from "@finances/core";
import { ruleMatches } from "../../lib/rules.ts";
import type { ReviewTransaction } from "./contract.ts";

export const coveringRule = (
  rules: Rule[],
  tx: ReviewTransaction,
  categoryId: string,
): Rule | undefined =>
  rules.find((r) => r.actions.setCategoryId === categoryId && ruleMatches(r, tx));
