import { describe, expect, it } from "vitest";
import { chooseReplaces, NEW_CHOICE, replaceRows } from "./replaces.ts";
import {
  confirmBody,
  keptChoices,
  type LinkPreview,
  missingPicks,
  type Picks,
  type Replaced,
  type ReviewAccount,
  replacementView,
  startOfReview,
} from "./review.ts";

type Answers = { picks: Picks; replaced: Replaced };

const DAY = "2030-11-10";
const OLD = "old";
const ROTH = "roth";

const account = (
  id: string,
  cents: number | null,
  match: ReviewAccount["match"] = { kind: "new", plaid: id },
): ReviewAccount => ({
  plaidAccount: id,
  name: `Account ${id}`,
  type: "investment",
  mask: "0001",
  match,
  monarchAccount: null,
  adopted: { sure: 0, likely: [] },
  unmatched: { plaid: 0, monarch: 0, plaidRows: [], monarchRows: [] },
  figures: [],
  tieOut: null,
  cents,
});

const whole = (id: string, cents: number, counted: { cents: number }[] = []) => ({
  id,
  name: `Old ${id}`,
  cents,
  since: null,
  asOf: "2030-11-09",
  counted: counted.map((c, i) => ({ ...c, name: `Earlier ${i}`, on: "2030-10-01" })),
});

const link = (accounts: ReviewAccount[], more: Partial<LinkPreview> = {}): LinkPreview => ({
  itemId: "item-1",
  status: "preview",
  netWorthCents: 9_000_000,
  earlierCents: { [OLD]: 6_000_000, [ROTH]: 1_000_000, gone: 500_000 },
  wholes: [whole(OLD, 6_000_000), whole(ROTH, 1_000_000)],
  accounts,
  ...more,
});

const answered = (preview: LinkPreview, answers: [string, string][]) => {
  let { picks, replaced } = startOfReview(preview, DAY);
  for (const [id, value] of answers)
    ({ picks, replaced } = chooseReplaces(preview, picks, replaced, id, value, DAY));
  const view = replacementView(preview, picks, replaced, DAY);
  return {
    picks,
    replaced,
    view,
    rows: replaceRows(preview, picks, replaced, view.cards, () => undefined),
    body: confirmBody(picks, new Set(), view.replaced),
    cards: view.cards.filter((card) => card.ask),
  };
};

const removing = (preview: LinkPreview, answers: [string, string][], wholeId = OLD) => {
  const { picks, replaced } = answered(preview, answers);
  const next = { ...replaced, chosenAll: new Set([wholeId]) };
  const view = replacementView(preview, picks, next, DAY);
  return { view, body: confirmBody(picks, new Set(), view.replaced) };
};

describe("a new account against the old ones", () => {
  const preview = link([account("a", 2_000_000)]);

  it("starts unanswered", () => {
    const { rows, picks, view, cards } = answered(preview, []);
    expect(rows.map((r) => r.value)).toEqual([""]);
    expect(missingPicks(picks)).toBe(1);
    expect(view.netWorth?.after).toBeNull();
    expect(cards).toEqual([]);
  });

  it("offers nothing and then each old account with its balance", () => {
    expect(answered(preview, []).rows[0]?.options).toEqual([
      { value: NEW_CHOICE, label: "Nothing, new account" },
      { value: OLD, label: "Old old", cents: 6_000_000 },
      { value: ROTH, label: "Old roth", cents: 1_000_000 },
    ]);
  });

  it("keeps offering an account the bank's own match offers", () => {
    const match = {
      kind: "ambiguous" as const,
      plaid: "a",
      candidates: [
        { id: OLD, name: "Old old" },
        { id: "gone", name: "Removed" },
      ],
    };
    const { rows } = answered(link([account("a", 2_000_000, match)]), []);
    expect(rows[0]?.options.at(-1)).toEqual({ value: "gone", label: "Removed", cents: 500_000 });
    expect(rows[0]?.options).toHaveLength(4);
  });

  it("starts on a sure match that is no old account", () => {
    const match = { kind: "sure" as const, plaid: "a", monarch: "gone" };
    const { rows, picks } = answered(link([account("a", 2_000_000, match)]), []);
    expect(rows[0]?.value).toBe("gone");
    expect(missingPicks(picks)).toBe(0);
  });

  it("asks about a sure match whose amounts are far apart", () => {
    const match = { kind: "sure" as const, plaid: "a", monarch: OLD };
    expect(answered(link([account("a", 2_000_000, match)]), []).rows[0]?.value).toBe("");
  });

  it("starts on a sure close match and counts it as matched", () => {
    const match = { kind: "sure" as const, plaid: "a", monarch: OLD };
    const { rows, body } = answered(link([account("a", 5_900_000, match)]), []);
    expect(rows[0]).toMatchObject({ value: OLD, matched: true });
    expect(body.matches).toEqual({ a: OLD });
    expect(body).not.toHaveProperty("parts");
  });

  it("counts a sure close match again once it is picked again", () => {
    const match = { kind: "sure" as const, plaid: "a", monarch: OLD };
    const { rows } = answered(link([account("a", 5_900_000, match)]), [
      ["a", NEW_CHOICE],
      ["a", OLD],
    ]);
    expect(rows[0]?.matched).toBe(true);
  });

  it("is only a new account where there is nothing old", () => {
    const { rows, picks } = answered(link([account("a", 2_000_000)], { wholes: [] }), []);
    expect(rows).toEqual([]);
    expect(picks).toEqual({ a: null });
  });

  it("leaves a bank account out of the rows", () => {
    const checking = { ...account("c", 100), type: "depository" };
    const { rows, picks } = answered(link([checking]), []);
    expect(rows).toEqual([]);
    expect(picks).toEqual({ c: null });
  });
});

