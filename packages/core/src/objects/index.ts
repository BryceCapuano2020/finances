import { accountObject } from "./account.ts";
import { categoryObject } from "./category.ts";
import type { ObjectDefinition, ObjectName } from "./define.ts";
import { goalObject } from "./goal.ts";
import { merchantObject } from "./merchant.ts";
import { ruleObject } from "./rule.ts";
import { transactionObject } from "./transaction.ts";

export type {
  ObjectDefinition,
  ObjectName,
  Property,
  PropertyKind,
  RelationTarget,
} from "./define.ts";
export { columnOf } from "./define.ts";
export { patchSchema, recordSchema } from "./schema.ts";
export { MAX_NOTES } from "./transaction.ts";
export { propertyError, type Validated, validatePatch } from "./validate.ts";
export { accountObject, categoryObject, goalObject, merchantObject, ruleObject, transactionObject };

export const OBJECTS: Record<Exclude<ObjectName, "preferences">, ObjectDefinition> = {
  transaction: transactionObject,
  merchant: merchantObject,
  category: categoryObject,
  account: accountObject,
  goal: goalObject,
  rule: ruleObject,
};
