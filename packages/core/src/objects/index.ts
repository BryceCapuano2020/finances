import { accountObject } from "./account.ts";
import { categoryObject } from "./category.ts";
import type { ObjectDefinition, ObjectName } from "./define.ts";
import { merchantObject } from "./merchant.ts";
import { preferencesObject } from "./preferences.ts";
import { ruleObject } from "./rule.ts";
import { transactionObject } from "./transaction.ts";

export {
  accountHoldings,
  accountLead,
  accountRowIds,
  accountTransactions,
} from "./account-rows.ts";
export {
  type AnyArg,
  type Arg,
  type Args,
  argOf,
  argsSchema,
  type ListArg,
  type ObjectArg,
  outputSchema,
  type ScalarArg,
  validateArgs,
} from "./args.ts";
export type {
  ObjectDefinition,
  ObjectName,
  Property,
  PropertyKind,
  RelationTarget,
} from "./define.ts";
export { columnOf } from "./define.ts";
export { camelKeys, ruleActionsArgs, ruleCriteriaArgs, snakeKeys } from "./rule.ts";
export { patchSchema, recordSchema } from "./schema.ts";
export { MAX_NOTES } from "./transaction.ts";
export { propertyError, type Validated, validatePatch } from "./validate.ts";
export {
  accountObject,
  categoryObject,
  merchantObject,
  preferencesObject,
  ruleObject,
  transactionObject,
};

export const OBJECTS: Record<ObjectName, ObjectDefinition> = {
  transaction: transactionObject,
  merchant: merchantObject,
  category: categoryObject,
  account: accountObject,
  rule: ruleObject,
  preferences: preferencesObject,
};
