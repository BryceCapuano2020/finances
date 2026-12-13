import { CORE_PREFIX, runCore } from "./core-dispatch.ts";
import { encode } from "./encode.ts";
import { parseInput } from "./input.ts";
import { methods } from "./methods.ts";

const run = (method: string, input: string): unknown => {
  if (method.startsWith(CORE_PREFIX)) return runCore(method, JSON.parse(input));
  const alias = Object.hasOwn(methods, method) ? methods[method] : undefined;
  if (!alias) throw new Error(`Unknown method: ${method}`);
  return alias(parseInput(input));
};

export const call = (method: string, input: string): string => {
  try {
    return encode(run(method, input));
  } catch (error) {
    return encode({ error: error instanceof Error ? error.message : String(error) });
  }
};
