import { useEffect, useState } from "react";
import { getJson } from "../api.ts";
import { useData } from "../data.tsx";

export { logoFor } from "@finances/views/account-data";

let loaded: Promise<Record<string, string>> | null = null;

const load = (): Promise<Record<string, string>> => {
  loaded ??= getJson<Record<string, string>>("/api/plaid/logos").catch(() => ({}));
  return loaded;
};

export const useInstitutionLogos = (): Record<string, string> => {
  const { demo } = useData();
  const [logos, setLogos] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!demo) void load().then(setLogos);
  }, [demo]);
  return logos;
};
