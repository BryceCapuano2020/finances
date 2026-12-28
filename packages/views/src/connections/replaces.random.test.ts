import { expect, it } from "vitest";
import { chooseReplaces, replaceRows } from "./replaces.ts";
import {
  keptChoices,
  type LinkPreview,
  type Replaced,
  type ReviewAccount,
  replacementView,
  startOfReview,
} from "./review.ts";

const DAY = "2030-11-10";

const seeded = (seed: number) => {
  let state = seed;
  const below = (n: number) => {
    state = (state * 48271) % 2147483647;
    return state % n;
  };
  return { below, one: <T>(of: T[]) => of[below(of.length)] as T };
};

type Random = ReturnType<typeof seeded>;

const account = (id: string, random: Random): ReviewAccount => ({
  plaidAccount: id,
  name: id,
  type: "investment",
  mask: null,
  match: random.one([
    { kind: "new", plaid: id },
    { kind: "sure", plaid: id, monarch: "w0" },
    { kind: "sure", plaid: id, monarch: "w1" },
  ]),
  monarchAccount: null,
  adopted: { sure: 0, likely: [] },
  unmatched: { plaid: 0, monarch: 0, plaidRows: [], monarchRows: [] },
  figures: [],
  tieOut: null,
  cents: random.one([9_600_000, 9_700_000, 3_000_000, 100_000, null]),
});

const old = (id: string) => ({
  id,
  name: id,
  cents: 10_000_000,
  since: null,
  asOf: "2030-11-09",
  counted: [],
});

const opened = (random: Random): LinkPreview => ({
  itemId: "item-1",
  status: "preview",
  netWorthCents: 20_000_000,
  wholes: [old("w0"), old("w1")],
  accounts: ["a", "b", "c"].slice(0, 1 + random.below(3)).map((id) => account(id, random)),
});

const readAgain = (preview: LinkPreview, random: Random): LinkPreview => ({
  ...preview,
  wholes: (preview.wholes ?? []).flatMap((w) => {
    const change = random.below(12);
    if (change === 0) return [];
    return [change === 1 ? { ...w, cents: random.one([8_000_000, 10_000_000]) } : w];
  }),
  accounts: preview.accounts.map((a) =>
    random.below(4) === 0 ? { ...a, cents: account(a.plaidAccount, random).cents ?? null } : a,
  ),
});

const shape = (preview: LinkPreview, replaced: Replaced, whole: string): string =>
  JSON.stringify([
    preview.wholes?.find((w) => w.id === whole)?.cents,
    preview.accounts.flatMap((a) =>
      replaced.parts[a.plaidAccount] === whole ? [[a.plaidAccount, a.cents]] : [],
    ),
  ]);

const run = (seed: number): string[] => {
  const random = seeded(seed);
  let preview = opened(random);
  let { picks, replaced } = startOfReview(preview, DAY);
  const asked = new Map<string, string>();
  const ask = (whole: string) => asked.set(whole, shape(preview, replaced, whole));
  for (const whole of replaced.chosenAll) ask(whole);
  const trail: string[] = [];
  for (let step = 0; step < 12; step++) {
    const act = random.below(4);
    if (act < 2) {
      const rows = replaceRows(preview, picks, replaced, [], () => undefined);
      const row = rows.length ? random.one(rows) : undefined;
      if (!row || row.waits) continue;
      const id = row.account.plaidAccount;
      const value = random.one(row.options).value;
      if (value === row.value) {
        ({ picks, replaced } = chooseReplaces(preview, picks, replaced, id, value, DAY));
      } else {
        ({ picks, replaced } = chooseReplaces(preview, picks, replaced, id, value, DAY));
        const match = row.account.match;
        const alone = Object.values(replaced.parts).filter((w) => w === value).length === 1;
        const home = startOfReview(preview, DAY).replaced;
        if (match.kind === "sure" && alone && home.parts[id] === value) ask(value);
      }
      trail.push(`${id}=${value}`);
    } else if (act === 2) {
      const cards = replacementView(preview, picks, replaced, DAY).cards.filter((c) => c.ask);
      if (!cards.length) continue;
      const card = random.one(cards);
      const chosenAll = new Set(replaced.chosenAll);
      const remove = !card.held && random.below(2) === 0;
      if (remove) chosenAll.add(card.id);
      else chosenAll.delete(card.id);
      replaced = { ...replaced, chosenAll };
      if (remove) ask(card.id);
      else asked.delete(card.id);
      trail.push(`${remove ? "Remove" : "Keep"} ${card.id}`);
    } else {
      const before = preview;
      const had = replaced.chosenAll;
      preview = readAgain(preview, random);
      const choices = { picks, replaced, accepted: new Set<string>() };
      ({ picks, replaced } = keptChoices(before, choices, preview, DAY));
      const fresh = startOfReview(preview, DAY).replaced;
      for (const whole of replaced.chosenAll)
        if (had.has(whole) && shape(preview, fresh, whole) === shape(preview, replaced, whole))
          if (fresh.chosenAll.has(whole)) ask(whole);
      trail.push("read again");
    }
    const unasked = Object.values(replaced.parts).filter(
      (whole) =>
        replaced.chosenAll.has(whole) && asked.get(whole) !== shape(preview, replaced, whole),
    );
    if (unasked.length) return [...trail, `unasked Remove on ${unasked[0]}`];
    for (const whole of asked.keys())
      if (asked.get(whole) !== shape(preview, replaced, whole)) asked.delete(whole);
  }
  return [];
};

it("never selects Remove unasked", () => {
  const found = Array.from({ length: 4000 }, (_, i) => run(i * 7 + 11)).find((t) => t.length);
  expect(found).toBeUndefined();
});
