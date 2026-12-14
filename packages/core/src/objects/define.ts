export type ObjectName =
  | "transaction"
  | "merchant"
  | "category"
  | "account"
  | "goal"
  | "rule"
  | "preferences";

export type RelationTarget = ObjectName | "tag";

export type PropertyKind =
  | "id"
  | "text"
  | "cents"
  | "integer"
  | "number"
  | "boolean"
  | "date"
  | "month"
  | "timestamp"
  | "enum"
  | "json"
  | "ref"
  | "refs";

export interface Property {
  column: string;
  kind: PropertyKind;
  editable: boolean;
  nullable?: boolean;
  values?: readonly string[];
  relation?: RelationTarget;
  maxLength?: number;
  min?: number;
  max?: number;
}

export interface ObjectDefinition {
  name: ObjectName;
  table: string | null;
  key: string;
  properties: Record<string, Property>;
  internal?: readonly string[];
}

export const columnOf = (definition: ObjectDefinition, property: Property): string =>
  property.column.includes(".") ? property.column : `${definition.table}.${property.column}`;
