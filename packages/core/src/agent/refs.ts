import { AgentError } from "./errors.ts";

export interface Named {
  id: string;
  name: string;
  also?: readonly string[];
}

export type RefResult =
  | { ok: true; id: string }
  | { ok: false; code: "not_found"; closest: string[] }
  | { ok: false; code: "ambiguous_name"; closest: string[]; candidates: Candidate[] };

export interface Candidate {
  id: string;
  name: string;
}

const ambiguous = (matches: readonly Named[]): RefResult => ({
  ok: false,
  code: "ambiguous_name",
  closest: matches.map((c) => c.name),
  candidates: matches.map(({ id, name }) => ({ id, name })),
});

const CLOSEST = 3;

const plain = (text: string): string => text.toLowerCase().replace(/\s+/g, " ").trim();

const distance = (a: string, b: string): number => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const swap = a[i - 1] === b[j - 1] ? 0 : 1;
      next[j] = Math.min((row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1, (row[j - 1] ?? 0) + swap);
    }
    row = next;
  }
  return row[b.length] ?? 0;
};

export const closestNames = (wanted: string, candidates: readonly Named[]): string[] =>
  candidates
    .map((c) => ({
      name: c.name,
      score: Math.min(...[c.name, ...(c.also ?? [])].map((n) => distance(wanted, plain(n)))),
    }))
    .sort((a, b) => a.score - b.score || a.name.localeCompare(b.name))
    .slice(0, CLOSEST)
    .map((c) => c.name);

export const resolveRef = (ref: string, candidates: readonly Named[]): RefResult => {
  const byId = candidates.find((c) => c.id === ref);
  if (byId) return { ok: true, id: byId.id };
  const wanted = plain(ref);
  const exact = candidates.filter((c) =>
    [c.name, ...(c.also ?? [])].some((n) => plain(n) === wanted),
  );
  if (exact.length === 1 && exact[0]) return { ok: true, id: exact[0].id };
  if (exact.length > 1) return ambiguous(exact);
  const prefixed =
    wanted === ""
      ? []
      : candidates.filter((c) =>
          [c.name, ...(c.also ?? [])].some((n) => plain(n).startsWith(wanted)),
        );
  if (prefixed.length === 1 && prefixed[0]) return { ok: true, id: prefixed[0].id };
  if (prefixed.length > 1) return ambiguous(prefixed.slice(0, CLOSEST));
  return { ok: false, code: "not_found", closest: closestNames(wanted, candidates) };
};

const LISTED_BY: Record<string, string> = { account: "list_accounts" };
const MADE_BY: Record<string, string> = { tag: "save_tag", category: "save_category" };

export const refFix = (what: string, code: "not_found" | "ambiguous_name"): string => {
  const from = LISTED_BY[what] ?? "get_reference";
  if (code === "ambiguous_name")
    return `Pass the ${what} id from ${from}, or one of the names in closest.`;
  const an = /^[aeiou]/.test(what) ? "an" : "a";
  const make = MADE_BY[what] ? ` To add a new ${what}, call ${MADE_BY[what]} first.` : "";
  return `Pass ${an} ${what} id from ${from}, or one of the names in closest.${make}`;
};

export const requireRef = (ref: string, candidates: readonly Named[], what: string): string => {
  const found = resolveRef(ref, candidates);
  if (found.ok) return found.id;
  throw new AgentError({
    code: found.code,
    message:
      found.code === "ambiguous_name"
        ? `more than one ${what} matches the given name`
        : `no ${what} matches the given name or id`,
    fix: refFix(what, found.code),
    closest: found.closest,
    ...(found.code === "ambiguous_name" ? { candidates: found.candidates } : {}),
  });
};
