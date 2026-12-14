import { type Args, argsSchema, validateArgs } from "@finances/core";
import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";

type Input = Record<string, unknown>;

export const standardSchema = (args: Args): StandardSchemaWithJSON<Input, Input> => {
  const json = argsSchema(args);
  return {
    "~standard": {
      version: 1,
      vendor: "finances",
      validate: (value) => {
        const checked = validateArgs<Input>(args, value ?? {});
        return checked.ok ? { value: checked.value } : { issues: [{ message: checked.error }] };
      },
      jsonSchema: { input: () => json, output: () => json },
    },
  };
};
