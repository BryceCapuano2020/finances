import { useState } from "react";
import { errorMessage } from "../api.ts";

export const useAction = (): [string, (work: () => Promise<unknown>) => Promise<boolean>] => {
  const [error, setError] = useState("");
  const run = async (work: () => Promise<unknown>): Promise<boolean> => {
    try {
      await work();
      setError("");
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    }
  };
  return [error, run];
};
