import * as core from "@finances/core";

export const CORE_PREFIX = "core.";

const exported: Record<string, unknown> = core;

export const runCore = (method: string, args: unknown): unknown => {
  const name = method.slice(CORE_PREFIX.length);
  if (!Object.hasOwn(exported, name)) throw new Error(`Unknown method: ${method}`);
  if (!Array.isArray(args)) throw new Error("Args must be a JSON array");
  const target = exported[name];
  if (typeof target !== "function") {
    if (args.length > 0) throw new Error(`${method} is not a function`);
    return target;
  }
  const result: unknown = target(...args);
  if (typeof result === "function") throw new Error(`${method} returns a function`);
  return result;
};
