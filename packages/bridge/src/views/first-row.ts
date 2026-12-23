import { reviewQueue, withoutPostedPending } from "@finances/core";
import { text } from "../input.ts";
import { firstAccount } from "./accounts.ts";
import type { View, ViewContext } from "./context.ts";


const newest = ({ snapshot }: ViewContext) =>
  withoutPostedPending(snapshot.transactions).sort((a, b) => b.date.localeCompare(a.date))[0];
const expense = ({ snapshot }: ViewContext) =>
  snapshot.categories.find((c) => c.kind === "expense");

const PAGES: Record<string, [string, (context: ViewContext) => { id: string } | undefined]> = {
  spending: ["transaction", newest],
  overview: ["transaction", newest],
  transactions: ["transaction", newest],
  review: ["transaction", ({ snapshot }) => reviewQueue(snapshot)[0]?.transaction],
  budget: ["category", expense],
  categories: ["category", expense],
  wealth: ["account", firstAccount],
  connections: ["account", firstAccount],
  rules: ["rule", ({ snapshot }) => snapshot.rules[0]],
};

export const firstRow: View = (context, params) => {
  const page = text(params, "page");
  const [kind, find] = (Object.hasOwn(PAGES, page) ? PAGES[page] : undefined) ?? [];
  const id = find?.(context)?.id;
  return id ? { kind, id } : { kind: null, id: null };
};
