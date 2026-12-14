import type { JsonValue } from "../changes/types.ts";
import type { ObjectDefinition } from "../objects/define.ts";
import { type Arg, argOf } from "../objects/index.ts";

type OptionalKeys<F> = { [K in keyof F]: F[K] extends { optional: true } ? K : never }[keyof F];

type ObjectOf<F> = { [K in Exclude<keyof F, OptionalKeys<F>>]: Infer<F[K]> } & {
  [K in OptionalKeys<F>]?: Infer<F[K]>;
};

type Base<A> = A extends { kind: "enum"; values: readonly (infer V)[] }
  ? V
  : A extends { kind: "cents" | "integer" | "number" }
    ? number
    : A extends { kind: "boolean" }
      ? boolean
      : A extends { kind: "refs" }
        ? string[]
        : A extends { kind: "json" | "any" }
          ? JsonValue
          : A extends { kind: "list"; of: infer I }
            ? Infer<I>[]
            : A extends { kind: "object"; fields: infer F }
              ? ObjectOf<F>
              : string;

export type Infer<A> = A extends { nullable: true } ? Base<A> | null : Base<A>;

export const str = () => ({ kind: "text" }) as const;
export const date = () => ({ kind: "date" }) as const;
export const month = () => ({ kind: "month" }) as const;
export const timestamp = () => ({ kind: "timestamp" }) as const;
export const oneOf = <const V extends readonly string[]>(values: V) =>
  ({ kind: "enum", values }) as const;
export const int = (min?: number, max?: number) =>
  ({
    kind: "integer",
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
  }) as const;
export const cents = () => ({ kind: "cents" }) as const;
export const num = () => ({ kind: "number" }) as const;
export const bool = () => ({ kind: "boolean" }) as const;
export const json = () => ({ kind: "any" }) as const;
export const arr = <const I extends Arg>(of: I, maxItems?: number) =>
  ({ kind: "list", of, ...(maxItems === undefined ? {} : { maxItems }) }) as const;
export const obj = <const F extends Readonly<Record<string, Arg>>>(fields: F) =>
  ({ kind: "object", fields }) as const;
export const nullable = <const A extends Arg>(a: A) => ({ ...a, nullable: true }) as const;
export const opt = <const A extends Arg>(a: A) => ({ ...a, optional: true }) as const;
export const describe = <const A extends Arg>(a: A, description: string) =>
  ({ ...a, description }) as const;

export const pick = <
  const D extends ObjectDefinition,
  const M extends Record<string, keyof D["properties"] & string>,
>(
  definition: D,
  names: M,
) =>
  Object.fromEntries(
    Object.entries(names).map(([out, name]) => {
      const property = definition.properties[name];
      if (!property) throw new Error(`${definition.name} has no property ${name}`);
      return [out, argOf(property)];
    }),
  ) as { [K in keyof M]: Omit<D["properties"][M[K]], "column" | "editable"> };
