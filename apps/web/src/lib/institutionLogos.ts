import { useEffect, useState } from "react";
import { getJson } from "../api.ts";
import { useData } from "../data.tsx";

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

const key = (name: string): string => name.trim().toLowerCase();

export const logoFor = (logos: Record<string, string>, institution: string): string | undefined => {
  const wanted = key(institution);
  const names = Object.keys(logos);
  const match =
    names.find((n) => key(n) === wanted) ??
    names.find((n) => wanted.startsWith(`${key(n)} `) || key(n).startsWith(`${wanted} `));
  return match === undefined ? undefined : logos[match];
};