describe("the money not replaced", () => {
  const preview = link([account("a", 2_000_000), account("b", 1_000_000)]);

  it("keeps it by default", () => {
    const { cards, body, view } = answered(preview, [
      ["a", OLD],
      ["b", NEW_CHOICE],
    ]);
    expect(cards).toMatchObject([{ id: OLD, totalCents: 6_000_000, leftCents: 4_000_000 }]);
    expect(cards[0]?.all).toBe(false);
    expect(view.netWorth).toMatchObject({ after: 10_000_000, difference: 1_000_000 });
    expect(body).toEqual({
      matches: { a: null, b: null },
      parts: { a: OLD },
      likelyAccepted: [],
      seen: { now: 9_000_000, after: 10_000_000, left: 5_000_000 },
    });
  });

  it("removes it when asked", () => {
    const { view, body } = removing(preview, [
      ["a", OLD],
      ["b", OLD],
    ]);
    expect(view.netWorth).toMatchObject({ after: 6_000_000, difference: -3_000_000 });
    expect(body).toMatchObject({ parts: { a: OLD, b: OLD }, finished: [OLD] });
  });

  it("is one card for two new accounts into one old one", () => {
    const { cards } = answered(preview, [
      ["a", OLD],
      ["b", OLD],
    ]);
    expect(cards).toMatchObject([{ id: OLD, leftCents: 3_000_000 }]);
  });

  it("asks nothing about an old account nobody picked", () => {
    const { cards, view } = answered(preview, [
      ["a", NEW_CHOICE],
      ["b", NEW_CHOICE],
    ]);
    expect(cards).toEqual([]);
    expect(view.netWorth?.difference).toBe(3_000_000);
  });

  it("counts what replaced part of it earlier", () => {
    const later = link([account("a", 1_000_000)], {
      wholes: [whole(OLD, 3_000_000, [{ cents: 2_000_000 }, { cents: 1_000_000 }])],
    });
    expect(answered(later, [["a", OLD]]).cards).toMatchObject([
      { totalCents: 6_000_000, leftCents: 2_000_000 },
    ]);
  });

  it("asks nothing once it is all covered", () => {
    const { cards, body } = answered(preview, [
      ["a", ROTH],
      ["b", NEW_CHOICE],
    ]);
    expect(cards).toEqual([]);
    expect(body).toMatchObject({ parts: { a: ROTH }, finished: [ROTH] });
  });

  it("cannot be removed while an account waits for its balance", () => {
    const waiting = link([account("a", 2_000_000), account("w", null)], { awaiting: ["401(k)"] });
    const { rows, picks } = answered(waiting, [["a", OLD]]);
    expect(rows[1]).toMatchObject({ waits: true });
    expect(missingPicks(picks)).toBe(0);
    const { view, body } = removing(waiting, [["a", OLD]]);
    expect(view.cards[0]).toMatchObject({ held: true, all: false });
    expect(body).not.toHaveProperty("finished");
  });

  it("forgets Remove once nothing is picked for that old account", () => {
    const first = answered(preview, [["a", OLD]]);
    const chosen = { ...first.replaced, chosenAll: new Set([OLD]) };
    const moved = chooseReplaces(preview, first.picks, chosen, "a", ROTH, DAY);
    const back = chooseReplaces(preview, moved.picks, moved.replaced, "a", OLD, DAY);
    expect([...back.replaced.chosenAll]).toEqual([]);
    expect(back.replaced.parts).toEqual({ a: OLD });
  });
});

