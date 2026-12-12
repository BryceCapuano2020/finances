import { useRef, useState } from "react";
import { errorMessage } from "../api.ts";
import { createGate } from "../lib/exclusive.ts";

export const useAction = ({
  exclusive = false,
} = {}): [string, (work: () => Promise<unknown>) => Promise<boolean>] => {
  const [error, setError] = useState("");
  const gate = useRef(createGate()).current;
  const attempt = async (work: () => Promise<unknown>): Promise<boolean> => {
    try {
      await work();
      setError("");
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    }
  };
  const run = async (work: () => Promise<unknown>): Promise<boolean> =>
    exclusive ? ((await gate(() => attempt(work))) ?? false) : attempt(work);
  return [error, run];
};
