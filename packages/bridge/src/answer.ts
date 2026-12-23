import { encode } from "./encode.ts";

export const failure = (error: unknown): string =>
  encode({ error: error instanceof Error ? error.message : String(error) });

export const answer = (run: () => unknown): string => {
  try {
    return encode(run());
  } catch (error) {
    return failure(error);
  }
};
