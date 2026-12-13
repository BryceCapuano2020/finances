import { parseInput } from "./input.ts";
import { methods } from "./methods.ts";

export const call = (method: string, input: string): string => {
  try {
    const run = Object.hasOwn(methods, method) ? methods[method] : undefined;
    if (!run) throw new Error(`Unknown method: ${method}`);
    return JSON.stringify(run(parseInput(input)));
  } catch (error) {
    return JSON.stringify({ error: error instanceof Error ? error.message : String(error) });
  }
};