describe("answers after the preview is read again", () => {
  const before = link([account("a", 2_000_000), account("b", null)]);
  const kept = () => {
    const { picks, replaced } = answered(before, [["a", OLD]]);
    return { picks, replaced, accepted: new Set<string>() };
  };

  it("keeps them", () => {
    const fresh = link([account("a", 2_100_000), account("b", null)]);
    expect(keptChoices(before, kept(), fresh, DAY).replaced.parts).toEqual({ a: OLD });
  });

  it("asks about an account whose balance has arrived", () => {
    const fresh = link([account("a", 2_000_000), account("b", 1_000_000)]);
    expect(keptChoices(before, kept(), fresh, DAY).picks.b).toBeUndefined();
  });

  it("asks again when the old account picked is gone", () => {
    const fresh = link([account("a", 2_000_000), account("b", null)], {
      wholes: [whole(ROTH, 1_000_000)],
    });
    const next = keptChoices(before, kept(), fresh, DAY);
    expect(next.picks.a).toBeUndefined();
    expect(next.replaced.parts).toEqual({});
  });
});

describe("Remove stays only for what was on screen", () => {
  const sure = { kind: "sure" as const, plaid: "a", monarch: OLD };
  const preview = link([account("a", 5_900_000, sure), account("b", 100_000)]);
  const started = () => ({ ...startOfReview(preview, DAY), accepted: new Set<string>() });
  const keep = <T extends { replaced: Replaced }>(state: T): T => ({
    ...state,
    replaced: { ...state.replaced, chosenAll: new Set<string>() },
  });
  const choose = (of: LinkPreview, state: Answers, id: string, value: string) =>
    chooseReplaces(of, state.picks, state.replaced, id, value, DAY);
  const chosen = (state: Answers) => [...state.replaced.chosenAll];

  it("changes nothing when the same value is picked again", () => {
    const kept = keep(started());
    const again = choose(preview, kept, "a", OLD);
    expect(again.picks).toBe(kept.picks);
    expect(again.replaced).toBe(kept.replaced);
  });

  it("goes back to Keep when an account is added beside the sure one", () => {
    expect(chosen(choose(preview, started(), "b", OLD))).toEqual([]);
  });

  it("stays Keep when the added account leaves again", () => {
    const added = choose(preview, started(), "b", OLD);
    expect(chosen(choose(preview, added, "b", NEW_CHOICE))).toEqual([]);
  });

  it("starts on Keep with two sure close accounts for one old account", () => {
    const two = link([account("a", 5_900_000, sure), account("b", 5_900_000, sure)]);
    expect(chosen(startOfReview(two, DAY))).toEqual([]);
  });

  const read = (before: LinkPreview, state: Answers, fresh: LinkPreview) =>
    keptChoices(before, { ...state, accepted: new Set() }, fresh, DAY);

  it("keeps Remove when a new read changes nothing", () => {
    expect(chosen(read(preview, started(), preview))).toEqual([OLD]);
  });

  it("goes back to Keep when the sure account reads back far lower", () => {
    const fresh = link([account("a", 3_000_000, sure), account("b", 100_000)]);
    const next = read(preview, started(), fresh);
    expect(next.replaced.parts).toEqual({ a: OLD });
    expect(chosen(next)).toEqual([]);
  });

  it("does not turn a Keep into Remove on a new read", () => {
    const fresh = link([account("a", 5_950_000, sure), account("b", 100_000)]);
    expect(chosen(read(preview, keep(started()), fresh))).toEqual([]);
  });

  it("goes back to Keep when the old account's amount changes", () => {
    const fresh = link(preview.accounts, { wholes: [whole(OLD, 8_000_000)] });
    expect(chosen(read(preview, started(), fresh))).toEqual([]);
  });

  it("goes back to Keep when its account waits and another is picked", () => {
    const fresh = link([account("a", null, sure), account("b", 100_000)]);
    const next = read(preview, started(), fresh);
    expect(chosen(choose(fresh, next, "b", OLD))).toEqual([]);
  });

  it.each([
    ["an old account for a row", "investment", [whole(OLD, 6_000_000)]],
    ["a removed account for a row", "investment", [whole(ROTH, 1_000_000)]],
    ["a candidate for a cash account", "depository", []],
  ])("asks again when %s is no longer offered", (_, type, wholes) => {
    const offering = (ids: string[]) => ({
      ...account("a", 100_000, {
        kind: "ambiguous",
        plaid: "a",
        candidates: ids.map((id) => ({ id, name: id })),
      }),
      type,
    });
    const before = link([offering(["gone", "other"])], { wholes });
    const state = { picks: { a: "gone" }, replaced: { parts: {}, chosenAll: new Set<string>() } };
    const next = read(before, state, link([offering(["other"])], { wholes }));
    expect(next.picks).toEqual({ a: undefined });
    expect(missingPicks(next.picks)).toBe(1);
  });
});
